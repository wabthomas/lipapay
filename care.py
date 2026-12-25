"""Customer care and agent management for the administrator. Mixed into the app in server.py."""
import json
import os
import re
import secrets
import smtplib
from email.message import EmailMessage

AGENT_RULES = {"cash_in": True, "cash_out": True, "float": True, "max": 100_000}   # max = largest single cash operation, cents
CORRECTABLE = ("transfer", "merchant", "request", "bill", "airtime")
EMAIL = r"[^@\s]+@[^@\s]+\.[^@\s]+"


def gmail_sender():
    """Sends through Gmail when LIPA_MAIL_USER and LIPA_MAIL_APP_PASSWORD are set; otherwise None."""
    user = (os.environ.get("LIPA_MAIL_USER") or "").strip()
    password = (os.environ.get("LIPA_MAIL_APP_PASSWORD") or "").replace(" ", "").strip()
    sender = (os.environ.get("LIPA_MAIL_FROM") or user).strip()
    if not user or not password:
        return None

    def send(to, subject, body):
        message = EmailMessage()
        message["From"], message["To"], message["Subject"] = sender, to, subject
        message.set_content(body)
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=10) as server:
            server.login(user, password)
            server.send_message(message)
    return send


class Care:
    mailer = None

    def care_tables(self):
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS pin_requests(id INTEGER PRIMARY KEY, user_id INTEGER, status TEXT, created REAL, closed REAL);
        """)
        have = [c["name"] for c in self.db.execute("PRAGMA table_info(users)")]
        for column in ("address", "national_id", "agent_rules", "title"):
            if column not in have:
                self.db.execute(f"ALTER TABLE users ADD COLUMN {column} TEXT")

    @staticmethod
    def rules_of(user):
        return {**AGENT_RULES, **json.loads(user["agent_rules"] or "{}")}

    def _clean_rules(self, rules):
        rules = rules if isinstance(rules, dict) else {}
        limit = rules.get("max", AGENT_RULES["max"])
        if type(limit) is not int or not 100 <= limit <= AGENT_RULES["max"]:
            raise self.error("The limit per operation must be from $1 to $1,000.")
        return {**{k: rules.get(k, True) is True for k in ("cash_in", "cash_out", "float")}, "max": limit}

    # ---- the customer asks for help with a forgotten PIN
    def reset_help(self, b):
        phone = self.phone_of(b.get("phone"))
        user = self.one("SELECT * FROM users WHERE phone=? AND role='customer'", phone)
        if user and not self.one("SELECT 1 FROM pin_requests WHERE user_id=? AND status='open'", user["id"]):
            self.run("INSERT INTO pin_requests(user_id,status,created) VALUES(?,'open',?)", user["id"], self.clock())
            self.log(user, "Asked for help resetting their PIN")
        # the same answer for every number, so nobody can test which numbers have accounts
        return {"message": "If this number has an account, support has your request. They will send a code to your email address after checking who you are."}

    def _close_pin_requests(self, uid, status):
        self.run("UPDATE pin_requests SET status=?, closed=? WHERE user_id=? AND status='open'", status, self.clock(), uid)

    def _customer(self, b):
        return self._account(b, ("customer",))

    def _identity_checked(self, b):
        if b.get("confirmed") is not True:
            raise self.error("Check the person's identity first, then tick the box.")

    def _mail(self, to, subject, body, sent_note):
        """Sent by the server when Gmail is set up; otherwise handed to the administrator as a ready draft."""
        if self.mailer:
            return {"_mail": (to, subject, body), "message": sent_note}
        return {"compose": {"to": to, "subject": subject, "body": body},
                "message": "Email draft ready. Open it in Gmail and press Send."}

    def do_send_reset(self, admin, b):
        user = self._customer(b)
        self._identity_checked(b)
        if not user["email"]:
            raise self.error("This customer has no email address. Add it first.")
        code = f"{secrets.randbelow(10**6):06d}"
        self.run("INSERT OR REPLACE INTO otps VALUES(?,'reset',?,?,0,?,'{}',NULL)",
                 user["phone"], self.sha(user["phone"] + code), self.clock() + 1800, self.clock())
        self._close_pin_requests(user["id"], "answered")
        self.tell(user["id"], "PIN reset code sent", "Support sent a PIN reset code to your email address. If you did not ask for it, contact support.")
        self.log(admin, f"Sent a PIN reset code to {user['name']}")
        body = (f"Hello {user['name']},\n\nYour LIPAPay PIN reset code is {code}. It works for 30 minutes.\n\n"
                "Open LIPAPay, choose Sign in, then Forgot PIN, then \"I have a code\". Enter your number and this code.\n\n"
                "If you did not ask for this, do not use the code and contact support.")
        return self._mail(user["email"], "Your LIPAPay PIN reset code", body, f"Reset code emailed to {user['email']}.")

    def do_close_request(self, admin, b):
        user = self._customer(b)
        self._close_pin_requests(user["id"], "dismissed")
        self.log(admin, f"Dismissed a PIN help request from {user['name']}")
        return {"message": "Request dismissed."}

    def do_remove_password(self, admin, b):
        user = self._customer(b)
        self._identity_checked(b)
        self.run("UPDATE users SET password=NULL, password_salt=NULL, twofa=0 WHERE id=?", user["id"])
        self.run("DELETE FROM sessions WHERE user_id=?", user["id"])
        self.tell(user["id"], "Password removed", "Support removed your account password and two-factor sign-in. Set them again after signing in.")
        self.log(admin, f"Removed the password of {user['name']}")
        return {"message": "Password removed."}

    def do_signout_customer(self, admin, b):
        user = self._customer(b)
        self.run("DELETE FROM sessions WHERE user_id=?", user["id"])
        self.log(admin, f"Signed out all devices of {user['name']}")
        return {"message": "Signed out on every device."}

    def do_customer_update(self, admin, b):
        user = self._customer(b)
        email, address = str(b.get("email") or "").strip(), str(b.get("address") or "").strip()
        if email and (len(email) > 100 or not re.fullmatch(EMAIL, email)):
            raise self.error("That email address does not look right.")
        if len(address) > 160:
            raise self.error("Keep the address under 160 characters.")
        self.run("UPDATE users SET email=?, address=? WHERE id=?", email or None, address or None, user["id"])
        self.tell(user["id"], "Your details were updated", "Support changed your email or address. If you did not ask for this, contact support.")
        self.log(admin, f"Updated the contact details of {user['name']}")
        return {"message": "Details saved."}

    def do_customer_photos(self, admin, b):
        user = self._customer(b)
        row = self.kyc_row(user["id"])
        if not row or not row["document"]:
            raise self.error("This customer has not sent identity photos.")
        self.log(admin, f"Viewed identity photos of {user['name']}")
        return {"photos": [row["document"], row["selfie"], row["turned"]], "message": "Identity photos opened. This is recorded."}

    def do_send_statement(self, admin, b):
        user = self._customer(b)
        if not user["email"]:
            raise self.error("This customer has no email address. Add it first.")
        ref = str(b.get("ref") or "")
        try:
            since, until = float(b.get("from") or 0), float(b.get("to") or 1e12)
        except (TypeError, ValueError):
            raise self.error("Those dates are not valid.")
        rows = self.run("SELECT * FROM tx WHERE user_id=? AND created>=? AND created<=?" + (" AND ref=?" if ref else "") + " ORDER BY id DESC LIMIT 200",
                        *((user["id"], since, until, ref) if ref else (user["id"], since, until))).fetchall()
        if not rows:
            raise self.error("There are no transactions to send.")
        lines = "\n".join(f"{self.stamp(t['created'])}  {t['ref']}  {t['kind'].replace('_', ' ')}  {t['party_name']}  "
                          f"{self.show(t['amount'], t['currency'])}" + (f" + fee {self.show(t['fee'], t['currency'])}" if t["fee"] else "")
                          + f"  {t['status']}" for t in rows)
        subject = f"LIPAPay transcript {ref}".strip()
        body = f"Hello {user['name']},\n\nYour LIPAPay transaction {'record' if ref else 'statement'} (demo, no real money):\n\n{lines}\n"
        self.log(admin, f"Sent a transcript to {user['name']}" + (f" ({ref})" if ref else ""))
        return self._mail(user["email"], subject, body, f"Transcript emailed to {user['email']}.")

    # ---- correcting a payment that went wrong
    def do_correct_tx(self, admin, b):
        self.require_admin(admin)          # moving money back: the owner only
        t = self.one("SELECT * FROM tx WHERE ref=?", str(b.get("ref") or ""))
        if not t or t["kind"] not in CORRECTABLE or t["status"] != "succeeded":
            raise self.error("Only a payment that went through can be returned.")
        case = self.one("SELECT status FROM disputes WHERE tx_id=?", t["id"])
        if case and case["status"] == "open":
            raise self.error("This transfer is blocked. Decide it in its case instead.")
        if case and case["status"] == "refunded":
            raise self.error("This transfer was already refunded.")
        reason = self._text(b, "reason", 5, 200, "Reason")
        sender = self.one("SELECT * FROM users WHERE id=?", t["user_id"])
        wallet = lambda uid: f"wallet:{uid}" + ("" if t["currency"] == "USD" else f":{t['currency']}")
        other = None
        if t["kind"] == "transfer" and t["provider"] == "lipa":
            other = self.one("SELECT * FROM users WHERE phone=?", t["party"])
            source = other and wallet(other["id"])
        elif t["kind"] == "merchant":
            source = f"merchant:{t['party']}" + ("" if t["currency"] == "USD" else f":{t['currency']}")
        elif t["kind"] == "request":
            owner = self.one("SELECT u.* FROM requests r JOIN users u ON u.id=r.user_id WHERE r.code=?", t["party"])
            if owner and owner["role"] == "merchant":
                source = f"merchant:{owner['org']}" + ("" if t["currency"] == "USD" else f":{t['currency']}")
            else:
                other, source = owner, owner and wallet(owner["id"])
        else:                              # money that left for an operator or biller
            if b.get("operator_returned") is not True:
                raise self.error("Confirm that the operator or biller has returned the money first.")
            source = f"external:{t['provider']}"
        if not source:
            raise self.error("The receiving account no longer exists.")
        if not source.startswith("external:") and self.balance(source) < t["amount"]:
            raise self.error("The receiver no longer holds enough money to return this payment.")
        self.run("UPDATE tx SET status='refunded' WHERE id=?", t["id"])
        lines = [(source, -t["amount"]), (wallet(sender["id"]), t["amount"] + t["fee"])]
        if t["fee"]:
            lines.append(("revenue:fees", -t["fee"]))
        self.post(t["id"], *lines)
        back, money = t["amount"] + t["fee"], self.show(t["amount"] + t["fee"], t["currency"])
        self.new_tx(sender["id"], "refund", "lipa", t["party"], t["party_name"], back, 0, "succeeded", currency=t["currency"])
        self.tell(sender["id"], "Payment returned", f"{money} from {t['ref']} is back in your account. {reason}")
        if other:
            self.new_tx(other["id"], "reversal", "lipa", sender["phone"], sender["name"], t["amount"], 0, "succeeded", currency=t["currency"])
            self.tell(other["id"], "Payment reversed", f"{self.show(t['amount'], t['currency'])} from {sender['name']} was returned to them. {reason}")
        self.log(admin, f"Returned payment {t['ref']} to {sender['name']}: {reason}")
        return {"message": f"{money} returned to {sender['name']}."}

    # ---- agents
    def do_agent_create(self, admin, b):
        name, pin = self._text(b, "name", 2, 60, "Outlet name"), str(b.get("pin") or "")
        address, national_id = self._text(b, "address", 5, 160, "Address"), self._text(b, "national_id", 4, 40, "National ID number")
        self.check_pin_format(pin)
        phone, rules = self.phone_of(b.get("phone")), self._clean_rules(b.get("rules"))
        if self.one("SELECT 1 FROM users WHERE phone=?", phone):
            raise self.error("This number already has an account.")
        uid = self.add_user(phone, name, pin, role="agent")
        self.run("UPDATE users SET status='pending', address=?, national_id=?, agent_rules=? WHERE id=?", address, national_id, json.dumps(rules), uid)
        self.log(admin, f"Created agent {name}, waiting for validation")
        return {"message": f"{name} created. Validate the agent before they can handle cash."}

    def do_agent_approve(self, admin, b):
        agent = self._account(b, ("agent",))
        self._identity_checked(b)
        if agent["status"] != "pending":
            raise self.error("This agent is not waiting for validation.")
        self.run("UPDATE users SET status='active' WHERE id=?", agent["id"])
        self.tell(agent["id"], "Your outlet is approved", "You can now serve customers.")
        self.log(admin, f"Validated agent {agent['name']}")
        return {"message": f"{agent['name']} is validated and can now work."}

    def do_agent_rules(self, admin, b):
        agent = self._account(b, ("agent",))
        rules = self._clean_rules(b.get("rules"))
        self.run("UPDATE users SET agent_rules=? WHERE id=?", json.dumps(rules), agent["id"])
        self.tell(agent["id"], "Your permissions changed", "An administrator updated what your outlet can do.")
        self.log(admin, f"Changed permissions of agent {agent['name']}")
        return {"message": f"Permissions saved for {agent['name']}."}
