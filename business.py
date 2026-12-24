"""Merchant, agent and administrator sign-in actions, and the administrator's answers to them. Mixed into the app in server.py."""
import hmac
import secrets

ROLE_ACTIONS = {"admin": ("change_pin", "set_password", "remove_password", "signout_others"),
                "merchant": ("settle_request", "refund", "cancel_request", "support"),
                "agent": ("float_request", "withdraw_commission", "support")}


class Business:
    def business_tables(self):
        # float requests from agents and settlement requests from merchants, waiting for an administrator
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS asks(id INTEGER PRIMARY KEY, user_id INTEGER, kind TEXT, amount INTEGER, note TEXT,
          status TEXT, reply TEXT, created REAL, closed REAL);
        """)

    def portal_do(self, user, b, token):
        action = b.get("action")
        if action not in ROLE_ACTIONS.get(user["role"], ()):
            raise self.error("You cannot do that.", 403)
        if action != "support":                         # a suspended account may still ask for help
            if user["status"] != "active":
                raise self.error("This account is suspended. Contact support.", 403)
            if user["role"] == "merchant" and self.merchant_off(user["org"]):
                raise self.error("This merchant is suspended. Contact support.", 403)
        if user["role"] == "admin":                     # the administrator's own sign-in security
            return {"message": getattr(self, "admin_" + action)(user, b, self.sha(token or ""))}
        return {"message": getattr(self, "biz_" + action)(user, b)}

    def admin_security(self, user):
        n = self.one("SELECT COUNT(*) FROM sessions WHERE user_id=? AND expires>=?", user["id"], self.clock())[0]
        return {"password": bool(user["password"]), "sessions": n, "phone": user["phone"], "owner": user["perms"] is None}

    def check_password(self, user, password):
        """An administrator who set a password must give it too. Wrong guesses lock the account like wrong PINs."""
        if not user["password"] or hmac.compare_digest(user["password"], self.hash_secret(str(password or ""), user["password_salt"])):
            return
        if password:
            fails = user["fails"] + 1
            self.run("UPDATE users SET fails=?, locked=? WHERE id=?", 0 if fails >= 3 else fails,
                     self.clock() + 300 if fails >= 3 else 0, user["id"])
        raise self.error("Wrong password." if password else "Enter your administrator password.", 403)

    def confirm_admin(self, user, b):
        self.verify_pin(user, b.get("old"))
        self.check_password(user, b.get("password"))

    def admin_change_pin(self, user, b, session):
        self.confirm_admin(user, b)
        pin = str(b.get("pin") or "")
        self.check_pin_format(pin)
        if pin != b.get("confirm"):
            raise self.error("The two PINs do not match.")
        salt = secrets.token_hex(16)
        self.run("UPDATE users SET salt=?, pin=? WHERE id=?", salt, self.hash_secret(pin, salt), user["id"])
        self.admin_signout_others(user, b, session)
        self.log(user, "Changed their PIN")
        return "PIN changed. Other devices were signed out."

    def admin_set_password(self, user, b, session):
        new = str(b.get("new") or "")
        if not 8 <= len(new) <= 64 or new != b.get("confirm"):
            raise self.error("Use at least 8 characters, typed the same twice.")
        self.confirm_admin(user, b)
        salt = secrets.token_hex(16)
        self.run("UPDATE users SET password=?, password_salt=? WHERE id=?", self.hash_secret(new, salt), salt, user["id"])
        self.admin_signout_others(user, b, session)
        self.log(user, "Set their password")
        return "Password saved. You will need it with your PIN at the next sign-in."

    def admin_remove_password(self, user, b, session):
        self.confirm_admin(user, b)
        self.run("UPDATE users SET password=NULL, password_salt=NULL WHERE id=?", user["id"])
        self.log(user, "Removed their password")
        return "Password removed. Sign-in uses your PIN only."

    def admin_signout_others(self, user, b, session):
        self.run("DELETE FROM sessions WHERE user_id=? AND token!=?", user["id"], session)
        return "Signed out everywhere else."

    def waiting_ask(self, uid, kind):
        return self.one("SELECT 1 FROM asks WHERE user_id=? AND kind=? AND status='pending'", uid, kind)

    def add_ask(self, user, kind, amount, note):
        if self.waiting_ask(user["id"], kind):
            raise self.error("You already have a request waiting for an answer.")
        self.run("INSERT INTO asks(user_id,kind,amount,note,status,created) VALUES(?,?,?,?,'pending',?)",
                 user["id"], kind, amount, note, self.clock())

    def biz_settle_request(self, user, b):
        code = user["org"]
        usd, cdf = self.balance(f"merchant:{code}"), self.balance(f"merchant:{code}:CDF")
        if usd <= 0 and cdf <= 0:
            raise self.error("There is nothing to settle yet.")
        self.add_ask(user, "settle", max(usd, 0), str(b.get("note") or "").strip()[:80])
        self.log(user, "Asked for a settlement")
        return "Settlement requested. You will be notified when it is paid."

    def biz_refund(self, user, b):
        code = user["org"]
        t = self.one("SELECT * FROM tx WHERE ref=? AND ((kind='merchant' AND party=?) OR (kind='request' AND party IN "
                     "(SELECT code FROM requests WHERE user_id=?)))", str(b.get("ref") or ""), code, user["id"])
        if not t or t["status"] != "succeeded":
            raise self.error("This payment cannot be refunded.")
        self.verify_pin(user, b.get("pin"))
        account = f"merchant:{code}" + (":CDF" if t["currency"] == "CDF" else "")
        if self.balance(account) < t["amount"]:
            raise self.error("This money was already settled to your bank. Refund the customer from there.")
        self.run("UPDATE tx SET status='refunded' WHERE id=?", t["id"])
        self.post(t["id"], (f"merchant:{code}", -t["amount"]), (f"wallet:{t['user_id']}", t["amount"]))
        self.new_tx(t["user_id"], "refund", "lipa", user["phone"], user["name"], t["amount"], 0, "succeeded",
                    currency=t["currency"])
        money = f"{t['amount']:,} CDF" if t["currency"] == "CDF" else f"${t['amount'] / 100:,.2f}"
        self.tell(t["user_id"], "Payment refunded", f"{user['name']} returned {money} to you.")
        self.log(user, f"Refunded {t['ref']}")
        return f"{money} refunded to the customer."

    def biz_cancel_request(self, user, b):
        if not self.run("UPDATE requests SET tx_ref='cancelled' WHERE code=? AND user_id=? AND tx_ref IS NULL",
                        str(b.get("code") or ""), user["id"]).rowcount:
            raise self.error("This code was already paid or cancelled.")
        return "Cancelled. That code can no longer be paid."

    def biz_float_request(self, user, b):
        amount = b.get("amount")
        if not self.rules_of(user)["float"]:
            raise self.error("Your outlet is not allowed to ask for float.", 403)
        if type(amount) is not int or not 100 <= amount <= 1_000_000:
            raise self.error("Enter an amount from $1 to $10,000.")
        self.add_ask(user, "float", amount, str(b.get("note") or "").strip()[:80])
        self.log(user, f"Asked for ${amount / 100:,.2f} float")
        return "Request sent to the administrator."

    def biz_withdraw_commission(self, user, b):
        amount = self.balance(f"commission:{user['id']}")
        if amount <= 0:
            raise self.error("You have no commission to move yet.")
        for name, delta in ((f"commission:{user['id']}", -amount), (f"wallet:{user['id']}", amount)):
            self.run("INSERT INTO ledger(tx_id,account,delta) VALUES(0,?,?)", name, delta)
        self.log(user, f"Moved ${amount / 100:,.2f} commission to float")
        return f"${amount / 100:,.2f} added to your float."

    def biz_support(self, user, b):
        message = str(b.get("message") or "").strip()
        if not 10 <= len(message) <= 500:
            raise self.error("Describe what happened in 10 to 500 characters.")
        if self.one("SELECT COUNT(*) FROM support WHERE user_id=? AND created>?", user["id"], self.clock() - 3600)[0] >= 5:
            raise self.error("Too many messages. Try again later.", 429)
        self.run("INSERT INTO support(user_id,topic,ref,message,created) VALUES(?,?,?,?,?)",
                 user["id"], user["role"], "", message, self.clock())
        return "Message sent. The reply will appear here."

    # ---- the administrator's side
    def close_asks(self, uid, kind, status, reply):
        self.run("UPDATE asks SET status=?, reply=?, closed=? WHERE user_id=? AND kind=? AND status='pending'",
                 status, reply, self.clock(), uid, kind)

    def do_ask_decide(self, admin, b):
        ask = self.one("SELECT * FROM asks WHERE id=? AND status='pending'", b.get("id"))
        if not ask:
            raise self.error("This request was already answered.")
        self.require_admin(admin, "Agents" if ask["kind"] == "float" else "Settlements")
        user = self.one("SELECT * FROM users WHERE id=?", ask["user_id"])
        if b.get("approve") is True:
            if ask["kind"] != "float":
                raise self.error("Record the bank transfer to approve a settlement.")
            self.do_agent_float(admin, {"id": user["id"], "amount": ask["amount"], "reference": b.get("note")})
        else:
            reason = self._text(b, "note", 5, 120, "Reason")
            self.close_asks(user["id"], ask["kind"], "rejected", reason)
            self.tell(user["id"], "Request not approved", reason)
            self.log(admin, f"Declined a request from {user['name']}")
