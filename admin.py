"""Administrator actions and the records behind the admin screens. Mixed into the app in server.py.
An account with no `perms` is the owner; other staff may only use the sections they were given."""
import hmac
import json
import secrets
from kyc import DOCS

DEFAULT_FEES = {"mobile_bp": 150, "mobile_min": 50, "bill_flat": 25, "airtime_bp": 100}   # bp = 1/100 of 1%; amounts in US cents
FEE_LIMIT = 1000                                   # 10% or $10
SECTIONS = ["Payment services", "Ratings", "Support messages", "Customers", "KYC verification", "Wallet management",
            "Transactions", "Transfers & payouts", "Merchants", "Agents", "Payment providers", "Settlements",
            "Fees & tariffs", "Exchange rates", "Offers & campaigns", "Fraud & disputes", "Reports & analytics",
            "Audit logs", "System messages"]     # "Staff & permissions" stays with the owner
OFFERS = [("CITY01", "Rewards on eligible purchases", "Shop, pay at the counter and collect rewards."),
          ("COFFEE", "10% off your next order", "Pay once, get 10% off the order after."),
          ("TECHZN", "Save $5 on accessories", "Buy an accessory and save five dollars.")]
# which screens need which records
NEEDS = {"customers": ["Customers", "Wallet management", "System messages", "KYC verification"],
         "merchants": ["Merchants", "Settlements", "Offers & campaigns"],
         "txs": ["Customers", "Transactions", "Transfers & payouts", "Reports & analytics", "Fraud & disputes", "Payment providers"],
         "agents": ["Agents"], "staff": [], "ratings": ["Ratings"], "support": ["Support messages"], "settlements": ["Settlements"],
         "offers": ["Offers & campaigns"], "messages": ["System messages"], "audit": ["Audit logs"], "fees": ["Fees & tariffs"],
         "asks": ["Agents", "Settlements"], "pin_requests": ["Customers"], "integrations": []}
ACTIONS = {"account_status": ("Customers", "Agents", "Wallet management"), "unlock": ("Customers",), "message": ("Customers", "System messages"),
           "support_reply": ("Support messages",), "support_status": ("Support messages",), "kyc_revoke": ("KYC verification",),
           "merchant_status": ("Merchants",), "settle": ("Settlements",), "agent_float": ("Agents",), "fees": ("Fees & tariffs",),
           "offer_save": ("Offers & campaigns",), "offer_toggle": ("Offers & campaigns",), "offer_delete": ("Offers & campaigns",),
           "services_all": ("Payment services",), "staff_add": (), "staff_update": (), "staff_pin": (), "staff_signout": (),
           "ask_decide": ("Agents", "Settlements"),
           "send_reset": ("Customers",), "close_request": ("Customers",), "remove_password": ("Customers",), "signout_customer": ("Customers",),
           "customer_update": ("Customers",), "customer_photos": ("Customers", "KYC verification"), "send_statement": ("Customers", "Transactions"),
           "correct_tx": (), "agent_create": ("Agents",), "agent_approve": ("Agents",), "agent_rules": ("Agents",),
           "integration_save": (), "integration_clear": ()}
CRUCIAL_ACTIONS = frozenset({
    "account_status", "kyc_revoke", "merchant_status", "settle", "agent_float",
    "fees", "services_all", "staff_add", "staff_update", "staff_pin", "staff_signout",
    "ask_decide", "correct_tx", "remove_password", "integration_save", "integration_clear",
})

INTEGRATIONS = {
    "whatsapp": {
        "name": "WhatsApp",
        "fields": ("phone_number_id", "business_account_id", "webhook_url"),
        "secrets": ("access_token", "verify_token", "app_secret"),
        "modes": (),
    },
    "pawapay": {
        "name": "PawaPay",
        "fields": ("base_url", "webhook_url"),
        "secrets": ("api_token", "webhook_secret"),
        "modes": ("sandbox", "live"),
    },
    "google_cloud": {
        "name": "Google Cloud",
        "fields": ("project_id", "region", "service_account_email"),
        "secrets": ("api_key", "service_account_key"),
        "modes": (),
    },
}


def _mask(value):
    s = str(value or "")
    if not s:
        return ""
    return "••••" + s[-4:] if len(s) >= 8 else "••••"


