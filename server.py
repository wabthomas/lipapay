"""LIPAPay customer API + static server. Python standard library only.

Each customer has two separate accounts: US dollars (held in integer cents) and Congolese francs
(held in whole francs). Money never moves between currencies; every movement is a balanced ledger posting.
Payment providers are SIMULATED: no real money or SMS is involved.
"""
import hashlib, hmac, json, os, re, secrets, threading, time
from db import connect
from urllib.request import urlopen
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from kyc import Kyc
from disputes import Disputes, Ratings
from portal import portal_data
from account import Account
from care import Care, gmail_sender
from business import Business
from admin import Admin, DEFAULT_FEES

ROOT = Path(__file__).parent
CDF_PER_USD = 2500                     # used only until a rate is fetched or set by an administrator
RATE_URL = "https://open.er-api.com/v6/latest/USD"   # free, updates daily, attribution required
RATE_RANGE = (500, 20_000)             # anything outside this is a mistake, not a rate
RATE_EVERY = 6 * 3600
OTP_TTL, OTP_COOLDOWN, OTP_TRIES = 120, 30, 5
PIN_TRIES, PIN_LOCK = 3, 300
SESSION_TTL = 900                      # 15 minutes idle
MAX_PAYMENT = 100_000                  # $1,000 per transaction
PENDING_SECONDS = 8
LOOKUPS_PER_MINUTE = 20                # stops anyone harvesting names by trying number after number

PROVIDERS = {"lipa": "LIPA wallet", "airtel": "Airtel Money", "orange": "Orange Money", "mpesa": "Vodacom M-Pesa",
             "afrimoney": "Afrimoney"}
DEPOSIT_SECONDS = 5
BILLERS = {"snel": "SNEL", "regideso": "REGIDESO", "canal": "Canal+", "school": "School fees"}
MERCHANTS = {"CITY01": "City Market", "COFFEE": "Coffee House", "TECHZN": "TechZone"}

# Payment services an administrator can switch on and off: (group, id, name). An id that is off is refused by the API.
SERVICES = [("Money transfers and deposits", i, n) for i, n in PROVIDERS.items()] + \
           [("Bill payments", i, n) for i, n in BILLERS.items()] + \
           [("Other payments", "airtime", "Airtime & data"), ("Other payments", "merchant", "Merchant payments"),
            ("Other payments", "request", "Payment requests, invoices and links")]

SUPPORT_TOPICS = {"wrong": "Wrong transfer", "payment": "Payment or deposit problem", "fraud": "Fraud or scam",
                  "account": "Account or PIN", "other": "Other"}


class ApiError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


CURRENCIES = ("USD", "CDF")


def download_rate():
    """Today's CDF per USD from the public rate service. Raises if it cannot be trusted."""
    with urlopen(RATE_URL, timeout=8) as reply:
        data = json.load(reply)
    rate = round(data["rates"]["CDF"])
    if data.get("result") != "success" or not RATE_RANGE[0] <= rate <= RATE_RANGE[1]:
        raise ValueError("unusable exchange rate")
    return rate


def in_currency(usd_cents, currency, rate=CDF_PER_USD):
    """A US-dollar limit or fixed fee, in the units of the given account."""
    return usd_cents if currency == "USD" else usd_cents * rate // 100


def show(amount, currency):
    return f"${amount / 100:,.2f}" if currency == "USD" else f"{amount:,} CDF"


def account(name, currency):
    return name if currency == "USD" else f"{name}:{currency}"


def currency_of(b):
    currency = b.get("currency", "USD")
    if currency not in CURRENCIES:
        raise ApiError("Choose the USD or the CDF account.")
    return currency


def check_amount(amount, currency, rate=CDF_PER_USD):
    low, high = in_currency(100, currency, rate), in_currency(MAX_PAYMENT, currency, rate)
    if type(amount) is not int or not low <= amount <= high:
        raise ApiError(f"Enter an amount from {show(low, currency)} to {show(high, currency)}.")


