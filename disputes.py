"""Wrong transfers: the sender freezes the money, an administrator hears both sides, then refunds or releases it."""
WINDOW = 30 * 60      # after this the transfer is considered correct


class Disputes:
    """Mixed into the app in server.py. `self.error` is the API error class."""

    def disputes_for(self, uid):
        rows = self.run("SELECT d.*, s.name sender, COALESCE(r.name, t.party_name) recipient, t.status tx_status FROM disputes d JOIN users s ON s.id=d.sender_id "
                        "JOIN tx t ON t.id=d.tx_id LEFT JOIN users r ON r.id=d.recipient_id WHERE ? IN (d.sender_id, d.recipient_id) ORDER BY d.id DESC", uid).fetchall()
        out = []
        for d in rows:
            sender = d["sender_id"] == uid
            out.append({"id": d["id"], "role": "sender" if sender else "recipient", "ref": d["ref"] if sender else d["recipient_ref"],
                        "other": d["recipient"] if sender else d["sender"], "amount": d["amount"], "held": d["held"],
                        "currency": d["currency"], "status": d["status"], "reason": d["reason"], "reply": d["reply"], "note": d["note"],
                        "created": d["created"], "closed": d["closed"],
                        "mobile": d["recipient_id"] is None, "waiting": d["tx_status"] == "pending"})
        return out

    def freeze_until(self, t):
        """30 minutes counted from the moment the recipient got the money."""
        got = self.one("SELECT r.created FROM tx r JOIN users u ON u.id=r.user_id WHERE u.phone=? AND r.idem=?",
                       t["party"], "recv:" + t["ref"])
        return (got["created"] if got else t["created"]) + WINDOW

    def _wallet_balance(self, uid, currency):
        return self.balance(f"wallet:{uid}" + ("" if currency == "USD" else f":{currency}"))

    def freeze(self, user, b):
        t = self.one("SELECT * FROM tx WHERE ref=? AND user_id=?", str(b.get("ref") or ""), user["id"])
        mobile = bool(t) and t["provider"] != "lipa"
        if not t or t["kind"] != "transfer" or t["status"] not in (("succeeded", "pending") if mobile else ("succeeded",)):
            raise self.error("Only a money transfer that went through, or is still on its way, can be blocked.")
        if self.clock() > self.freeze_until(t):
            raise self.error("The 30 minutes to block this transfer have passed. It is considered correct.")
        if self.one("SELECT 1 FROM disputes WHERE tx_id=?", t["id"]):
            raise self.error("This transfer was already reported.")
        reason = str(b.get("reason") or "").strip()
        if not 10 <= len(reason) <= 300:
            raise self.error("Explain what happened in 10 to 300 characters.")
        self.verify_pin(user, b.get("pin"))
        if mobile:
            # A payment still on its way stays in "holding". Money already with the operator cannot be held here:
            # the case asks an administrator to get it back.
            held = t["amount"] if t["status"] == "pending" else 0
            self.run("INSERT INTO disputes(tx_id,ref,sender_id,currency,amount,held,reason,status,created) "
                     "VALUES(?,?,?,?,?,?,?,'open',?)", t["id"], t["ref"], user["id"], t["currency"], t["amount"], held,
                     reason, self.clock())
            self.log(user, f"Blocked transfer {t['ref']}")
            return {"held": held}
        rid = self.one("SELECT id FROM users WHERE phone=?", t["party"])["id"]
        mirror = (self.one("SELECT ref FROM tx WHERE user_id=? AND idem=?", rid, "recv:" + t["ref"]) or
                  self.one("SELECT ref FROM tx WHERE user_id=? AND kind='received' AND id>? ORDER BY id LIMIT 1", rid, t["id"]))
        held = max(0, min(t["amount"], self._wallet_balance(rid, t["currency"])))   # only what is still there
        self.post(t["id"], (f"wallet:{rid}", -held), ("frozen", held))
        self.run("INSERT INTO disputes(tx_id,ref,recipient_ref,sender_id,recipient_id,currency,amount,held,reason,status,created) "
                 "VALUES(?,?,?,?,?,?,?,?,?,'open',?)", t["id"], t["ref"], mirror["ref"], user["id"], rid, t["currency"],
                 t["amount"], held, reason, self.clock())
        self.log(user, f"Froze wrong transfer {t['ref']}")
        return {"held": held}

    def _open(self, b, column=None, uid=None):
        d = self.one("SELECT * FROM disputes WHERE id=? AND status='open'", b.get("id"))
        if not d or (column and d[column] != uid):
            raise self.error("This case is not open.")
        return d

    def _close(self, d, status, note=None):
        self.run("UPDATE disputes SET status=?, note=?, closed=? WHERE id=?", status, note, self.clock(), d["id"])

    def cancel_freeze(self, user, b):
        d = self._open(b, "sender_id", user["id"])
        if d["recipient_id"] is None:
            self._close(d, "cancelled")           # a payment still on its way now goes through
            return {}
        self.post(d["tx_id"], ("frozen", -d["held"]), (f"wallet:{d['recipient_id']}", d["held"]))
        self._close(d, "cancelled")
        return {}

    def reply_dispute(self, user, b):
        d = self._open(b, "recipient_id", user["id"])
        reply = str(b.get("reply") or "").strip()
        if not 5 <= len(reply) <= 300:
            raise self.error("Write your answer in 5 to 300 characters.")
        self.run("UPDATE disputes SET reply=? WHERE id=?", reply, d["id"])
        return {}

    def _decide_mobile(self, d, action, b):
        t = self.one("SELECT * FROM tx WHERE id=?", d["tx_id"])
        if action == "release":
            return                                 # a waiting payment is completed by settle()
        wallet = f"wallet:{d['sender_id']}"
        if t["status"] == "pending":               # never left: give back the amount and the fee
            self.run("UPDATE tx SET status='failed' WHERE id=?", t["id"])
            total = t["amount"] + t["fee"]
            self.post(t["id"], ("holding", -total), (wallet, total))
            return
        if b.get("operator_returned") is not True:
            raise self.error("Confirm that the operator has returned the money first.")
        self.post(t["id"], (f"external:{t['provider']}", -d["amount"]), (wallet, d["amount"]))
        self.new_tx(d["sender_id"], "refund", t["provider"], t["party"], t["party_name"], d["amount"], 0, "succeeded",
                    currency=d["currency"])
        self.run("UPDATE disputes SET held=? WHERE id=?", d["amount"], d["id"])

    def decide_dispute(self, admin, b):
        self.require_admin(admin)          # refunds: the owner only
        d = self._open(b)
        action, note = b.get("action"), str(b.get("note") or "").strip()
        if action not in ("refund", "release"):
            raise self.error("Choose refund or release.")
        if b.get("sender_heard") is not True or b.get("recipient_heard") is not True:
            raise self.error("Consult both the sender and the recipient first.")
        if not 5 <= len(note) <= 300:
            raise self.error("Write a short note explaining the decision.")
        if d["recipient_id"] is None:
            self._decide_mobile(d, action, b)
            self._close(d, "refunded" if action == "refund" else "released", note)
            self.log(admin, f"Dispute {d['ref']}: {action}")
            return {}
        wallet = f"wallet:{d['recipient_id']}"
        if action == "release":
            self.post(d["tx_id"], ("frozen", -d["held"]), (wallet, d["held"]))
            self._close(d, "released", note)
        else:
            extra = max(0, min(d["amount"] - d["held"], self._wallet_balance(d["recipient_id"], d["currency"])))
            total = d["held"] + extra
            if not total:
                raise self.error("The recipient has no money left to refund.")
            self.post(d["tx_id"], (wallet, -extra), ("frozen", extra))
            self.post(d["tx_id"], ("frozen", -total), (f"wallet:{d['sender_id']}", total))
            sender = self.one("SELECT * FROM users WHERE id=?", d["sender_id"])
            recipient = self.one("SELECT * FROM users WHERE id=?", d["recipient_id"])
            for uid, kind, other in ((sender["id"], "refund", recipient), (recipient["id"], "reversal", sender)):
                self.new_tx(uid, kind, "lipa", other["phone"], other["name"], total, 0, "succeeded", currency=d["currency"])
            self.run("UPDATE disputes SET held=? WHERE id=?", total, d["id"])
            self._close(d, "refunded", note)
        self.log(admin, f"Dispute {d['ref']}: {action}")
        return {}


class Ratings:
    def ratings(self, uid):
        mine = self.one("SELECT stars, comment FROM ratings WHERE user_id=?", uid)
        row = self.one("SELECT COUNT(*) n, AVG(stars) a FROM ratings")
        return {"mine": dict(mine) if mine else None, "count": row["n"], "average": round(row["a"], 1) if row["n"] else None}

    def rate_app(self, user, b):
        stars, comment = b.get("stars"), str(b.get("comment") or "").strip()
        if type(stars) is not int or not 1 <= stars <= 5:
            raise self.error("Choose from 1 to 5 stars.")
        if len(comment) > 300:
            raise self.error("Keep your comment under 300 characters.")
        self.run("INSERT OR REPLACE INTO ratings VALUES(?,?,?,?)", user["id"], stars, comment, self.clock())
        return self.ratings(user["id"])
