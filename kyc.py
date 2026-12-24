"""Identity verification. The customer sends an ID photo and two selfies; a person compares them.
No automatic face matching: that needs a specialist provider."""
import re

UNVERIFIED_DAILY = 10_000        # $100 a day, in cents, until the identity is verified
DOCS = {"voter": "Voter card", "passport": "Passport", "licence": "Driving licence"}
PHOTOS = ("document", "selfie", "turned")
SPENDING = ("transfer", "bill", "airtime", "merchant", "request")


class Kyc:
    """Mixed into the app in server.py."""

    def kyc_row(self, uid):
        return self.one("SELECT * FROM kyc WHERE user_id=?", uid)

    def kyc_status(self, uid):
        row = self.kyc_row(uid)
        return {"status": row["status"] if row else "none", "reason": row["reason"] if row else None,
                "at": (row["decided"] or row["created"]) if row else None, "limit": UNVERIFIED_DAILY, "spent": self.spent_today(uid), **self.next_allowance(uid)}

    def spending(self, uid):
        """(time, US cents) of every payment out in the last 24 hours, both accounts together, oldest first."""
        rows = self.run("SELECT amount, currency, kind, created FROM tx WHERE user_id=? AND status!='failed' AND created>? "
                        "ORDER BY created", uid, self.clock() - 86400).fetchall()
        rate = self.rate()
        return [(r["created"], r["amount"] if r["currency"] == "USD" else r["amount"] * 100 // rate)
                for r in rows if r["kind"] in SPENDING]

    def spent_today(self, uid):
        return sum(cents for _, cents in self.spending(uid))

    def next_allowance(self, uid):
        """Once less than the $1 minimum is left: when paying opens again, and how much will be free then."""
        left = UNVERIFIED_DAILY - self.spent_today(uid)
        if left >= 100:
            return {"next": None, "next_amount": None}
        for created, cents in self.spending(uid):
            left += cents
            if left >= 100:
                return {"next": created + 86400, "next_amount": min(left, UNVERIFIED_DAILY)}

    def require_allowance(self, user, amount, currency):
        row = self.kyc_row(user["id"])
        usd = amount if currency == "USD" else amount * 100 // self.rate()
        if user["own_limit"] is not None and self.spent_today(user["id"]) + usd > user["own_limit"]:
            raise self.error("This is over the daily limit you set in Transaction Limits.", 403)
        if (not row or row["status"] != "verified") and self.spent_today(user["id"]) + usd > UNVERIFIED_DAILY:
            raise self.error("Verify your identity to pay more than $100 a day.", 403)

    def submit_kyc(self, user, b):
        row = self.kyc_row(user["id"])
        if row and row["status"] in ("pending", "verified"):
            raise self.error("Your identity is already being checked or verified.")
        if b.get("doc_type") not in DOCS:
            raise self.error("Choose your identity document.")
        if b.get("consent") is not True:
            raise self.error("Agree to the use of your photos to continue.")
        photos = [b.get(k) for k in PHOTOS]
        if not all(isinstance(p, str) and 100 < len(p) <= 220_000
                   and re.fullmatch(r"data:image/jpeg;base64,[A-Za-z0-9+/]+=*", p) for p in photos):
            raise self.error("Take all three photos.")
        self.run("INSERT OR REPLACE INTO kyc(user_id,status,doc_type,document,selfie,turned,reason,created) "
                 "VALUES(?,'pending',?,?,?,?,NULL,?)", user["id"], b["doc_type"], *photos, self.clock())
        self.log(user, "Submitted identity verification")
        return {"kyc": self.kyc_status(user["id"])}

    def decide_kyc(self, admin, b):
        self.require_admin(admin, "KYC verification")
        row = self.one("SELECT * FROM kyc WHERE user_id=? AND status='pending'", b.get("id"))
        if not row:
            raise self.error("This request is not waiting for review.")
        action, reason = b.get("action"), str(b.get("reason") or "").strip()
        if action == "approve":
            status, reason = "verified", None
        elif action == "reject" and 5 <= len(reason) <= 200:
            status = "rejected"
        else:
            raise self.error("To reject, tell the customer why.")
        self.run("UPDATE kyc SET status=?, reason=?, decided=? WHERE user_id=?", status, reason, self.clock(), row["user_id"])
        self.log(admin, f"Identity {status}: customer {row['user_id']}")
        return {}