def fee_for(kind, provider, amount, currency="USD", rate=CDF_PER_USD, fees=DEFAULT_FEES):
    """Fees from the Figma 'Fees & tariffs' screen. Half-cents round up."""
    if kind == "transfer" and provider != "lipa":
        return max(in_currency(fees["mobile_min"], currency, rate), (amount * fees["mobile_bp"] + 5000) // 10000)
    if kind == "bill":
        return in_currency(fees["bill_flat"], currency, rate)
    if kind == "airtime":
        return (amount * fees["airtime_bp"] + 5000) // 10000
    return 0                                             # LIPA transfer, merchant


def normalize_phone(raw):
    d = re.sub(r"[\s\-()]", "", str(raw or ""))
    if d.startswith("+243"):
        d = d[4:]
    elif d.startswith("0"):
        d = d[1:]
    if not re.fullmatch(r"[89]\d{8}", d):
        raise ApiError("Enter a valid 9-digit DRC mobile number (starts with 8 or 9).")
    return "+243" + d


def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


def hash_pin(pin, salt):
    return hashlib.scrypt(pin.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1).hex()


def check_new_pin(pin):
    if not re.fullmatch(r"\d{4}", str(pin or "")):
        raise ApiError("PIN must be exactly 4 digits.")
    if len(set(pin)) == 1:
        raise ApiError("Choose a PIN that is not one repeated digit.")


class App(Care, Disputes, Ratings, Kyc, Admin, Account, Business):
    error = ApiError

    SERVICES = SERVICES
    MERCHANTS = MERCHANTS
    phone_of = staticmethod(normalize_phone)
    sha = staticmethod(sha)
    hash_secret = staticmethod(hash_pin)
    check_pin_format = staticmethod(check_new_pin)

    def __init__(self, db_path=":memory:", demo=True, clock=time.time, seed=True, fetch_rate=download_rate,
                 schema="lipapay", open_demo=True, staff_pin="4826", admin_phone=None, admin_name="Operations Admin"):
        self.fetch_rate, self.lookups = fetch_rate, {}
        self.demo, self.clock, self.lock = demo, clock, threading.RLock()
        # open_demo: skip-sign-in shortcuts. Turn off for a server that is reachable from the internet.
        self.open_demo, self.staff_pin = open_demo, staff_pin
        self.db = connect(db_path, schema)
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, phone TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
          email TEXT, salt TEXT, pin TEXT, fails INTEGER DEFAULT 0, locked REAL DEFAULT 0,
          role TEXT DEFAULT 'customer', org TEXT);
        CREATE TABLE IF NOT EXISTS requests(code TEXT PRIMARY KEY, user_id INTEGER, type TEXT, amount INTEGER,
          note TEXT, created REAL, tx_ref TEXT);
        CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
        CREATE TABLE IF NOT EXISTS support(id INTEGER PRIMARY KEY, user_id INTEGER, topic TEXT, ref TEXT,
          message TEXT, created REAL);
        CREATE TABLE IF NOT EXISTS disputes(id INTEGER PRIMARY KEY, tx_id INTEGER UNIQUE, ref TEXT, recipient_ref TEXT,
          sender_id INTEGER, recipient_id INTEGER, currency TEXT, amount INTEGER, held INTEGER, reason TEXT, reply TEXT,
          note TEXT, status TEXT, created REAL, closed REAL);
        CREATE TABLE IF NOT EXISTS ratings(user_id INTEGER PRIMARY KEY, stars INTEGER, comment TEXT, at REAL);
        CREATE TABLE IF NOT EXISTS kyc(user_id INTEGER PRIMARY KEY, status TEXT, doc_type TEXT, document TEXT, selfie TEXT,
          turned TEXT, reason TEXT, created REAL, decided REAL);
        CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, user_id INTEGER, title TEXT, body TEXT, created REAL);
        CREATE TABLE IF NOT EXISTS services_off(id TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, user_id INTEGER, action TEXT, at REAL);
        CREATE TABLE IF NOT EXISTS otps(phone TEXT PRIMARY KEY, purpose TEXT, code TEXT, expires REAL,
          tries INTEGER, sent REAL, data TEXT, ticket TEXT);
        CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER, expires REAL);
        CREATE TABLE IF NOT EXISTS tx(id INTEGER PRIMARY KEY, ref TEXT UNIQUE, user_id INTEGER, kind TEXT,
          provider TEXT, party TEXT, party_name TEXT, amount INTEGER, fee INTEGER, status TEXT, created REAL,
          settle_at REAL, idem TEXT, request TEXT, UNIQUE(user_id, idem));
        CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY, tx_id INTEGER, account TEXT, delta INTEGER);
        """)
        if "photo" not in [c["name"] for c in self.db.execute("PRAGMA table_info(users)")]:
            self.db.execute("ALTER TABLE users ADD COLUMN photo TEXT")     # databases made before profile photos
        older = "currency" not in [c["name"] for c in self.db.execute("PRAGMA table_info(tx)")]
        if older:
            self.db.execute("ALTER TABLE tx ADD COLUMN currency TEXT NOT NULL DEFAULT 'USD'")
            self.db.execute("ALTER TABLE requests ADD COLUMN currency TEXT NOT NULL DEFAULT 'USD'")
        if "balance_after" not in [c["name"] for c in self.db.execute("PRAGMA table_info(tx)")]:
            self.db.execute("ALTER TABLE tx ADD COLUMN balance_after INTEGER")
            self.db.execute("UPDATE tx SET balance_after=-1")       # unknown for payments made before this
        self.admin_tables()
        self.account_tables()
        self.business_tables()
        self.care_tables()
        self.mailer = gmail_sender()
        if seed and demo and not self.one("SELECT 1 FROM users"):
            self._seed()
        elif seed and not demo and admin_phone and not self.one("SELECT 1 FROM users WHERE role='admin'"):
            self.add_user(normalize_phone(admin_phone), admin_name, self.staff_pin, role="admin")
        elif older and seed and demo:                  # give the demo customers their franc accounts
            for phone, francs in (("+243999228985", 500_000), ("+243810000001", 20_000)):
                user = self.one("SELECT id FROM users WHERE phone=?", phone)
                if user:
                    self.demo_credit(user["id"], francs, "CDF")

        self.run("UPDATE users SET created=? WHERE created IS NULL", self.clock())
        self._deliver_waiting()

    def _deliver_waiting(self):
        """LIPA transfers that were still waiting for the recipient's answer are delivered."""
        for t in self.run("SELECT * FROM tx WHERE kind='transfer' AND provider='lipa' AND status='pending'").fetchall():
            to = self.one("SELECT id FROM users WHERE phone=?", t["party"])["id"]
            sender = self.one("SELECT * FROM users WHERE id=?", t["user_id"])
            self.run("UPDATE tx SET status='succeeded' WHERE id=?", t["id"])
            self.post(t["id"], ("holding", -(t["amount"] + t["fee"])), (f"wallet:{to}", t["amount"]), ("revenue:fees", t["fee"]))
            self.new_tx(to, "received", "lipa", sender["phone"], sender["name"], t["amount"], 0, "succeeded",
                        idem="recv:" + t["ref"], currency=t["currency"])
        self.stamp_balances()

    # ---- database helpers
    def one(self, q, *a):
        return self.db.execute(q, a).fetchone()

    def run(self, q, *a):
        return self.db.execute(q, a)

    def balance(self, account):
        return self.one("SELECT COALESCE(SUM(delta),0) FROM ledger WHERE account=?", account)[0]

    def post(self, tx_id, *lines):
        assert sum(d for _, d in lines) == 0, "unbalanced posting"
        currency = self.one("SELECT currency FROM tx WHERE id=?", tx_id)["currency"]
        for name, delta in lines:                      # each currency has its own set of accounts
            if delta:
                self.run("INSERT INTO ledger(tx_id,account,delta) VALUES(?,?,?)", tx_id, account(name, currency), delta)

    def add_user(self, phone, name, pin, email=None, credit=0, role="customer", org=None, francs=0):
        salt = secrets.token_hex(16)
        uid = self.run("INSERT INTO users(phone,name,email,salt,pin,role,org) VALUES(?,?,?,?,?,?,?)",
                       phone, name, email, salt, hash_pin(pin, salt), role, org).lastrowid
        if "created" in [c["name"] for c in self.db.execute("PRAGMA table_info(users)")]:
            self.run("UPDATE users SET created=? WHERE id=?", self.clock(), uid)
        if credit:
            self.demo_credit(uid, credit, "USD")
        if francs:
            self.demo_credit(uid, francs, "CDF")
        return uid

    def demo_credit(self, uid, amount, currency):
        tid = self.new_tx(uid, "topup", "demo", "demo", "Demo credit", amount, 0, "succeeded", currency=currency)
        self.post(tid, (f"wallet:{uid}", amount), ("demo:funding", -amount))
        self.stamp_balances()

    def stamp_balances(self):
        """Remember the balance each new payment left behind, for the credit and debit messages."""
        for t in self.run("SELECT id, user_id, currency FROM tx WHERE balance_after IS NULL "
                          "AND NOT (kind='deposit' AND status='pending')").fetchall():
            self.run("UPDATE tx SET balance_after=? WHERE id=?",
                     self.balance(account(f"wallet:{t['user_id']}", t["currency"])), t["id"])

    # ---- system messages: to one customer, or to everyone when uid is None
    def tell(self, uid, title, body):
        self.run("INSERT INTO messages(user_id,title,body,created) VALUES(?,?,?,?)", uid, title, body, self.clock())

    def messages_for(self, uid):
        rows = self.run("SELECT id, title, body, created FROM messages WHERE user_id=? OR user_id IS NULL ORDER BY id DESC LIMIT 30", uid)
        return [dict(r) for r in rows.fetchall()]

    def announce(self, admin, b):
        self.require_admin(admin, "System messages")
        title, body = str(b.get("title") or "").strip(), str(b.get("body") or "").strip()
        if not 3 <= len(title) <= 60 or not 5 <= len(body) <= 400:
            raise ApiError("Give a title (3 to 60 characters) and a message (5 to 400).")
        self.tell(None, title, body)
        self.log(admin, f"Announcement: {title}")
        return {}

    def new_tx(self, uid, kind, provider, party, name, amount, fee, status, settle_at=None, idem=None, request=None, currency="USD"):
        ref = "LP-" + secrets.token_hex(5).upper()
        return self.run("INSERT INTO tx(ref,user_id,kind,provider,party,party_name,amount,fee,status,created,settle_at,idem,request,currency)"
                        " VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)", ref, uid, kind, provider, party, name, amount, fee,
                        status, self.clock(), settle_at, idem, request, currency).lastrowid

    def _seed(self):
        self.add_user("+243999228985", "Frank", "1234", credit=245_000, francs=500_000)
        self.add_user("+243810000001", "A. Kabila", "2580", credit=1_000, francs=20_000)
        self.tell(None, "Welcome to LIPAPay", "Keep your PIN secret. LIPAPay staff will never ask you for it.")
        self.add_user("+243990000001", "Operations Admin", self.staff_pin, role="admin")
        self.add_user("+243990000002", "City Market", self.staff_pin, role="merchant", org="CITY01")
        self.add_user("+243990000003", "Gombe Outlet", self.staff_pin, credit=185_000, role="agent")

    show = staticmethod(show)

    def settle(self):
        """Complete pending provider payments. A real adapter would do this from a signed webhook."""
        due = self.run("SELECT * FROM tx WHERE status='pending' AND settle_at<=? "
                       "AND id NOT IN (SELECT tx_id FROM disputes WHERE status='open')", self.clock()).fetchall()
        for t in due:
            self.run("UPDATE tx SET status='succeeded' WHERE id=?", t["id"])
            if t["kind"] == "deposit":          # the customer approved it on their phone (simulated)
                self.post(t["id"], (f"external:{t['provider']}", -t["amount"]), (f"wallet:{t['user_id']}", t["amount"]))
                self.stamp_balances()
                continue
            self.post(t["id"], ("holding", -(t["amount"] + t["fee"])),
                      (f"external:{t['provider']}", t["amount"]), ("revenue:fees", t["fee"]))
        self.stamp_balances()

    # ---- exchange rate: fetched automatically, or typed in by an administrator
    def rate_info(self):
        row = self.one("SELECT value FROM settings WHERE key='rate'")
        return json.loads(row["value"]) if row else {"mode": "auto", "rate": CDF_PER_USD, "updated": None}

    def rate(self):
        return self.rate_info()["rate"]

    def save_rate(self, info):
        self.run("INSERT OR REPLACE INTO settings VALUES('rate',?)", json.dumps(info))

    def is_admin(self, token):
        with self.lock:
            return bool(self.one("SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE token=? AND expires>=? "
                                 "AND role='admin'", sha(token or ""), self.clock()))

    def try_fetch(self):
        try:
            return self.fetch_rate()
        except Exception:          # offline, rate limited or nonsense: the last rate stays in force
            return None

    def set_rate(self, user, b, fetched=None):
        self.require_admin(user, "Exchange rates")
        info, mode, ok = self.rate_info(), b.get("mode"), True
        if mode == "manual":
            rate = b.get("rate")
            if type(rate) is not int or not RATE_RANGE[0] <= rate <= RATE_RANGE[1]:
                raise ApiError(f"Enter a whole number of francs per dollar, from {RATE_RANGE[0]:,} to {RATE_RANGE[1]:,}.")
            info = {"mode": "manual", "rate": rate, "updated": self.clock()}
            self.log(user, f"Set exchange rate to {rate:,} CDF per USD")
        elif mode == "auto":
            ok = fetched is not None
            info = {"mode": "auto", "rate": fetched if ok else info["rate"],
                    "updated": self.clock() if ok else info["updated"] if info["mode"] == "auto" else None}
            self.log(user, "Switched exchange rate to automatic")
        else:
            raise ApiError("Choose automatic or manual.")
        self.save_rate(info)
        return {**info, "fetched": ok}

    def refresh_rate(self):
        """Fetch a new rate if automatic mode is on and the last one is old. The download runs outside the lock."""
        with self.lock:
            info = self.rate_info()
        if info["mode"] != "auto" or (info["updated"] and self.clock() - info["updated"] < RATE_EVERY):
            return
        rate = self.try_fetch()
        with self.lock:
            if rate and self.rate_info()["mode"] == "auto":     # an admin may have switched to manual meanwhile
                self.save_rate({"mode": "auto", "rate": rate, "updated": self.clock()})

    # ---- which payment services are switched on
    def services_off(self):
        return [r["id"] for r in self.run("SELECT id FROM services_off ORDER BY id")]

    def require_service(self, service):
        if self.one("SELECT 1 FROM services_off WHERE id=?", service):
            name = next(n for _, i, n in SERVICES if i == service)
            raise ApiError(f"{name}: this service is not available right now.", 503)

    def set_service(self, user, b):
        self.require_admin(user, "Payment services")
        service, active = b.get("id"), b.get("active")
        name = next((n for _, i, n in SERVICES if i == service), None)
        if not name or type(active) is not bool:
            raise ApiError("Unknown service.")
        if active == (service in self.services_off()):     # only announce a real change
            self.tell(None, f"{name} is available again" if active else f"{name} is unavailable",
                      "You can use this service again." if active else "We have paused this service for now.")
        if active:
            self.run("DELETE FROM services_off WHERE id=?", service)
        else:
            self.run("INSERT OR IGNORE INTO services_off VALUES(?)", service)
        self.log(user, f"{'Activated' if active else 'Deactivated'} {name}")
        return {"id": service, "active": active}

    # ---- OTP, sign-up, sign-in
    def find_user(self, identifier):
        raw = str(identifier or "").strip()
        if "@" in raw:
            return self.one("SELECT * FROM users WHERE LOWER(email)=LOWER(?)", raw)
        return self.one("SELECT * FROM users WHERE phone=?", normalize_phone(raw))

    def send_otp(self, phone, purpose, data=None):
        now = self.clock()
        old = self.one("SELECT sent FROM otps WHERE phone=?", phone)
        if old and now - old["sent"] < OTP_COOLDOWN:
            raise ApiError(f"Wait {int(OTP_COOLDOWN - (now - old['sent'])) + 1}s before requesting another code.", 429)
        code = f"{secrets.randbelow(10**6):06d}"
        self.run("INSERT OR REPLACE INTO otps VALUES(?,?,?,?,0,?,?,NULL)",
                 phone, purpose, sha(phone + code), now + OTP_TTL, now, json.dumps(data or {}))
        out = {"phone": phone, "expires_in": OTP_TTL}
        to_email = (data or {}).get("email") if purpose == "signup" else None
        if not to_email and purpose in ("reset", "login"):
            user = self.one("SELECT email FROM users WHERE phone=?", phone)
            to_email = user["email"] if user and user["email"] else None
        if self.mailer and to_email:
            subjects = {
                "signup": ("Your LIPAPay verification code",
                           f"Welcome to LIPAPay!\n\nYour 6-digit verification code is: {code}\n\nThis code expires in 2 minutes. Never share it with anyone."),
                "login": ("Your LIPAPay sign-in code",
                          f"Your LIPAPay 6-digit sign-in code is: {code}\n\nThis code expires in 2 minutes. If you did not try to sign in, change your PIN immediately."),
                "reset": ("Your LIPAPay PIN reset code",
                          f"Your LIPAPay PIN reset code is {code}. It works for a few minutes. If you did not ask for it, ignore this email."),
            }
            subject, body = subjects.get(purpose, ("Your LIPAPay verification code", f"Your LIPAPay code is: {code}"))
            out["_mail"] = (to_email, subject, body)
            out["sent_to"] = to_email
        elif self.demo:                      # no SMS/email gateway: the code is shown on screen in demo mode only
            out["demo_code"] = code
        return out

    def signup_start(self, b):
        name = str(b.get("name") or "").strip()
        email = str(b.get("email") or "").strip().lower() or None
        if not 2 <= len(name) <= 60:
            raise ApiError("Enter your full name.")
        if not self.demo and not email:
            raise ApiError("Enter your email address to receive your verification code.")
        if email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
            raise ApiError("That email address does not look right.")
        if b.get("terms") is not True:
            raise ApiError("Please accept the Terms of Service and Privacy Policy.")
        phone = normalize_phone(b.get("phone"))
        if self.one("SELECT 1 FROM users WHERE phone=?", phone):
            raise ApiError("This number already has an account. Sign in or reset your PIN.", 409)
        if email and self.one("SELECT 1 FROM users WHERE LOWER(email)=LOWER(?)", email):
            raise ApiError("This email address already has an account. Sign in or reset your PIN.", 409)
        if not self.demo and not self.mailer:
            raise ApiError("Email verification is not configured on the server yet. Add LIPA_MAIL_USER and LIPA_MAIL_APP_PASSWORD.", 503)
        return self.send_otp(phone, "signup", {"name": name, "email": email})

    def reset_start(self, b):
        raw = str(b.get("phone") or b.get("email") or "").strip()
        if "@" in raw:
            user = self.one("SELECT * FROM users WHERE LOWER(email)=LOWER(?) AND role='customer'", raw)
            if not user:
                return {"phone": raw, "expires_in": OTP_TTL}
            return self.send_otp(user["phone"], "reset")
        phone = normalize_phone(raw)
        if not self.one("SELECT 1 FROM users WHERE phone=? AND role='customer'", phone):
            return {"phone": phone, "expires_in": OTP_TTL}   # do not reveal which numbers exist
        return self.send_otp(phone, "reset")

    def otp_resend(self, b):
        phone = normalize_phone(b.get("phone"))
        row = self.one("SELECT purpose,data FROM otps WHERE phone=?", phone)
        if not row:
            raise ApiError("Start again to get a new code.")
        return self.send_otp(phone, row["purpose"], json.loads(row["data"]))

    def otp_verify(self, b):
        raw = str(b.get("phone") or b.get("email") or "").strip()
        if "@" in raw:
            user = self.find_user(raw)
            phone = user["phone"] if user else ""
        else:
            phone = normalize_phone(raw)
        row = self.one("SELECT * FROM otps WHERE phone=?", phone) if phone else None
        if not row or not row["code"] or self.clock() > row["expires"]:
            raise ApiError("That code has expired. Request a new one.")
        if row["tries"] >= OTP_TRIES:
            raise ApiError("Too many attempts. Request a new code.", 429)
        if not hmac.compare_digest(row["code"], sha(phone + str(b.get("code")))):
            self.run("UPDATE otps SET tries=tries+1 WHERE phone=?", phone)
            raise ApiError("Incorrect code. Check it and try again.")
        ticket = secrets.token_urlsafe(24)
        self.run("UPDATE otps SET code=NULL, ticket=?, expires=? WHERE phone=?", sha(ticket), self.clock() + 600, phone)
        return {"ticket": ticket, "purpose": row["purpose"]}

    def set_pin(self, b):
        pin = str(b.get("pin") or "")
        check_new_pin(pin)
        if pin != b.get("confirm"):
            raise ApiError("The two PINs do not match.")
        row = self.one("SELECT * FROM otps WHERE ticket=?", sha(str(b.get("ticket"))))
        if not row or self.clock() > row["expires"]:
            raise ApiError("Verification expired. Start again.")
        data = json.loads(row["data"])
        if row["purpose"] == "signup":
            uid = self.add_user(row["phone"], data["name"], pin, data["email"], credit=10_000 if self.demo else 0)
            self.tell(uid, "Welcome to LIPAPay", "Your account is ready. Verify your identity to unlock higher limits.")
        else:
            uid = self.one("SELECT id FROM users WHERE phone=?", row["phone"])["id"]
            salt = secrets.token_hex(16)
            self.run("UPDATE users SET salt=?, pin=?, fails=0, locked=0 WHERE id=?", salt, hash_pin(pin, salt), uid)
            self.run("DELETE FROM sessions WHERE user_id=?", uid)
            self.tell(uid, "PIN changed", "Your security PIN was changed. If this was not you, contact support immediately.")
        self.run("DELETE FROM otps WHERE phone=?", row["phone"])
        return self.new_session(uid)

    def new_session(self, uid):
        token = secrets.token_urlsafe(32)
        self.run("INSERT INTO sessions(token,user_id,expires,seen) VALUES(?,?,?,?)", sha(token), uid, self.clock() + SESSION_TTL, self.clock())
        return {"token": token}

    def verify_pin(self, user, pin):
        now = self.clock()
        if user["locked"] > now:
            raise ApiError(f"Too many wrong PINs. Try again in {int(user['locked'] - now) // 60 + 1} min.", 423)
        if not hmac.compare_digest(user["pin"], hash_pin(str(pin or ""), user["salt"])):
            fails = user["fails"] + 1
            locked = now + PIN_LOCK if fails >= PIN_TRIES else 0
            self.run("UPDATE users SET fails=?, locked=? WHERE id=?", 0 if locked else fails, locked, user["id"])
            raise ApiError("Too many wrong PINs. Locked for 5 minutes." if locked else
                           f"Wrong PIN. {PIN_TRIES - fails} attempt(s) left.", 423 if locked else 403)
        self.run("UPDATE users SET fails=0, locked=0 WHERE id=?", user["id"])

    def login(self, b):
        identifier = b.get("phone") or b.get("email") or b.get("identifier")
        user = self.find_user(identifier)
        if not user:
            raise ApiError("Phone number, email, or PIN is incorrect.", 403)
        try:
            self.verify_pin(user, b.get("pin"))
        except ApiError as e:
            if e.status == 403:
                raise ApiError("Phone number, email, or PIN is incorrect.", 403)
            raise
        if user["status"] == "blocked":
            raise ApiError("This account is blocked. Contact support.", 403)
        if user["role"] == "admin":
            self.check_password(user, b.get("password"))
        if user["twofa"]:
            if not b.get("code"):
                return {**self.send_otp(user["phone"], "login"), "code_needed": True}
            row = self.one("SELECT * FROM otps WHERE phone=? AND purpose='login'", user["phone"])
            if not row or self.clock() > row["expires"] or row["tries"] >= OTP_TRIES:
                raise ApiError("That code has expired. Sign in again.")
            if not hmac.compare_digest(row["code"], sha(user["phone"] + str(b.get("code")))):
                self.run("UPDATE otps SET tries=tries+1 WHERE phone=?", user["phone"])
                raise ApiError("Incorrect code. Check it and try again.")
            self.run("DELETE FROM otps WHERE phone=?", user["phone"])
        if user["role"] == "customer":
            self.tell(user["id"], "New sign-in", "Your account was signed in to. If this was not you, change your PIN now and contact support.")
        else:
            self.log(user, "Signed in")
        return self.new_session(user["id"])

    def demo_session(self, b):
        """One-click entry to the seeded accounts. Does not exist outside demo mode."""
        phone = {"customer": "+243999228985", "admin": "+243990000001", "merchant": "+243990000002",
                 "agent": "+243990000003"}.get(b.get("role"))
        if not self.open_demo:
            raise ApiError("Skip sign-in is turned off on this server.", 403)
        user = self.demo and phone and self.one("SELECT id FROM users WHERE phone=?", phone)
        if not user:
            raise ApiError("Not found.", 404)
        return self.new_session(user["id"])

    def authenticate(self, token):
        row = self.one("SELECT * FROM sessions WHERE token=?", sha(token or ""))
        if not row or row["expires"] < self.clock():
            raise ApiError("Your session ended. Please sign in again.", 401)
        self.run("UPDATE sessions SET expires=?, seen=? WHERE token=?", self.clock() + SESSION_TTL, self.clock(), row["token"])
        user = self.one("SELECT * FROM users WHERE id=?", row["user_id"])
        if user["status"] == "blocked":
            raise ApiError("This account is blocked. Contact support.", 403)
        return user

    def logout(self, token):
        self.run("DELETE FROM sessions WHERE token=?", sha(token or ""))
        return {}

    # ---- wallet and payments
    @staticmethod
    def public_tx(t):
        return {k: t[k] for k in ("ref", "kind", "provider", "party", "party_name", "amount", "fee", "status", "created", "currency", "balance_after")}

    def me(self, user):
        rows = self.run("SELECT * FROM tx WHERE user_id=? ORDER BY id DESC LIMIT 50", user["id"]).fetchall()
        return {"name": user["name"], "phone": user["phone"], "email": user["email"], "address": user["address"], "photo": user["photo"],
                "balance": self.balance(f"wallet:{user['id']}"), "balance_cdf": self.balance(f"wallet:{user['id']}:CDF"), "cdf_rate": self.rate(), "rate_mode": self.rate_info()["mode"], "rate_updated": self.rate_info()["updated"], "off": self.services_off(), "account": self.account_info(user), "fees": self.fees(), "offers": [o for o in self.offers() if not self.merchant_off(o["merchant"])], "reports": self.reports(user["id"]),
                "disputes": self.disputes_for(user["id"]), "kyc": self.kyc_status(user["id"]), "messages": self.messages_for(user["id"]), "ratings": self.ratings(user["id"]),
                "transactions": [{**self.public_tx(t), **({"freeze_until": self.freeze_until(t)} if t["kind"] == "transfer" and (t["status"] == "succeeded" or t["status"] == "pending" and t["provider"] != "lipa") else {})} for t in rows]}

    def reports(self, uid):
        rows = self.run("SELECT id, topic, ref, message, created FROM support WHERE user_id=? ORDER BY id DESC LIMIT 5", uid)
        return [dict(r) for r in rows.fetchall()]

    def support(self, user, b):
        """A customer's message to the support team, shown to administrators."""
        topic, ref, message = b.get("topic"), str(b.get("ref") or "").strip().upper(), str(b.get("message") or "").strip()
        if topic not in SUPPORT_TOPICS:
            raise ApiError("Choose a topic.")
        if not 10 <= len(message) <= 500 or len(ref) > 24:
            raise ApiError("Describe what happened in 10 to 500 characters.")
        if self.one("SELECT COUNT(*) FROM support WHERE user_id=? AND created>?", user["id"], self.clock() - 3600)[0] >= 5:
            raise ApiError("You have sent several messages already. Try again in an hour.", 429)
        self.run("INSERT INTO support(user_id,topic,ref,message,created) VALUES(?,?,?,?,?)",
                 user["id"], topic, ref, message, self.clock())
        return {"reports": self.reports(user["id"])}

    def update_profile(self, user, b):
        """Change name, email or photo. The phone number is the verified identity, so it is not editable."""
        name = str(b.get("name", user["name"]) or "").strip()
        if "address" in b:
            address = str(b.get("address") or "").strip()
            if len(address) > 160:
                raise ApiError("Keep the address under 160 characters.")
            self.run("UPDATE users SET address=? WHERE id=?", address or None, user["id"])
        if name != user["name"] and self.kyc_status(user["id"])["status"] in ("pending", "verified"):
            raise ApiError("Your name is part of your verified identity and cannot be changed here.")
        email = str(b.get("email", user["email"]) or "").strip() or None
        photo = b.get("photo", user["photo"]) or None
        if not 2 <= len(name) <= 60:
            raise ApiError("Enter your full name.")
        if email and (len(email) > 120 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email)):
            raise ApiError("That email address does not look right.")
        if photo and not (isinstance(photo, str) and len(photo) <= 80_000
                          and re.fullmatch(r"data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*", photo)):
            raise ApiError("Choose a JPG, PNG or WebP picture.")
        self.run("UPDATE users SET name=?, email=?, photo=? WHERE id=?", name, email, photo, user["id"])
        self.log(user, "Updated profile")
        return self.me(self.one("SELECT * FROM users WHERE id=?", user["id"]))

    def registered_name(self, phone):
        row = self.one("SELECT name FROM users WHERE phone=? AND role='customer'", phone)
        return row["name"] if row else None

    def lookup(self, user, b):
        """Who a number belongs to, so the sender can check before paying."""
        now = self.clock()
        recent = [at for at in self.lookups.get(user["id"], []) if now - at < 60]
        if len(recent) >= LOOKUPS_PER_MINUTE:
            raise ApiError("Too many numbers checked. Wait a minute.", 429)
        self.lookups[user["id"]] = recent + [now]
        phone = normalize_phone(b.get("phone"))
        return {"phone": phone, "name": self.registered_name(phone), "own": phone == user["phone"]}

    def quote(self, user, b):
        self.require_can_pay(user)
        kind, provider = b.get("kind"), b.get("provider")
        amount = b.get("amount")
        request, currency = None, None
        if kind == "request":
            request = self.one("SELECT r.*, u.name, u.id uid FROM requests r JOIN users u ON u.id=r.user_id WHERE code=?",
                               str(b.get("party") or "").strip().upper())
            if not request or request["tx_ref"]:
                raise ApiError("That payment code is unknown or already paid.")
            if request["uid"] == user["id"]:
                raise ApiError("You cannot pay your own request.")
            amount, currency = request["amount"], request["currency"]   # paid from the account it was asked in
        currency = currency or currency_of(b)
        check_amount(amount, currency, self.rate())
        recipient = None
        if kind == "transfer" and provider in PROVIDERS:
            party = normalize_phone(b.get("party"))
            if party == user["phone"]:
                raise ApiError("You cannot send money to yourself.")
            known = self.registered_name(party)
            name = f"{known} · {PROVIDERS[provider]}" if known else f"{PROVIDERS[provider]} · {party}"
            if provider == "lipa":
                recipient = self.one("SELECT id,name FROM users WHERE phone=? AND role='customer'", party)
                if not recipient:
                    raise ApiError("No LIPA wallet uses that number. Choose a mobile money option.")
                name = recipient["name"]
        elif kind == "request":
            party, provider, name = request["code"], "lipa", request["name"]
        elif kind == "merchant":
            party, provider = str(b.get("party") or "").strip().upper(), "lipa"
            name = MERCHANTS.get(party)
            if not name:
                raise ApiError("Unknown merchant code.")
            if self.merchant_off(party):
                raise ApiError("This merchant cannot take payments right now.", 503)
        elif kind in ("bill", "airtime"):
            party = str(b.get("party") or "").strip()
            if kind == "bill":
                if provider not in BILLERS or not re.fullmatch(r"[A-Za-z0-9\-]{4,20}", party):
                    raise ApiError("Enter the account or reference number (4–20 letters or digits).")
                name = BILLERS[provider]
            else:
                party, provider = normalize_phone(party), "airtime"
                name = f"Airtime · {self.registered_name(party) or party}"
        else:
            raise ApiError("Unsupported payment type.")
        self.require_service(kind if kind in ("airtime", "merchant", "request") else provider)
        fee = fee_for(kind, provider, amount, currency, self.rate(), self.fees())
        self.require_allowance(user, amount, currency)
        return {"kind": kind, "provider": provider, "party": party, "party_name": name,
                "amount": amount, "fee": fee, "total": amount + fee, "currency": currency}

    def pay(self, user, b):
        idem = str(b.get("idempotency_key") or "")
        if not 8 <= len(idem) <= 80:
            raise ApiError("Missing idempotency key.")
        request = sha(json.dumps([b.get(k) for k in ("kind", "provider", "party", "amount", "currency")]))
        old = self.one("SELECT * FROM tx WHERE user_id=? AND idem=?", user["id"], idem)
        if old:                                   # safe retry: never charge twice
            if old["request"] != request:
                raise ApiError("This request key was already used for a different payment.", 409)
            return self.public_tx(old)
        q = self.quote(user, b)
        if b.get("total") != q["total"]:
            raise ApiError("The price changed. Review the payment again.", 409)
        self.verify_pin(user, b.get("pin"))
        wallet = f"wallet:{user['id']}"
        currency = q["currency"]
        if self.balance(account(wallet, currency)) < q["total"]:
            raise ApiError(f"Not enough balance in your {currency} account for this payment and its fee.")
        # Simulated provider outcomes, mobile money only: ...000 is declined, ...999 stays pending briefly.
        status = "succeeded"
        external = q["kind"] == "transfer" and q["provider"] != "lipa"
        if external and q["party"].endswith("000"):
            status = "failed"
        elif external and q["party"].endswith("999"):
            status = "pending"
        tid = self.new_tx(user["id"], q["kind"], q["provider"], q["party"], q["party_name"], q["amount"], q["fee"],
                          status, self.clock() + PENDING_SECONDS if status == "pending" else None, idem, request, currency)
        if status == "pending":                   # funds are held until the provider answers
            self.post(tid, (wallet, -q["total"]), ("holding", q["total"]))
        elif status == "succeeded":
            if q["kind"] == "transfer" and q["provider"] == "lipa":     # arrives at once, the recipient does nothing
                rid = self.one("SELECT id FROM users WHERE phone=?", q["party"])["id"]
                self.post(tid, (wallet, -q["total"]), (f"wallet:{rid}", q["amount"]), ("revenue:fees", q["fee"]))
                self.new_tx(rid, "received", "lipa", user["phone"], user["name"], q["amount"], 0, "succeeded",
                            idem="recv:" + self.one("SELECT ref FROM tx WHERE id=?", tid)["ref"], currency=currency)
            elif q["kind"] == "merchant":
                self.post(tid, (wallet, -q["total"]), (f"merchant:{q['party']}", q["amount"]))
            elif q["kind"] == "request":
                owner = self.one("SELECT u.* FROM requests r JOIN users u ON u.id=r.user_id WHERE code=?", q["party"])
                to = f"merchant:{owner['org']}" if owner["role"] == "merchant" else f"wallet:{owner['id']}"
                self.post(tid, (wallet, -q["total"]), (to, q["amount"]))
                self.run("UPDATE requests SET tx_ref=(SELECT ref FROM tx WHERE id=?) WHERE code=?", tid, q["party"])
                if owner["role"] == "customer":
                    self.new_tx(owner["id"], "received", "lipa", user["phone"], user["name"], q["amount"], 0, "succeeded", currency=currency)
            else:
                self.post(tid, (wallet, -q["total"]), (f"external:{q['provider']}", q["amount"]),
                          ("revenue:fees", q["fee"]))
        return self.public_tx(self.one("SELECT * FROM tx WHERE id=?", tid))

    # ---- deposit from mobile money (demo only: no operator is connected)
    def deposit(self, user, b):
        provider, amount, idem = b.get("provider"), b.get("amount"), str(b.get("idempotency_key") or "")
        if not self.demo:
            raise ApiError("Deposits are not available yet.", 503)
        if provider not in PROVIDERS or provider == "lipa" or not 8 <= len(idem) <= 80:
            raise ApiError("Invalid deposit request.")
        currency = currency_of(b)
        check_amount(amount, currency, self.rate())
        # the number to collect from: any mobile money number, whose owner approves on that phone
        phone = normalize_phone(b.get("phone") or user["phone"])
        request = sha(json.dumps(["deposit", provider, phone, amount, currency]))
        old = self.one("SELECT * FROM tx WHERE user_id=? AND idem=?", user["id"], idem)
        if old:
            if old["request"] != request:
                raise ApiError("This request key was already used.", 409)
            return self.public_tx(old)
        self.require_service(provider)
        tid = self.new_tx(user["id"], "deposit", provider, phone, f"Deposit · {PROVIDERS[provider]}", amount, 0,
                          "pending", self.clock() + DEPOSIT_SECONDS, idem, request, currency)
        return self.public_tx(self.one("SELECT * FROM tx WHERE id=?", tid))

    # ---- payment requests, invoices and links
    def create_request(self, user, b):
        amount, kind = b.get("amount"), b.get("type")
        if user["role"] not in ("customer", "merchant") or kind not in ("request", "invoice", "link"):
            raise ApiError("Not allowed.", 403)
        currency = currency_of(b)
        check_amount(amount, currency, self.rate())
        self.require_service("request")
        code = "R" + secrets.token_hex(4).upper()
        self.run("INSERT INTO requests(code,user_id,type,amount,note,created,currency) VALUES(?,?,?,?,?,?,?)", code,
                 user["id"], kind, amount, str(b.get("note") or "").strip()[:80], self.clock(), currency)
        self.log(user, f"Created {kind} {code}")
        return {"code": code, "amount": amount, "type": kind, "currency": currency}

    # ---- agent cash services
    def agent_cash(self, agent, b):
        if agent["role"] != "agent":
            raise ApiError("Agents only.", 403)
        if agent["status"] != "active":
            raise ApiError("This outlet is waiting for validation." if agent["status"] == "pending" else "This outlet is suspended.", 403)
        direction, amount, idem = b.get("direction"), b.get("amount"), str(b.get("idempotency_key") or "")
        if direction not in ("in", "out") or not 8 <= len(idem) <= 80:
            raise ApiError("Invalid cash request.")
        if type(amount) is not int or not 100 <= amount <= MAX_PAYMENT:
            raise ApiError("Enter an amount from $1.00 to $1,000.00.")
        rules = self.rules_of(agent)
        if not rules["cash_" + direction]:
            raise ApiError(f"Your outlet is not allowed to do cash {direction}.", 403)
        if amount > rules["max"]:
            raise ApiError(f"Your limit per operation is ${rules['max'] / 100:,.2f}.", 403)
        phone = normalize_phone(b.get("phone"))
        customer = self.one("SELECT * FROM users WHERE phone=? AND role='customer'", phone)
        request = sha(json.dumps([direction, phone, amount]))
        old = self.one("SELECT * FROM tx WHERE user_id=? AND idem=?", agent["id"], idem)
        if old:
            if old["request"] != request:
                raise ApiError("This request key was already used.", 409)
            return self.public_tx(old)
        if not customer:
            raise ApiError("No customer wallet uses that number.")
        # cash in is authorised by the agent; cash out by the customer, who types their own PIN
        self.verify_pin(agent if direction == "in" else customer, b.get("pin"))
        float_acct, wallet = f"wallet:{agent['id']}", f"wallet:{customer['id']}"
        source, target = (float_acct, wallet) if direction == "in" else (wallet, float_acct)
        if self.balance(source) < amount:
            raise ApiError("Not enough float." if direction == "in" else "The customer does not have enough balance.")
        kind, commission = f"cash_{direction}", (amount + 50) // 100
        tid = self.new_tx(agent["id"], kind, "agent", phone, customer["name"], amount, 0, "succeeded", None, idem, request)
        self.post(tid, (source, -amount), (target, amount))
        self.post(tid, (f"commission:{agent['id']}", commission), ("revenue:fees", -commission))
        self.new_tx(customer["id"], kind, "agent", agent["phone"], agent["name"], amount, 0, "succeeded")
        self.log(agent, f"Cash {direction} {amount / 100:.2f} for {phone}")
        return self.public_tx(self.one("SELECT * FROM tx WHERE id=?", tid))

    def log(self, user, action):
        self.run("INSERT INTO audit(user_id,action,at) VALUES(?,?,?)", user["id"], action, self.clock())

    # ---- routing
    def stamp(self, at):
        return time.strftime("%d %b %Y %H:%M", time.gmtime(at + 3600))

    def read_only(self, build, user):
        """Builds a screen from a local copy of the records when the database is across the network."""
        if not hasattr(self.db, "snapshot"):
            return build(user)
        hosted, copy = self.db, self.db.snapshot()
        self.db = copy
        try:
            return build(user)
        finally:
            self.db = hosted
            copy.close()

    def handle(self, method, path, body, token):
        status, out = self._handle(method, path, body, token)
        mail = out.pop("_mail", None) if isinstance(out, dict) else None
        if mail and self.mailer:                  # sent after the database is released
            try:
                self.mailer(*mail)
            except Exception as problem:
                print("Email failed:", problem, flush=True)
                return 502, {"error": "The email could not be sent. Check the Gmail settings and try again."}
        return status, out

    def _handle(self, method, path, body, token):
        fetched = None                            # download before taking the lock, so nobody waits on the network
        if (method, path) == ("POST", "/api/admin/rate") and body.get("mode") == "auto" and self.is_admin(token):
            fetched = self.try_fetch()
        with self.lock:
            public = {"/api/signup": self.signup_start, "/api/reset": self.reset_start, "/api/otp/resend": self.otp_resend,
                      "/api/otp/verify": self.otp_verify, "/api/pin": self.set_pin, "/api/login": self.login,
                      "/api/demo": self.demo_session, "/api/reset/help": self.reset_help}
            self.db.execute("BEGIN IMMEDIATE")
            try:
                self.settle()
                if method == "POST" and path in public:
                    out = public[path](body)
                elif method == "POST" and path == "/api/logout":
                    out = self.logout(token)
                elif (method, path) in (("GET", "/api/me"), ("POST", "/api/quote"), ("POST", "/api/pay")):
                    user = self.authenticate(token)
                    if user["role"] != "customer":
                        raise ApiError("Use the business portal for this account.", 403)
                    out = (self.read_only(self.me, user) if path == "/api/me" else
                           self.quote(user, body) if path == "/api/quote" else self.pay(user, body))
                elif (method, path) == ("POST", "/api/lookup"):
                    user = self.authenticate(token)
                    if user["role"] != "customer":
                        raise ApiError("Customers only.", 403)
                    out = self.lookup(user, body)
                elif method == "POST" and path in ("/api/dispute", "/api/dispute/cancel", "/api/dispute/reply", "/api/rating"):
                    user = self.authenticate(token)
                    if user["role"] != "customer":
                        raise ApiError("Customers only.", 403)
                    out = {"/api/dispute": self.freeze, "/api/dispute/cancel": self.cancel_freeze,
                           "/api/dispute/reply": self.reply_dispute, "/api/rating": self.rate_app}[path](user, body)
                elif (method, path) == ("POST", "/api/admin/dispute"):
                    out = self.decide_dispute(self.authenticate(token), body)
                elif (method, path) == ("POST", "/api/kyc"):
                    user = self.authenticate(token)
                    if user["role"] != "customer":
                        raise ApiError("Customers only.", 403)
                    out = self.submit_kyc(user, body)
                elif (method, path) == ("POST", "/api/admin/kyc"):
                    out = self.decide_kyc(self.authenticate(token), body)
                elif (method, path) == ("POST", "/api/admin/announce"):
                    out = self.announce(self.authenticate(token), body)
                elif (method, path) == ("POST", "/api/support"):
                    user = self.authenticate(token)
                    if user["role"] != "customer":
                        raise ApiError("Customers only.", 403)
                    out = self.support(user, body)
                elif (method, path) == ("POST", "/api/profile"):
                    user = self.authenticate(token)
                    if user["role"] != "customer":
                        raise ApiError("Customers only.", 403)
                    out = self.update_profile(user, body)
                elif (method, path) == ("POST", "/api/deposit"):
                    user = self.authenticate(token)
                    if user["role"] != "customer":
                        raise ApiError("Customers only.", 403)
                    out = self.deposit(user, body)
                elif (method, path) == ("POST", "/api/account"):
                    out = self.account_do(self.authenticate(token), body, token)
                elif (method, path) == ("POST", "/api/portal/do"):
                    out = self.portal_do(self.authenticate(token), body, token)
                elif (method, path) == ("POST", "/api/admin/do"):
                    out = self.admin_do(self.authenticate(token), body)
                elif (method, path) == ("POST", "/api/admin/rate"):
                    out = self.set_rate(self.authenticate(token), body, fetched)
                elif (method, path) == ("POST", "/api/admin/service"):
                    out = self.set_service(self.authenticate(token), body)
                elif (method, path) == ("POST", "/api/request"):
                    out = self.create_request(self.authenticate(token), body)
                elif (method, path) == ("POST", "/api/agent/cash"):
                    out = self.agent_cash(self.authenticate(token), body)
                elif (method, path) == ("GET", "/api/portal"):
                    out = self.read_only(lambda user: portal_data(self, user, ApiError), self.authenticate(token))
                else:
                    raise ApiError("Not found.", 404)
                self.stamp_balances()
                self.db.execute("COMMIT")
                return 200, out
            except ApiError as e:
                self.db.execute("COMMIT")        # keep failed-attempt counters
                return e.status, {"error": str(e)}
            except Exception:
                self.db.execute("ROLLBACK")
                raise