class Admin:
    def admin_tables(self):
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS merchants_off(code TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS offers(id INTEGER PRIMARY KEY, merchant TEXT, title TEXT, detail TEXT, active INTEGER);
        CREATE TABLE IF NOT EXISTS settlements(id INTEGER PRIMARY KEY, at REAL, code TEXT, usd INTEGER, cdf INTEGER, bank_ref TEXT, who TEXT);
        """)
        for table, column, kind in (("users", "status", "TEXT DEFAULT 'active'"), ("users", "perms", "TEXT"),
                                    ("support", "status", "TEXT DEFAULT 'open'"), ("support", "reply", "TEXT")):
            if column not in [c["name"] for c in self.db.execute(f"PRAGMA table_info({table})")]:
                self.db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {kind}")
        if not self.one("SELECT 1 FROM settings WHERE key='offers'"):
            for code, title, detail in OFFERS:
                self.run("INSERT INTO offers(merchant,title,detail,active) VALUES(?,?,?,1)", code, title, detail)
            self.run("INSERT INTO settings VALUES('offers','seeded')")

    def fees(self):
        row = self.one("SELECT value FROM settings WHERE key='fees'")
        return json.loads(row["value"]) if row else dict(DEFAULT_FEES)

    def _raw_integrations(self):
        row = self.one("SELECT value FROM settings WHERE key='integrations'")
        try:
            data = json.loads(row["value"]) if row else {}
            return data if isinstance(data, dict) else {}
        except ValueError:
            return {}

    def integrations_public(self):
        """Return API integration config with secret values masked so keys never leave the server."""
        raw = self._raw_integrations()
        out = {}
        for key, spec in INTEGRATIONS.items():
            saved = raw.get(key) if isinstance(raw.get(key), dict) else {}
            secrets_info = {
                s: {"configured": bool(saved.get(s)), "preview": _mask(saved.get(s))}
                for s in spec["secrets"]
            }
            fields = {f: str(saved.get(f) or "") for f in spec["fields"]}
            configured = any(info["configured"] for info in secrets_info.values()) or any(fields.values())
            entry = {
                "enabled": bool(saved.get("enabled")),
                "configured": configured,
                "updated": saved.get("updated"),
                "fields": fields,
                "secrets": secrets_info,
            }
            if spec["modes"]:
                entry["mode"] = saved.get("mode") if saved.get("mode") in spec["modes"] else spec["modes"][0]
            out[key] = entry
        return out

    def offers(self, only_active=True):
        rows = self.run("SELECT * FROM offers" + (" WHERE active=1" if only_active else "") + " ORDER BY id").fetchall()
        return [dict(r) for r in rows]

    def merchant_off(self, code):
        return bool(self.one("SELECT 1 FROM merchants_off WHERE code=?", code))

    @staticmethod
    def perms_of(user):
        return None if user["perms"] is None else json.loads(user["perms"])

    def require_admin(self, user, *sections):
        """The owner may do anything; other staff need one of the sections. No sections: owner only."""
        if user["role"] != "admin":
            raise self.error("Administrators only.", 403)
        perms = self.perms_of(user)
        if perms is not None and not set(sections) & set(perms):
            raise self.error("Your staff account does not have this permission.", 403)

    def require_can_pay(self, user):
        if user["status"] != "active":
            raise self.error("Payments from your account are paused. Contact support.", 403)

    def admin_data(self, user):
        q = lambda sql, *a: [dict(r) for r in self.run(sql, *a).fetchall()]
        now = self.clock()
        people = q("SELECT u.*, k.status kyc FROM users u LEFT JOIN kyc k ON k.user_id=u.id ORDER BY u.id")
        person = lambda u: {"id": u["id"], "name": u["name"], "phone": u["phone"], "status": u["status"], "locked": u["locked"] > now,
                            "usd": self.balance(f"wallet:{u['id']}"), "cdf": self.balance(f"wallet:{u['id']}:CDF")}
        docs = {r["user_id"]: r for r in q("SELECT user_id, doc_type, document IS NOT NULL has FROM kyc")}
        seen = {r["user_id"]: r for r in q("SELECT user_id, MAX(seen) seen, COUNT(*) n FROM sessions WHERE expires>=? GROUP BY user_id", now)}

        def customer(u):
            info, doc = self.account_info(u), docs.get(u["id"])
            return {**person(u), "email": u["email"], "kyc": u["kyc"] or "none", "address": u["address"], "photo": u["photo"],
                    "client_id": info["client_id"], "since": info["since"], "password": info["password"], "twofa": info["twofa"],
                    "linked": [x["phone"] for x in info["linked"]], "devices": seen.get(u["id"], {}).get("n", 0), "seen": seen.get(u["id"], {}).get("seen"),
                    "doc": DOCS.get(doc["doc_type"]) if doc else None, "has_photos": bool(doc and doc["has"]),
                    "history": q("SELECT ref, created, kind, provider, party_name party, amount, fee, currency, status FROM tx WHERE user_id=? ORDER BY id DESC LIMIT 60", u["id"])}

        def agent(u):
            return {**person(u), "address": u["address"], "national_id": u["national_id"], "since": u["created"], "rules": self.rules_of(u),
                    "commission": self.balance(f"commission:{u['id']}"), "devices": seen.get(u["id"], {}).get("n", 0), "seen": seen.get(u["id"], {}).get("seen"),
                    "activity": q("SELECT at, action FROM audit WHERE user_id=? ORDER BY id DESC LIMIT 15", u["id"])}

        data = {
            "customers": [customer(u) for u in people if u["role"] == "customer"],
            "agents": [agent(u) for u in people if u["role"] == "agent"],
            "pin_requests": q("SELECT p.id, p.user_id, p.created at, u.name, u.phone FROM pin_requests p JOIN users u ON u.id=p.user_id WHERE p.status='open' ORDER BY p.id"),
            "staff": [{**person(u), "role": u["role"], "perms": self.perms_of(u), "title": u["title"],
                       "devices": seen.get(u["id"], {}).get("n", 0), "seen": seen.get(u["id"], {}).get("seen"),
                       "activity": q("SELECT at, action FROM audit WHERE user_id=? ORDER BY id DESC LIMIT 10", u["id"]) if u["role"] == "admin" else []}
                      for u in people if u["role"] != "customer"],
            "merchants": [{"code": c, "name": n, "active": not self.merchant_off(c), "usd": self.balance(f"merchant:{c}"),
                           "cdf": self.balance(f"merchant:{c}:CDF")} for c, n in self.MERCHANTS.items()],
            "txs": q("SELECT t.ref, t.created, u.name customer, u.phone, t.party_name party, t.party account, t.kind, t.provider, t.amount, "
                     "t.fee, t.currency, t.status FROM tx t JOIN users u ON u.id=t.user_id WHERE kind NOT IN ('topup','received') "
                     "AND NOT (kind LIKE 'cash%' AND u.role='customer') ORDER BY t.id DESC LIMIT 500"),
            "ratings": q("SELECT r.at, u.name, r.stars, r.comment FROM ratings r JOIN users u ON u.id=r.user_id ORDER BY r.at DESC LIMIT 200"),
            "support": q("SELECT s.id, s.created at, u.name, u.phone, s.topic, s.ref, s.message, s.status, s.reply FROM support s "
                         "JOIN users u ON u.id=s.user_id ORDER BY s.id DESC LIMIT 200"),
            "settlements": q("SELECT * FROM settlements ORDER BY id DESC LIMIT 100"),
            "offers": self.offers(False),
            "messages": q("SELECT m.id, m.created at, m.title, m.body, u.name AS to_name FROM messages m LEFT JOIN users u ON u.id=m.user_id ORDER BY m.id DESC LIMIT 100"),
            "audit": q("SELECT a.id, a.at, u.name, u.phone, u.role, u.title, u.status, a.action FROM audit a JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 1000"),
            "fees": self.fees(),
            "integrations": self.integrations_public(),
            "asks": q("SELECT a.id, a.kind, a.amount, a.note, a.created at, u.name, u.id user_id, u.org code FROM asks a "
                      "JOIN users u ON u.id=a.user_id WHERE a.status='pending' ORDER BY a.id"),
        }
        perms = self.perms_of(user)
        if perms is not None:
            data = {k: v if set(NEEDS[k]) & set(perms) else ({} if k in ("fees", "integrations") else []) for k, v in data.items()}
        return {**data, "perms": perms, "sections": SECTIONS}

    def require_stepup(self, admin, b):
        """Require the admin password (or admin PIN if no password is set yet) before crucial actions."""
        if admin["password"]:
            pw = str(b.get("admin_password") or "")
            if not pw:
                raise self.error("Enter your admin password to confirm this crucial action.", 403)
            if not hmac.compare_digest(admin["password"], self.hash_secret(pw, admin["password_salt"])):
                raise self.error("Wrong admin password.", 403)
        else:
            pin = str(b.get("admin_pin") or "")
            if not pin:
                raise self.error("Enter your admin PIN to confirm this crucial action.", 403)
            self.verify_pin(admin, pin)

    def admin_do(self, admin, b):
        action = b.get("action")
        if action not in ACTIONS:
            raise self.error("Unknown action.")
        self.require_admin(admin, *ACTIONS[action])
        if action in CRUCIAL_ACTIONS:
            self.require_stepup(admin, b)
        return getattr(self, "do_" + action)(admin, b) or {}

    def _text(self, b, key, low, high, label):
        value = str(b.get(key) or "").strip()
        if not low <= len(value) <= high:
            raise self.error(f"{label}: enter {low} to {high} characters.")
        return value

    def _account(self, b, roles=("customer", "agent", "merchant", "admin")):
        user = self.one("SELECT * FROM users WHERE id=?", b.get("id"))
        if not user or user["role"] not in roles:
            raise self.error("Unknown account.")
        return user

    def do_account_status(self, admin, b):
        user, status = self._account(b), b.get("status")
        if status not in ("active", "frozen", "blocked"):
            raise self.error("Unknown status.")
        if user["role"] == "admin":                       # staff accounts: owner only, and never the owner
            self.require_admin(admin)
            if user["perms"] is None:
                raise self.error("The owner account cannot be changed.")
        self.run("UPDATE users SET status=? WHERE id=?", status, user["id"])
        if status == "blocked":
            self.run("DELETE FROM sessions WHERE user_id=?", user["id"])
        if user["role"] == "customer" and status != "blocked":
            self.tell(user["id"], "Payments paused" if status == "frozen" else "Your account is active",
                      "Payments from your account are paused. Contact support." if status == "frozen" else "You can use your account again.")
        self.log(admin, f"Account {status}: {user['name']}")

    def do_unlock(self, admin, b):
        user = self._account(b)
        self.run("UPDATE users SET fails=0, locked=0 WHERE id=?", user["id"])
        self.log(admin, f"PIN lock cleared: {user['name']}")

    def do_message(self, admin, b):
        title, body = self._text(b, "title", 3, 60, "Title"), self._text(b, "body", 5, 400, "Message")
        user = self._account(b, ("customer",)) if b.get("id") else None
        if not user:
            self.require_admin(admin, "System messages")
        self.tell(user["id"] if user else None, title, body)
        self.log(admin, f"Message to {user['name'] if user else 'all customers'}: {title}")

    def _ticket(self, b):
        row = self.one("SELECT * FROM support WHERE id=?", b.get("id"))
        if not row:
            raise self.error("Unknown message.")
        return row

    def do_support_reply(self, admin, b):
        row, reply = self._ticket(b), self._text(b, "reply", 2, 400, "Reply")
        self.run("UPDATE support SET reply=?, status='answered' WHERE id=?", reply, row["id"])
        self.tell(row["user_id"], "Reply from support", reply)
        self.log(admin, f"Replied to support message {row['id']}")

    def do_support_status(self, admin, b):
        row, status = self._ticket(b), b.get("status")
        if status not in ("open", "closed"):
            raise self.error("Unknown status.")
        self.run("UPDATE support SET status=? WHERE id=?", status, row["id"])
        self.log(admin, f"Support message {row['id']} {status}")

    def do_kyc_revoke(self, admin, b):
        user, reason = self._account(b, ("customer",)), self._text(b, "reason", 5, 200, "Reason")
        if not self.run("UPDATE kyc SET status='rejected', reason=?, decided=? WHERE user_id=? AND status='verified'",
                        reason, self.clock(), user["id"]).rowcount:
            raise self.error("This customer is not verified.")
        self.log(admin, f"Identity verification removed: {user['name']}")

    def _merchant(self, code):
        if code not in self.MERCHANTS:
            raise self.error("Unknown merchant.")
        return code

    def do_merchant_status(self, admin, b):
        code = self._merchant(b.get("code"))
        if type(b.get("active")) is not bool:
            raise self.error("Unknown status.")
        self.run("DELETE FROM merchants_off WHERE code=?" if b["active"] else "INSERT OR IGNORE INTO merchants_off VALUES(?)", code)
        self.log(admin, f"Merchant {'activated' if b['active'] else 'suspended'}: {self.MERCHANTS[code]}")

    def do_settle(self, admin, b):
        code, bank_ref = self._merchant(b.get("code")), self._text(b, "bank_ref", 4, 40, "Bank reference")
        usd, cdf = self.balance(f"merchant:{code}"), self.balance(f"merchant:{code}:CDF")
        if usd <= 0 and cdf <= 0:
            raise self.error("There is nothing to settle.")
        for suffix, amount in (("", usd), (":CDF", cdf)):
            if amount > 0:
                for name, delta in ((f"merchant:{code}", -amount), (f"bank:{code}", amount)):
                    self.run("INSERT INTO ledger(tx_id,account,delta) VALUES(0,?,?)", name + suffix, delta)
        self.run("INSERT INTO settlements(at,code,usd,cdf,bank_ref,who) VALUES(?,?,?,?,?,?)",
                 self.clock(), code, max(usd, 0), max(cdf, 0), bank_ref, admin["name"])
        self.log(admin, f"Settled {self.MERCHANTS[code]} ({bank_ref})")
        for owner in self.run("SELECT id FROM users WHERE role='merchant' AND org=?", code).fetchall():
            self.close_asks(owner["id"], "settle", "approved", bank_ref)
            self.tell(owner["id"], "Settlement paid", f"Your settlement was sent to your bank. Reference {bank_ref}.")

    def do_agent_float(self, admin, b):
        user, amount = self._account(b, ("agent",)), b.get("amount")
        reference = self._text(b, "reference", 4, 40, "Reference")
        if type(amount) is not int or not 100 <= amount <= 1_000_000:
            raise self.error("Enter an amount from $1 to $10,000.")
        for name, delta in ((f"wallet:{user['id']}", amount), ("bank:float", -amount)):
            self.run("INSERT INTO ledger(tx_id,account,delta) VALUES(0,?,?)", name, delta)
        self.close_asks(user["id"], "float", "approved", reference)
        self.tell(user["id"], "Float added", f"${amount / 100:,.2f} was added to your float. Reference {reference}.")
        self.log(admin, f"Added ${amount / 100:,.2f} float to {user['name']} ({reference})")

    def do_fees(self, admin, b):
        fees = {k: b.get(k) for k in DEFAULT_FEES}
        if not all(type(v) is int and 0 <= v <= FEE_LIMIT for v in fees.values()):
            raise self.error("Percentages can be 0 to 10%, fixed fees $0 to $10.")
        if fees != self.fees():
            self.run("INSERT OR REPLACE INTO settings VALUES('fees',?)", json.dumps(fees))
            self.tell(None, "Fees have changed", "See Fees & tariffs for the new prices.")
            self.log(admin, "Changed the fee schedule")

    def do_offer_save(self, admin, b):
        code = self._merchant(b.get("merchant"))
        title, detail = self._text(b, "title", 5, 60, "Offer"), self._text(b, "detail", 5, 120, "Details")
        if b.get("id"):
            if not self.run("UPDATE offers SET merchant=?, title=?, detail=? WHERE id=?", code, title, detail, b["id"]).rowcount:
                raise self.error("Unknown offer.")
        else:
            self.run("INSERT INTO offers(merchant,title,detail,active) VALUES(?,?,?,1)", code, title, detail)
        self.log(admin, f"Saved offer: {title}")

    def do_offer_toggle(self, admin, b):
        if not self.run("UPDATE offers SET active=? WHERE id=?", 1 if b.get("active") else 0, b.get("id")).rowcount:
            raise self.error("Unknown offer.")
        self.log(admin, f"Offer {b['id']} {'published' if b.get('active') else 'paused'}")

    def do_offer_delete(self, admin, b):
        if not self.run("DELETE FROM offers WHERE id=?", b.get("id")).rowcount:
            raise self.error("Unknown offer.")
        self.log(admin, f"Deleted offer {b['id']}")

    def do_services_all(self, admin, b):
        active = b.get("active")
        if type(active) is not bool:
            raise self.error("Unknown service.")
        self.run("DELETE FROM services_off")
        if not active:
            for _, service, _ in self.SERVICES:
                self.run("INSERT INTO services_off VALUES(?)", service)
        self.tell(None, "Payments are available again" if active else "Payments are paused",
                  "You can use all services again." if active else "We have paused payments for now.")
        self.log(admin, "Resumed all services" if active else "Paused all services")

    def _sections(self, b):
        perms = b.get("perms")
        if not isinstance(perms, list) or not perms or not set(perms) <= set(SECTIONS):
            raise self.error("Choose at least one section.")
        return json.dumps(perms)

    def _member(self, b):
        """A staff account other than the owner's."""
        user = self._account(b, ("admin",))
        if user["perms"] is None:
            raise self.error("The owner account cannot be changed.")
        return user

    def do_staff_add(self, admin, b):
        name, pin = self._text(b, "name", 2, 60, "Name"), str(b.get("pin") or "")
        self.check_pin_format(pin)
        phone, perms = self.phone_of(b.get("phone")), self._sections(b)
        if self.one("SELECT 1 FROM users WHERE phone=?", phone):
            raise self.error("This number already has an account.")
        uid = self.add_user(phone, name, pin, role="admin")
        self.run("UPDATE users SET perms=?, title=? WHERE id=?", perms, str(b.get("title") or "").strip()[:40] or None, uid)
        self.log(admin, f"Added staff account: {name}")

    def do_staff_update(self, admin, b):
        user, perms = self._member(b), self._sections(b)
        self.run("UPDATE users SET perms=?, title=? WHERE id=?", perms, str(b.get("title") or "").strip()[:40] or None, user["id"])
        self.log(admin, f"Changed the access of {user['name']}")

    def do_staff_pin(self, admin, b):
        user, pin = self._member(b), str(b.get("pin") or "")
        self.check_pin_format(pin)
        salt = secrets.token_hex(16)
        self.run("UPDATE users SET salt=?, pin=?, password=NULL, password_salt=NULL, fails=0, locked=0 WHERE id=?", salt, self.hash_secret(pin, salt), user["id"])
        self.run("DELETE FROM sessions WHERE user_id=?", user["id"])
        self.log(admin, f"Set a new PIN for {user['name']}")

    def do_staff_signout(self, admin, b):
        user = self._member(b)
        self.run("DELETE FROM sessions WHERE user_id=?", user["id"])
        self.log(admin, f"Signed out {user['name']}")

    def do_integration_save(self, admin, b):
        provider = str(b.get("provider") or "").strip().lower()
        if provider not in INTEGRATIONS:
            raise self.error("Unknown integration.")
        spec = INTEGRATIONS[provider]
        raw = self._raw_integrations()
        saved = dict(raw.get(provider)) if isinstance(raw.get(provider), dict) else {}
        saved["enabled"] = bool(b.get("enabled", saved.get("enabled", False)))
        if spec["modes"]:
            mode = str(b.get("mode") or saved.get("mode") or spec["modes"][0]).strip().lower()
            if mode not in spec["modes"]:
                raise self.error("Choose a valid mode.")
            saved["mode"] = mode
        fields = b.get("fields") if isinstance(b.get("fields"), dict) else {}
        for f in spec["fields"]:
            if f in fields:
                val = str(fields.get(f) or "").strip()
                if len(val) > 300:
                    raise self.error(f"{spec['name']}: value is too long.")
                if f == "webhook_url" and val and not (val.startswith("https://") or val.startswith("http://")):
                    raise self.error("Webhook URL must start with https:// or http://.")
                if f == "base_url" and val and not (val.startswith("https://") or val.startswith("http://")):
                    raise self.error("Base URL must start with https:// or http://.")
                saved[f] = val
        secrets_in = b.get("secrets") if isinstance(b.get("secrets"), dict) else {}
        for s in spec["secrets"]:
            if s in secrets_in:
                val = str(secrets_in.get(s) or "").strip()
                if val:
                    if len(val) > 4000:
                        raise self.error(f"{spec['name']}: key is too long.")
                    saved[s] = val
        saved["updated"] = self.clock()
        raw[provider] = saved
        self.run("INSERT OR REPLACE INTO settings VALUES('integrations',?)", json.dumps(raw))
        self.log(admin, f"Updated {spec['name']} API settings")
        return {"message": f"{spec['name']} API settings saved.", "integrations": self.integrations_public()}

    def do_integration_clear(self, admin, b):
        provider = str(b.get("provider") or "").strip().lower()
        if provider not in INTEGRATIONS:
            raise self.error("Unknown integration.")
        spec = INTEGRATIONS[provider]
        raw = self._raw_integrations()
        raw.pop(provider, None)
        self.run("INSERT OR REPLACE INTO settings VALUES('integrations',?)", json.dumps(raw))
        self.log(admin, f"Cleared {spec['name']} API settings")
        return {"message": f"{spec['name']} API settings cleared.", "integrations": self.integrations_public()}
