"""The customer's own settings: payment methods, devices, limits and security. Mixed into the app in server.py."""
import hmac
import secrets

LIMIT_CHOICES = (None, 5_000, 10_000, 50_000, 100_000)      # own daily limit, in US cents
ACTIONS = ("link_add", "link_remove", "devices", "device_name", "device_remove", "limit", "change_pin", "password", "twofa", "delete")


class Account:
    def account_tables(self):
        self.db.executescript("CREATE TABLE IF NOT EXISTS linked(id INTEGER PRIMARY KEY, user_id INTEGER, phone TEXT, UNIQUE(user_id, phone));")
        for table, column, kind in (("users", "created", "REAL"), ("users", "password", "TEXT"), ("users", "password_salt", "TEXT"),
                                    ("users", "twofa", "INTEGER DEFAULT 0"), ("users", "own_limit", "INTEGER"),
                                    ("sessions", "device", "TEXT"), ("sessions", "seen", "REAL")):
            if column not in [c["name"] for c in self.db.execute(f"PRAGMA table_info({table})")]:
                self.db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {kind}")
        self.db.execute("UPDATE users SET created=? WHERE created IS NULL", (self.clock(),))

    def account_info(self, user):
        uid = user["id"]
        return {"client_id": f"LP{1_000_000 + uid * 7919 % 9_000_000}", "since": user["created"], "twofa": bool(user["twofa"]),
                "password": bool(user["password"]), "own_limit": user["own_limit"],
                "linked": [dict(r) for r in self.run("SELECT id, phone FROM linked WHERE user_id=? ORDER BY id", uid).fetchall()]}

    def account_do(self, user, b, token):
        if user["role"] != "customer":
            raise self.error("Customers only.", 403)
        action = b.get("action")
        if action not in ACTIONS:
            raise self.error("Unknown action.")
        out = getattr(self, "my_" + action)(user, b, self.sha(token or "")) or {}
        return {**out, "me": self.me(self.one("SELECT * FROM users WHERE id=?", user["id"]))}

    def _secrets(self, user, b):
        """PIN, plus the password when one has been set."""
        self.verify_pin(user, b.get("pin"))
        if user["password"] and not hmac.compare_digest(user["password"], self.hash_secret(str(b.get("password") or ""), user["password_salt"])):
            raise self.error("Wrong password.", 403)

    def my_link_add(self, user, b, session):
        phone = self.phone_of(b.get("phone"))
        if self.one("SELECT COUNT(*) FROM linked WHERE user_id=?", user["id"])[0] >= 4:
            raise self.error("You can link up to 4 numbers.")
        if not self.run("INSERT OR IGNORE INTO linked(user_id,phone) VALUES(?,?)", user["id"], phone).rowcount:
            raise self.error("That number is already linked.")
        self.log(user, "Linked a mobile money number")

    def my_link_remove(self, user, b, session):
        self.run("DELETE FROM linked WHERE id=? AND user_id=?", b.get("id"), user["id"])

    def my_devices(self, user, b, session):
        rows = self.run("SELECT token, device, seen FROM sessions WHERE user_id=? AND expires>=? ORDER BY seen DESC", user["id"], self.clock()).fetchall()
        return {"devices": [{"id": r["token"][:16], "name": r["device"] or "Unknown device", "seen": r["seen"], "current": r["token"] == session} for r in rows]}

    def my_device_name(self, user, b, session):
        self.run("UPDATE sessions SET device=?, seen=? WHERE token=?", str(b.get("name") or "")[:60], self.clock(), session)

    def my_device_remove(self, user, b, session):
        """One other device, or every other one when no id is given."""
        self.run("DELETE FROM sessions WHERE user_id=? AND token!=? AND (? IS NULL OR substr(token,1,16)=?)",
                 user["id"], session, b.get("id"), b.get("id"))
        return self.my_devices(user, b, session)

    def my_limit(self, user, b, session):
        cents = b.get("cents")
        if cents not in LIMIT_CHOICES:
            raise self.error("Choose one of the limits.")
        self.verify_pin(user, b.get("pin"))
        self.run("UPDATE users SET own_limit=? WHERE id=?", cents, user["id"])
        self.log(user, "Changed their daily limit")

    def my_change_pin(self, user, b, session):
        self.verify_pin(user, b.get("old"))
        pin = str(b.get("pin") or "")
        self.check_pin_format(pin)
        if pin != b.get("confirm"):
            raise self.error("The two PINs do not match.")
        salt = secrets.token_hex(16)
        self.run("UPDATE users SET salt=?, pin=? WHERE id=?", salt, self.hash_secret(pin, salt), user["id"])
        self.run("DELETE FROM sessions WHERE user_id=? AND token!=?", user["id"], session)
        self.tell(user["id"], "PIN changed", "Your security PIN was changed. If this was not you, contact support immediately.")

    def my_password(self, user, b, session):
        new = str(b.get("new") or "")
        if not 8 <= len(new) <= 64 or new != b.get("confirm"):
            raise self.error("Use at least 8 characters, typed the same twice.")
        self._secrets(user, b)
        salt = secrets.token_hex(16)
        self.run("UPDATE users SET password=?, password_salt=? WHERE id=?", self.hash_secret(new, salt), salt, user["id"])
        self.tell(user["id"], "Password changed", "Your account password was changed. If this was not you, contact support immediately.")

    def my_twofa(self, user, b, session):
        on = b.get("on") is True
        if on:
            self.verify_pin(user, b.get("pin"))
        else:
            self._secrets(user, b)
        self.run("UPDATE users SET twofa=? WHERE id=?", int(on), user["id"])
        self.tell(user["id"], "Two-factor sign-in " + ("on" if on else "off"), "Your sign-in security was changed.")

    def my_delete(self, user, b, session):
        self._secrets(user, b)
        if self.balance(f"wallet:{user['id']}") or self.balance(f"wallet:{user['id']}:CDF"):
            raise self.error("Empty both accounts before deleting your account.")
        if self.one("SELECT 1 FROM tx WHERE user_id=? AND status='pending'", user["id"]) or \
                self.one("SELECT 1 FROM disputes WHERE status='open' AND (sender_id=? OR recipient_id=?)", user["id"], user["id"]):
            raise self.error("Wait until your pending payments and cases are finished.")
        # payment records are kept, as financial rules require; personal extras and the number are released
        self.log(user, "Deleted their account")
        self.run("UPDATE users SET status='blocked', phone=?, email=NULL, photo=NULL, password=NULL, twofa=0 WHERE id=?", f"deleted:{user['id']}", user["id"])
        for table in ("sessions", "linked", "kyc"):
            self.run(f"DELETE FROM {table} WHERE user_id=?", user["id"])