# the React front end, built from ui/ into web/
# the customer app and the administrator page are separate files; both use the same API and database
STATIC = {"/": ("index.html", "text/html"), "/admin": ("admin.html", "text/html"), "/admin.html": ("admin.html", "text/html"),
          "/merchant": ("admin.html", "text/html"), "/merchant.html": ("admin.html", "text/html"),
          "/agent": ("admin.html", "text/html"), "/agent.html": ("admin.html", "text/html"),
          "/portal.html": ("admin.html", "text/html"), "/map.html": ("map.html", "text/html"), "/sw.js": ("sw.js", "text/javascript"),
          **{f"/assets/{n}.{e}": (f"assets/{n}.{e}", t) for n in ("app", "admin") for e, t in (("js", "text/javascript"), ("css", "text/css"))}}
PORTAL_ROUTES = {
    "/admin": ("admin", b"LIPAPay Administrator"),
    "/admin.html": ("admin", b"LIPAPay Administrator"),
    "/portal.html": ("admin", b"LIPAPay Administrator"),
    "/merchant": ("merchant", b"LIPAPay Merchant Portal"),
    "/merchant.html": ("merchant", b"LIPAPay Merchant Portal"),
    "/agent": ("agent", b"LIPAPay Agent Portal"),
    "/agent.html": ("agent", b"LIPAPay Agent Portal"),
}


def make_handler(app):
    class Handler(BaseHTTPRequestHandler):
        def reply(self, status, data, ctype="application/json"):
            self.send_response(status)
            self.send_header("Content-Type", ctype + "; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(data)

        def api(self, method):
            try:
                size = int(self.headers.get("Content-Length") or 0)
                if not 0 <= size <= {"/api/profile": 100_000, "/api/kyc": 700_000}.get(self.path, 10_000):   # room for a small photo
                    return self.reply(413, b'{"error":"Request too large."}')
                body = json.loads(self.rfile.read(size) or b"{}")
                if not isinstance(body, dict):
                    raise ValueError
            except ValueError:
                return self.reply(400, b'{"error":"Invalid request."}')
            token = (self.headers.get("Authorization") or "").removeprefix("Bearer ")
            try:
                status, out = app.handle(method, self.path.split("?")[0], body, token)
            except Exception as e:
                self.log_error("%r", e)
                status, out = 500, {"error": "Something went wrong."}
            self.reply(status, json.dumps(out).encode())

        def do_GET(self):
            if self.path.startswith("/api/"):
                return self.api("GET")
            req_path = self.path.split("?")[0]
            hit = STATIC.get(req_path)
            if not hit:
                return self.reply(404, b"Not found", "text/plain")
            body = (ROOT / "web" / hit[0]).read_bytes()
            if req_path in PORTAL_ROUTES:
                kind, title = PORTAL_ROUTES[req_path]
                body = body.replace(b"<title>LIPAPay Administrator</title>", b"<title>" + title + b"</title>", 1)
                body = body.replace(b"<head>", f'<head>\n<script>window.__PORTAL__="{kind}"</script>'.encode(), 1)
            if hit[0] in ("index.html", "admin.html") and not app.open_demo:     # tells the page to ask for a sign-in
                body = body.replace(b"<head>", b"<head>\n<script>window.__LOCKED__=1</script>", 1)
            self.reply(200, body, hit[1])

        def do_POST(self):
            self.api("POST")
    return Handler


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    online = os.environ.get("DATABASE_URL", "")            # a PostgreSQL address, e.g. from Supabase
    demo = os.environ.get("LIPA_DEMO", "0") == "1"
    open_demo = os.environ.get("LIPA_OPEN", "0") == "1"
    staff_pin = os.environ.get("LIPA_STAFF_PIN") or f"{secrets.randbelow(10_000):04d}"
    admin_phone = os.environ.get("LIPA_ADMIN_PHONE", "+243990000001")
    admin_name = os.environ.get("LIPA_ADMIN_NAME", "Operations Admin")
    app = App(online or os.environ.get("LIPA_DB", str(ROOT / "lipapay.db")), demo=demo,
              open_demo=open_demo, staff_pin=staff_pin, admin_phone=admin_phone, admin_name=admin_name)
    if not os.environ.get("LIPA_STAFF_PIN"):
        print(f"Admin PIN (only used when the database is first initialized): {staff_pin}")
    print("Database:", "PostgreSQL" if online else "SQLite file", "· mode:", "demo" if demo else "production")
    def keep_rate_fresh():
        while True:
            try:
                app.refresh_rate()
            except Exception as problem:          # never let one bad moment stop the updates
                print("Rate update failed:", problem, flush=True)
            time.sleep(600)

    threading.Thread(target=keep_rate_fresh, daemon=True).start()
    print(f"LIPAPay on http://0.0.0.0:{port}  (demo mode: {app.demo})", flush=True)
    ThreadingHTTPServer(("0.0.0.0", port), make_handler(app)).serve_forever()
