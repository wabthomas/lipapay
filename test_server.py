import os
import secrets
import unittest
import server
from server import fee_for

POSTGRES = os.environ.get("LIPA_TEST_PG")      # run the same tests against PostgreSQL: LIPA_TEST_PG=postgresql://...


def App(*args, **kw):
    if POSTGRES:                                # a fresh private schema for every app
        args, kw["schema"] = (POSTGRES,), "t" + secrets.token_hex(6)
    return server.App(*args, **kw)

FRANK, KABILA = "+243999228985", "+243810000001"


class T(unittest.TestCase):
    def setUp(self):
        self.now = 1000.0
        self.app = App(clock=lambda: self.now)
        self.token = self.call("login", {"phone": "999228985", "pin": "1234"})["token"]
        self.app.run("INSERT INTO kyc(user_id,status,doc_type,created) SELECT id,'verified','voter',0 FROM users WHERE phone=?", FRANK)

    def call(self, path, body=None, token=None, status=200):
        code, out = self.app.handle("GET" if body is None else "POST", "/api/" + path, body or {}, token)
        self.assertEqual(code, status, out)
        return out

    def me(self):
        return self.call("me", token=self.token)

    def body(self, party=KABILA, provider="lipa", amount=12500, key="key-000001", pin="1234"):
        total = amount + fee_for("transfer", provider, amount)
        return {"kind": "transfer", "provider": provider, "party": party, "amount": amount,
                "total": total, "pin": pin, "idempotency_key": key}

    def pay(self, status=200, **kw):
        return self.call("pay", self.body(**kw), self.token, status)

    def assert_ledger_balanced(self):
        self.assertEqual(self.app.one("SELECT SUM(delta) FROM ledger")[0], 0)

    def test_fees(self):
        self.assertEqual(fee_for("transfer", "airtel", 12500), 188)  # 1.5% of $125
        self.assertEqual(fee_for("transfer", "airtel", 1000), 50)    # minimum
        self.assertEqual(fee_for("transfer", "lipa", 12500), 0)
        self.assertEqual(fee_for("bill", "snel", 999), 25)

    def test_admin_switches_services(self):
        admin = self.call("demo", {"role": "admin"})["token"]
        self.call("admin/service", {"id": "lipa", "active": False}, self.token, 403)   # customers cannot
        self.call("admin/service", {"id": "nope", "active": False}, admin, 400)
        for service in ("lipa", "airtel"):
            self.call("admin/service", {"id": service, "active": False}, admin)
        self.assertEqual(self.me()["off"], ["airtel", "lipa"])
        self.pay(status=503)
        self.call("deposit", {"provider": "airtel", "amount": 500, "idempotency_key": "dep-000001"}, self.token, 503)
        self.call("admin/service", {"id": "lipa", "active": True}, admin)
        self.pay(key="key-000002")
        self.assert_ledger_balanced()

    def test_exchange_rate_automatic_or_set_by_admin(self):
        admin = self.call("demo", {"role": "admin"})["token"]
        self.app.fetch_rate = lambda: 2300
        self.app.refresh_rate()
        self.assertEqual((self.me()["cdf_rate"], self.me()["rate_mode"]), (2300, "auto"))
        self.call("admin/rate", {"mode": "manual", "rate": 2800}, self.token, 403)
        self.call("admin/rate", {"mode": "manual", "rate": 5}, admin, 400)
        self.call("admin/rate", {"mode": "manual", "rate": 2800}, admin)
        self.now += 90_000                                        # a manual rate is never overwritten
        self.app.refresh_rate()
        self.token = self.call("demo", {"role": "customer"})["token"]
        self.assertEqual(self.me()["cdf_rate"], 2800)
        admin = self.call("demo", {"role": "admin"})["token"]

        def offline():
            raise OSError("no network")
        self.app.fetch_rate = offline
        self.assertFalse(self.call("admin/rate", {"mode": "auto"}, admin)["fetched"])
        self.assertEqual(self.me()["cdf_rate"], 2800)             # keeps the last rate

    def test_recipient_name_is_shown_for_registered_numbers(self):
        self.assertEqual(self.call("lookup", {"phone": "0810000001"}, self.token)["name"], "A. Kabila")
        self.assertIsNone(self.call("lookup", {"phone": "0820000009"}, self.token)["name"])
        self.call("lookup", {"phone": "0810000001"}, None, 401)
        quote = self.call("quote", {"kind": "transfer", "provider": "airtel", "party": KABILA, "amount": 1000}, self.token)
        self.assertEqual(quote["party_name"], "A. Kabila · Airtel Money")
        for _ in range(18):
            self.call("lookup", {"phone": "0810000001"}, self.token)
        self.call("lookup", {"phone": "0810000001"}, self.token, 429)

    def test_deposit_from_another_number(self):
        body = {"provider": "orange", "phone": "0841234567", "amount": 500, "idempotency_key": "dep-000007"}
        self.assertEqual(self.call("deposit", body, self.token)["party"], "+243841234567")
        self.call("deposit", dict(body, phone="0890000000"), self.token, 409)     # same key, different number
        self.call("deposit", dict(body, phone="123", idempotency_key="dep-000008"), self.token, 400)
        self.now += 60
        self.assertEqual(self.me()["balance"], 245_500)

    def test_usd_and_cdf_accounts_are_separate(self):
        before = self.me()
        self.assertEqual((before["balance"], before["balance_cdf"]), (245_000, 500_000))
        body = {"kind": "transfer", "provider": "lipa", "party": KABILA, "amount": 25_000, "currency": "CDF",
                "total": 25_000, "pin": "1234", "idempotency_key": "cdf-000001"}
        paid = self.call("pay", body, self.token)
        self.assertEqual(paid["currency"], "CDF")
        after = self.me()
        self.assertEqual((after["balance"], after["balance_cdf"]), (245_000, 475_000))
        self.assertEqual(self.app.balance("wallet:2:CDF"), 45_000)
        self.assertEqual(fee_for("transfer", "airtel", 25_000, "CDF"), 1_250)   # minimum, in francs
        # dollars cannot cover a franc payment, or the other way round
        big = dict(body, amount=600_000, total=600_000, idempotency_key="cdf-000002")
        self.call("pay", big, self.token, 400)
        self.call("deposit", {"provider": "airtel", "amount": 5_000, "currency": "CDF", "idempotency_key": "dep-000009"}, self.token)
        self.now += 60
        self.assertEqual((self.me()["balance"], self.me()["balance_cdf"]), (245_000, 480_000))
        for currency in ("", ":CDF"):
            total = self.app.one("SELECT SUM(delta) FROM ledger l JOIN tx t ON t.id=l.tx_id WHERE t.currency=?",
                                 "CDF" if currency else "USD")[0]
            self.assertEqual(total, 0)

    def test_retry_never_charges_twice(self):
        first = self.pay()
        self.assertEqual(self.pay()["ref"], first["ref"])
        self.assertEqual(self.me()["balance"], 245000 - 12500)
        self.assertEqual(self.app.balance("wallet:2"), 1000 + 12500)
        self.pay(amount=200, status=409)                              # same key, different payment
        self.assert_ledger_balanced()

    def test_declined_pending_and_insufficient(self):
        self.assertEqual(self.pay(party="+243810000000", provider="airtel")["status"], "failed")
        self.assertEqual(self.me()["balance"], 245000)
        self.assertEqual(self.pay(party="+243810000999", provider="orange", amount=1000, key="key-000002")["status"], "pending")
        self.assertEqual(self.me()["balance"], 245000 - 1050)
        self.now += 10
        self.assertEqual(self.me()["transactions"][0]["status"], "succeeded")
        self.assertEqual(self.app.balance("holding"), 0)
        for i in range(2):
            self.pay(amount=100000, key=f"key-big-{i}")
        self.pay(amount=100000, key="key-big-3", status=400)
        self.assert_ledger_balanced()

    def test_tampered_price_and_bad_amounts(self):
        self.call("pay", {**self.body(provider="mpesa"), "total": 12500}, self.token, 409)
        for amount in (-500, 0, 10.5, "100", True, 100001):
            self.call("quote", {**self.body(), "amount": amount}, self.token, 400)

    def test_pin_lockout_persists(self):
        self.pay(pin="0001", status=403)
        self.pay(pin="0002", status=403)
        self.pay(pin="0003", status=423)
        self.pay(status=423)
        self.now += 301
        self.pay()

    def test_signup_and_reset(self):
        phone = "+243820000007"
        otp = self.call("signup", {"name": "Test User", "phone": phone, "terms": True})
        self.call("signup", {"name": "Test User", "phone": phone, "terms": True}, status=429)
        wrong = "000000" if otp["demo_code"] != "000000" else "111111"
        self.call("otp/verify", {"phone": phone, "code": wrong}, status=400)
        ticket = self.call("otp/verify", {"phone": phone, "code": otp["demo_code"]})["ticket"]
        self.call("pin", {"ticket": ticket, "pin": "4826", "confirm": "4827"}, status=400)
        token = self.call("pin", {"ticket": ticket, "pin": "4826", "confirm": "4826"})["token"]
        self.assertEqual(self.call("me", token=token)["balance"], 10000)
        self.call("pin", {"ticket": ticket, "pin": "1111", "confirm": "1111"}, status=400)
        self.now += 31
        otp = self.call("reset", {"phone": phone})
        ticket = self.call("otp/verify", {"phone": phone, "code": otp["demo_code"]})["ticket"]
        self.call("pin", {"ticket": ticket, "pin": "7391", "confirm": "7391"})
        self.call("me", token=token, status=401)                      # old sessions revoked
        self.call("login", {"phone": phone, "pin": "7391"})

    def test_otp_expiry_and_session_timeout(self):
        otp = self.call("reset", {"phone": FRANK})
        self.now += 121
        self.call("otp/verify", {"phone": FRANK, "code": otp["demo_code"]}, status=400)
        self.now += 900
        self.call("me", token=self.token, status=401)

    def test_roles_cash_and_requests(self):
        staff = {r: self.call("login", {"phone": f"99000000{i}", "pin": "4826"})["token"]
                 for i, r in enumerate(("admin", "merchant", "agent"), 1)}
        self.call("portal", token=self.token, status=403)
        self.call("me", token=staff["admin"], status=403)
        cash = {"direction": "in", "phone": FRANK, "amount": 5000, "pin": "4826", "idempotency_key": "cash-0001"}
        self.call("agent/cash", cash, self.token, 403)
        ref = self.call("agent/cash", cash, staff["agent"])["ref"]
        self.assertEqual(self.call("agent/cash", cash, staff["agent"])["ref"], ref)
        self.assertEqual(self.me()["balance"], 250000)
        self.call("agent/cash", {**cash, "direction": "out", "idempotency_key": "cash-0002"}, staff["agent"], 403)
        self.call("agent/cash", {**cash, "direction": "out", "pin": "1234", "idempotency_key": "cash-0003"}, staff["agent"])
        r = self.call("request", {"type": "invoice", "amount": 700}, staff["merchant"])
        q = self.call("quote", {"kind": "request", "party": r["code"]}, self.token)
        body = {"kind": "request", "party": r["code"], "total": q["total"], "pin": "1234", "idempotency_key": "req-00001"}
        self.call("pay", body, self.token)
        self.call("pay", {**body, "idempotency_key": "req-00002"}, self.token, 400)   # cannot be paid twice
        self.assertEqual(self.app.balance("merchant:CITY01"), 700)
        for token in staff.values():
            self.assertTrue(self.call("portal", token=token)["pages"])
        self.assert_ledger_balanced()

    def test_demo_entry_only_in_demo_mode(self):
        token = self.call("demo", {"role": "customer"})["token"]
        self.assertEqual(self.call("me", token=token)["name"], "Frank")
        self.app.demo = False
        self.call("demo", {"role": "admin"}, status=404)

    def test_deposit_credits_once_after_approval(self):
        body = {"provider": "afrimoney", "amount": 2000, "idempotency_key": "dep-00001"}
        ref = self.call("deposit", body, self.token)["ref"]
        self.assertEqual(self.call("deposit", body, self.token)["ref"], ref)
        self.assertEqual(self.me()["balance"], 245000)
        self.now += 6
        self.assertEqual(self.me()["balance"], 247000)
        self.assert_ledger_balanced()

    def test_profile_update(self):
        photo = "data:image/jpeg;base64,aGVsbG8="
        self.app.run("DELETE FROM kyc")
        out = self.call("profile", {"name": "Frank M.", "email": "f@example.com", "photo": photo, "phone": "+243800000000"}, self.token)
        self.assertEqual((out["name"], out["photo"], out["phone"]), ("Frank M.", photo, FRANK))
        self.assertEqual(self.call("profile", {"name": "Frank"}, self.token)["photo"], photo)
        self.assertIsNone(self.call("profile", {"photo": ""}, self.token)["photo"])
        for bad in ({"name": "x"}, {"email": "nope"}, {"photo": "data:text/html;base64,aGk="}):
            self.call("profile", bad, self.token, 400)

    def test_team_management(self):
        admin = self.call("demo", {"role": "admin"})["token"]
        do = lambda action, status=200, token=None, **kw: self.call("admin/do", {"action": action, "admin_pin": "4826", **kw}, token or admin, status)
        do("staff_add", name="Sara Support", phone="970000009", pin="1357", title="Support lead", perms=["Customers"])
        token = self.call("login", {"phone": "970000009", "pin": "1357"})["token"]
        sara = [s for s in self.call("portal", token=admin)["data"]["staff"] if s["name"] == "Sara Support"][0]
        self.assertEqual((sara["title"], sara["devices"]), ("Support lead", 1))
        do("staff_update", 403, token, id=sara["id"], perms=["Agents"])           # staff cannot manage the team
        do("staff_update", id=sara["id"], perms=["Agents"], title="Field officer")
        self.assertIn("Agents", self.call("portal", token=token)["pages"])
        do("staff_pin", id=sara["id"], pin="2468")
        self.call("portal", token=token, status=401)
        self.call("login", {"phone": "970000009", "pin": "2468"})
        owner = [s for s in self.call("portal", token=admin)["data"]["staff"] if s["role"] == "admin" and s["perms"] is None][0]
        do("staff_update", 400, id=owner["id"], perms=["Agents"])

    def test_customer_care_and_correction(self):
        admin = self.call("demo", {"role": "admin"})["token"]
        do = lambda action, status=200, **kw: self.call("admin/do", {"action": action, "admin_pin": "4826", **kw}, admin, status)
        frank = self.app.one("SELECT id FROM users WHERE phone=?", FRANK)["id"]
        self.call("reset/help", {"phone": "999228985"})
        self.assertEqual(len(self.call("portal", token=admin)["data"]["pin_requests"]), 1)
        do("send_reset", 400, id=frank, confirmed=True)                       # no email yet
        do("customer_update", id=frank, email="frank@example.com", address="12 Avenue Kasa-Vubu, Kinshasa")
        do("send_reset", 400, id=frank)                                       # identity not checked
        draft = do("send_reset", id=frank, confirmed=True)["compose"]
        code = draft["body"].split("code is ")[1][:6]
        ticket = self.call("otp/verify", {"phone": "999228985", "code": code})["ticket"]
        self.call("pin", {"ticket": ticket, "pin": "5937", "confirm": "5937"})
        self.token = self.call("login", {"phone": "999228985", "pin": "5937"})["token"]
        self.pay(key="history-0001", pin="5937", amount=500)
        sent = []
        self.app.mailer = lambda *a: sent.append(a)
        self.now += 120
        self.assertNotIn("demo_code", self.call("reset", {"phone": "999228985"}))     # emailed, never shown
        self.assertNotIn("compose", do("send_statement", id=frank))
        self.assertEqual([m[0] for m in sent], ["frank@example.com"] * 2)
        self.app.mailer = None
        before = self.me()["balance"]
        tx = self.pay(key="correct-0001", pin="5937")
        do("correct_tx", 400, ref=tx["ref"], reason="")
        do("correct_tx", ref=tx["ref"], reason="Sent to the wrong person")
        do("correct_tx", 400, ref=tx["ref"], reason="Twice is not allowed")
        self.assertEqual(self.me()["balance"], before)
        self.assert_ledger_balanced()

    def test_agent_create_validate_and_permissions(self):
        admin = self.call("demo", {"role": "admin"})["token"]
        do = lambda action, status=200, **kw: self.call("admin/do", {"action": action, "admin_pin": "4826", **kw}, admin, status)
        do("agent_create", name="Limete Outlet", phone="970000009", pin="3579", address="5 Boulevard Lumumba", national_id="CD-99812",
           rules={"cash_out": False, "max": 5000})
        token = self.call("login", {"phone": "970000009", "pin": "3579"})["token"]
        cash = {"direction": "in", "amount": 1000, "phone": "999228985", "pin": "3579", "idempotency_key": "cash-000001"}
        self.call("agent/cash", cash, token, 403)                             # not validated yet
        agent = [a for a in self.call("portal", token=admin)["data"]["agents"] if a["status"] == "pending"][0]
        do("agent_float", id=agent["id"], amount=20000, reference="CASH-1")
        do("agent_approve", id=agent["id"], confirmed=True)
        self.call("agent/cash", cash, token)
        self.call("agent/cash", {**cash, "amount": 6000, "idempotency_key": "cash-000002"}, token, 403)
        self.call("agent/cash", {**cash, "direction": "out", "pin": "1234", "idempotency_key": "cash-000003"}, token, 403)
        self.assertNotIn("Cash out", self.call("portal", token=token)["pages"])
        do("agent_rules", id=agent["id"], rules={"cash_in": False})
        self.call("agent/cash", {**cash, "idempotency_key": "cash-000004"}, token, 403)
        self.assert_ledger_balanced()


class DailyLimitTest(unittest.TestCase):
    def test_says_when_paying_opens_again(self):
        now = [1_000_000.0]
        app = App(":memory:", clock=lambda: now[0])
        token = app.handle("POST", "/api/login", {"phone": "999228985", "pin": "1234"}, None)[1]["token"]
        body = {"kind": "transfer", "provider": "lipa", "party": "810000001", "amount": 10_000, "total": 10_000}
        self.assertIsNone(app.handle("GET", "/api/me", {}, token)[1]["kyc"]["next"])
        self.assertEqual(app.handle("POST", "/api/pay", {**body, "pin": "1234", "idempotency_key": "limit-test-1"}, token)[0], 200)
        kyc = app.handle("GET", "/api/me", {}, token)[1]["kyc"]
        self.assertEqual((kyc["next"], kyc["next_amount"]), (1_000_000 + 86400, 10_000))


class DirectTransferTest(unittest.TestCase):
    def test_money_arrives_without_the_recipient_doing_anything(self):
        app = App(":memory:")
        token = app.handle("POST", "/api/login", {"phone": "999228985", "pin": "1234"}, None)[1]["token"]
        body = {"kind": "transfer", "provider": "lipa", "party": "810000001", "amount": 1000, "total": 1000}
        sent = app.handle("POST", "/api/pay", {**body, "pin": "1234", "idempotency_key": "direct-test-1"}, token)[1]
        self.assertEqual(sent["status"], "succeeded")
        self.assertEqual(app.balance("wallet:2"), 2000)


class WrongTransferTest(unittest.TestCase):
    def setUp(self):
        self.app = App(":memory:")
        self.sender = self.token("999228985", "1234")
        self.admin = self.app.demo_session({"role": "admin"})["token"]
        body = {"kind": "transfer", "provider": "lipa", "party": "810000001", "amount": 1000}
        body["total"] = self.call("/api/quote", body)[1]["total"]
        self.ref = self.call("/api/pay", {**body, "pin": "1234", "idempotency_key": "wrong-transfer-1"})[1]["ref"]
        self.other = self.app.one("SELECT id FROM users WHERE phone='+243810000001'")["id"]

    def token(self, phone, pin):
        return self.app.handle("POST", "/api/login", {"phone": phone, "pin": pin}, None)[1]["token"]

    def call(self, path, body, token=None, method="POST"):
        return self.app.handle(method, path, body, token or self.sender)

    def freeze(self):
        return self.call("/api/dispute", {"ref": self.ref, "reason": "I typed the wrong number", "pin": "1234"})

    def decide(self, action, **changes):
        body = {"id": 1, "action": action, "note": "Spoke to both", "sender_heard": True, "recipient_heard": True, **changes}
        return self.call("/api/admin/dispute", body, self.admin)

    def balances(self):
        return self.app.balance(f"wallet:{self.app.one('SELECT sender_id FROM disputes')[0]}"), self.app.balance(f"wallet:{self.other}")

    def test_after_30_minutes_the_transfer_is_final(self):
        start = self.app.clock()
        self.app.clock = lambda: start + 30 * 60 + 5
        self.sender = self.token("999228985", "1234")
        self.assertEqual(self.freeze()[0], 400)

    def test_mobile_money_block_asks_the_admin(self):
        body = {"kind": "transfer", "provider": "airtel", "party": "970000001", "amount": 1000}
        body["total"] = self.call("/api/quote", body)[1]["total"]
        sent = self.call("/api/pay", {**body, "pin": "1234", "idempotency_key": "mobile-block-1"})[1]
        before = self.app.handle("GET", "/api/me", {}, self.sender)[1]["balance"]
        self.assertEqual(self.call("/api/dispute", {"ref": sent["ref"], "reason": "I typed the wrong number", "pin": "1234"})[1], {"held": 0})
        self.assertEqual(self.decide("refund")[0], 400)                                  # operator has not returned it
        self.assertEqual(self.decide("refund", operator_returned=True)[0], 200)
        self.assertEqual(self.app.handle("GET", "/api/me", {}, self.sender)[1]["balance"], before + 1000)

    def test_freeze_then_refund_after_both_sides(self):
        before = self.app.balance(f"wallet:{self.other}")
        self.assertEqual(self.freeze()[0], 200)
        sender, recipient = self.balances()
        self.assertEqual(recipient, before - 1000)
        self.assertEqual(self.freeze()[0], 400)                                        # once only
        self.assertEqual(self.decide("refund", recipient_heard=False)[0], 400)
        self.assertEqual(self.call("/api/admin/dispute", {"id": 1, "action": "refund"})[0], 403)   # not the sender
        self.assertEqual(self.decide("refund")[0], 200)
        self.assertEqual(self.balances(), (sender + 1000, recipient))
        self.assertEqual(self.decide("refund")[0], 400)

    def test_release_gives_the_money_back_to_the_recipient(self):
        before = self.app.balance(f"wallet:{self.other}")
        self.freeze()
        self.assertEqual(self.decide("release")[0], 200)
        self.assertEqual(self.app.balance(f"wallet:{self.other}"), before)
        self.assertEqual(self.app.balance("frozen"), 0)

    def test_wrong_pin_freezes_nothing(self):
        status, _ = self.call("/api/dispute", {"ref": self.ref, "reason": "I typed the wrong number", "pin": "0000"})
        self.assertNotEqual(status, 200)
        self.assertEqual(self.app.balance("frozen"), 0)



class KycTest(unittest.TestCase):
    PHOTO = "data:image/jpeg;base64," + "A" * 200

    def setUp(self):
        self.app = App(":memory:")
        self.user = self.app.demo_session({"role": "customer"})["token"]
        self.admin = self.app.demo_session({"role": "admin"})["token"]

    def call(self, path, body, token=None):
        return self.app.handle("POST", "/api/" + path, body, token or self.user)

    def quote(self, amount):
        return self.call("quote", {"kind": "transfer", "provider": "lipa", "party": "810000001", "amount": amount})[0]

    def submit(self, **changes):
        return self.call("kyc", {"doc_type": "voter", "consent": True, "document": self.PHOTO, "selfie": self.PHOTO,
                                 "turned": self.PHOTO, **changes})[0]

    def test_limit_until_an_administrator_approves(self):
        self.assertEqual((self.quote(10_000), self.quote(10_001)), (200, 403))
        self.assertEqual(self.submit(consent=False), 400)
        self.assertEqual(self.submit(selfie="data:text/html;base64,AAAA"), 400)
        self.assertEqual(self.submit(), 200)
        self.assertEqual(self.quote(10_001), 403)                                   # still waiting
        uid = self.app.one("SELECT user_id FROM kyc")[0]
        self.assertEqual(self.call("admin/kyc", {"id": uid, "action": "approve"})[0], 403)
        self.assertEqual(self.call("admin/kyc", {"id": uid, "action": "approve"}, self.admin)[0], 200)
        self.assertEqual(self.quote(10_001), 200)

    def test_rejected_customers_can_try_again(self):
        self.submit()
        uid = self.app.one("SELECT user_id FROM kyc")[0]
        self.assertEqual(self.call("admin/kyc", {"id": uid, "action": "reject"}, self.admin)[0], 400)
        self.call("admin/kyc", {"id": uid, "action": "reject", "reason": "Photo is blurred"}, self.admin)
        self.assertEqual(self.submit(), 200)



class MessageTest(unittest.TestCase):
    def setUp(self):
        self.app = App(":memory:")
        self.user = self.app.demo_session({"role": "customer"})["token"]
        self.admin = self.app.demo_session({"role": "admin"})["token"]

    def me(self):
        return self.app.handle("GET", "/api/me", {}, self.user)[1]

    def test_balance_after_each_payment(self):
        body = {"kind": "transfer", "provider": "lipa", "party": "810000001", "amount": 1000, "total": 1000}
        self.app.handle("POST", "/api/pay", {**body, "pin": "1234", "idempotency_key": "message-test-1"}, self.user)
        me = self.me()
        self.assertEqual(me["transactions"][0]["balance_after"], me["balance"])

    def test_announcements_and_service_notices(self):
        note = {"title": "Holiday hours", "body": "Agents close early tomorrow."}
        self.assertEqual(self.app.handle("POST", "/api/admin/announce", note, self.user)[0], 403)
        self.assertEqual(self.app.handle("POST", "/api/admin/announce", note, self.admin)[0], 200)
        for active in (False, False, True):
            self.app.handle("POST", "/api/admin/service", {"id": "airtel", "active": active}, self.admin)
        titles = [m["title"] for m in self.me()["messages"]]
        self.assertEqual(titles[:3], ["Airtel Money is available again", "Airtel Money is unavailable", "Holiday hours"])




class AdminActionTest(unittest.TestCase):
    def setUp(self):
        self.app = App(fetch_rate=lambda: 2500)
        token = lambda role: self.app.demo_session({"role": role})["token"]
        self.admin, self.user = token("admin"), token("customer")

    def do(self, action, token=None, expect=200, **b):
        code, out = self.app.handle("POST", "/api/admin/do", {"action": action, "admin_pin": "4826", **b}, token or self.admin)
        self.assertEqual(code, expect, out)
        return out

    def data(self, token=None):
        return self.app.handle("GET", "/api/portal", {}, token or self.admin)[1]

    def quote(self, **b):
        return self.app.handle("POST", "/api/quote", {"kind": "merchant", "party": "CITY01", "amount": 1000, **b}, self.user)

    def test_customers_cannot_use_admin_actions(self):
        self.do("services_all", self.user, 403, active=False)

    def test_freeze_and_block(self):
        self.do("account_status", id=1, status="frozen")
        self.assertEqual(self.quote()[0], 403)
        self.do("account_status", id=1, status="blocked")
        self.assertEqual(self.app.handle("GET", "/api/me", {}, self.user)[0], 401)
        self.assertEqual(self.app.handle("POST", "/api/login", {"phone": "999228985", "pin": "1234"}, None)[0], 403)

    def test_owner_cannot_be_blocked(self):
        owner = next(s for s in self.data()["data"]["staff"] if s["perms"] is None and s["role"] == "admin")
        for state in ("frozen", "blocked"):
            code, _ = self.app.handle("POST", "/api/admin/do", {"action": "account_status", "admin_pin": "4826", "id": owner["id"], "status": state}, self.admin)
            self.assertEqual(code, 400)

    def test_merchant_and_settlement(self):
        body = {"kind": "merchant", "party": "CITY01", "amount": 1000, "pin": "1234", "idempotency_key": "admin-test-1"}
        body["total"] = self.quote()[1]["total"]
        self.assertEqual(self.app.handle("POST", "/api/pay", body, self.user)[0], 200)
        self.do("settle", code="CITY01", bank_ref="BK-0001")
        self.assertEqual(self.app.balance("merchant:CITY01"), 0)
        self.do("settle", expect=400, code="CITY01", bank_ref="BK-0002")
        self.do("merchant_status", code="CITY01", active=False)
        self.assertEqual(self.quote()[0], 503)

    def test_fees_change_what_is_charged(self):
        self.do("fees", mobile_bp=200, mobile_min=50, bill_flat=25, airtime_bp=100)
        q = self.quote(kind="transfer", provider="airtel", party="810000001", amount=10000)[1]
        self.assertEqual(q["fee"], 200)
        self.do("fees", expect=400, mobile_bp=5000, mobile_min=50, bill_flat=25, airtime_bp=100)

    def test_float_and_support(self):
        agent = self.data()["data"]["agents"][0]
        self.do("agent_float", id=agent["id"], amount=5000, reference="CASH-01")
        self.assertEqual(self.data()["data"]["agents"][0]["usd"], agent["usd"] + 5000)
        self.app.handle("POST", "/api/support", {"topic": "other", "message": "Please help me today"}, self.user)
        self.do("support_reply", id=1, reply="We are looking into it.")
        self.assertEqual(self.data()["data"]["support"][0]["status"], "answered")

    def test_staff_permissions(self):
        self.do("staff_add", name="Sara Support", phone="970000009", pin="1357", perms=["Support messages"])
        token = self.app.handle("POST", "/api/login", {"phone": "970000009", "pin": "1357"}, None)[1]["token"]
        view = self.data(token)
        self.assertEqual(list(view["pages"]), ["Overview", "Notifications", "Support messages", "System settings"])
        self.assertEqual(view["data"]["customers"], [])
        self.do("services_all", token, 403, active=False)
        self.do("staff_add", token, 403, name="X Y", phone="970000008", pin="1357", perms=["Customers"])
        self.assertEqual(self.app.handle("POST", "/api/admin/dispute", {"id": 1}, token)[0], 403)



class AccountSettingsTest(unittest.TestCase):
    def setUp(self):
        self.app = App(fetch_rate=lambda: 2500)
        self.token = self.app.demo_session({"role": "customer"})["token"]

    def do(self, action, expect=200, **b):
        code, out = self.app.handle("POST", "/api/account", {"action": action, **b}, self.token)
        self.assertEqual(code, expect, out)
        return out

    def login(self, **b):
        return self.app.handle("POST", "/api/login", {"phone": "999228985", "pin": "1234", **b}, None)

    def test_links_devices_and_limit(self):
        self.assertEqual(len(self.do("link_add", phone="810000001")["me"]["account"]["linked"]), 1)
        self.do("link_add", 400, phone="810000001")
        self.login()
        self.assertEqual(len(self.do("devices")["devices"]), 2)
        self.assertEqual(len(self.do("device_remove", id=None)["devices"]), 1)
        self.do("limit", cents=5000, pin="1234")
        code, _ = self.app.handle("POST", "/api/quote", {"kind": "merchant", "party": "CITY01", "amount": 6000}, self.token)
        self.assertEqual(code, 403)

    def test_change_pin(self):
        self.do("change_pin", 403, old="0000", pin="2468", confirm="2468")
        self.do("change_pin", old="1234", pin="2468", confirm="2468")
        self.assertEqual(self.login()[0], 403)
        self.assertEqual(self.login(pin="2468")[0], 200)

    def test_two_factor_needs_the_code(self):
        self.do("twofa", on=True, pin="1234")
        first = self.login()[1]
        self.assertNotIn("token", first)
        self.assertEqual(self.login(code="000000" if first["demo_code"] != "000000" else "111111")[0], 400)
        self.assertIn("token", self.login(code=first["demo_code"])[1])

    def test_password_protects_turning_two_factor_off(self):
        self.do("password", new="long-secret", confirm="long-secret", pin="1234")
        self.do("twofa", 403, on=False, pin="1234")
        self.do("twofa", on=False, pin="1234", password="long-secret")

    def test_cannot_delete_with_money(self):
        self.do("delete", 400, pin="1234")


class Loop(unittest.TestCase):
    """Customer, merchant, agent and administrator acting on each other."""
    def setUp(self):
        self.app = App(":memory:")
        self.who = {r: self.app.handle("POST", "/api/demo", {"role": r}, None)[1]["token"]
                    for r in ("customer", "merchant", "agent", "admin")}

    def call(self, who, path, body=None, status=200):
        code, out = self.app.handle("GET" if body is None else "POST", "/api/" + path, body or {}, self.who[who])
        self.assertEqual(code, status, out)
        return out

    def pay(self, key="loop-00001", **body):
        body["total"] = self.call("customer", "quote", body)["total"]
        return self.call("customer", "pay", {**body, "pin": "1234", "idempotency_key": key})

    def page(self, who, name, i=0):
        return self.call(who, "portal")["pages"][name][i]

    def ask(self):
        return self.call("admin", "portal")["data"]["asks"][0]["id"]

    def test_merchant_refund_and_settlement(self):
        tx = self.pay(kind="merchant", provider="lipa", party="CITY01", amount=1000)
        self.assertEqual(self.page("merchant", "Payments")["rows"][0][0], tx["ref"])
        before = self.call("customer", "me")["balance"]
        refund = {"action": "refund", "ref": tx["ref"]}
        self.call("merchant", "portal/do", {**refund, "pin": "0000"}, 403)
        self.call("agent", "portal/do", {**refund, "pin": "4826"}, 403)
        self.call("merchant", "portal/do", {**refund, "pin": "4826"})
        self.call("merchant", "portal/do", {**refund, "pin": "4826"}, 400)        # only once
        self.assertEqual(self.call("customer", "me")["balance"], before + 1000)
        self.assertEqual(self.app.balance("merchant:CITY01"), 0)
        self.pay("loop-00002", kind="merchant", provider="lipa", party="CITY01", amount=500)
        self.call("merchant", "portal/do", {"action": "settle_request"})
        self.call("merchant", "portal/do", {"action": "settle_request"}, 400)     # one at a time
        self.call("admin", "admin/do", {"action": "ask_decide", "admin_pin": "4826", "id": self.ask(), "approve": True, "note": "x-ref"}, 400)
        self.call("admin", "admin/do", {"action": "settle", "admin_pin": "4826", "code": "CITY01", "bank_ref": "BANK-1"})
        self.assertEqual(self.page("merchant", "Settlements", 2)["rows"][0][3:], ["approved", "BANK-1"])
        self.assertIn("Settlement paid", [r[1] for r in self.page("merchant", "Notifications")["rows"]])

    def test_payment_request_and_cancel(self):
        first = self.call("merchant", "request", {"type": "invoice", "amount": 700})["code"]
        self.pay(kind="request", party=first)
        self.assertEqual(self.page("merchant", "Invoices", 1)["rows"][0][4], "Paid")
        second = self.call("merchant", "request", {"type": "link", "amount": 300})["code"]
        self.call("merchant", "portal/do", {"action": "cancel_request", "code": second})
        self.call("customer", "quote", {"kind": "request", "party": second}, 400)

    def test_agent_float_commission_and_support(self):
        self.call("agent", "agent/cash", {"direction": "in", "phone": "999228985", "amount": 5000, "pin": "4826", "idempotency_key": "cash-loop-1"})
        self.call("agent", "portal/do", {"action": "float_request", "amount": 20000})
        float_ = lambda: self.call("admin", "portal")["data"]["agents"][0]["usd"]
        before = float_()
        self.call("admin", "admin/do", {"action": "ask_decide", "admin_pin": "4826", "id": self.ask(), "approve": True, "note": "CASH-9"})
        self.assertEqual(float_(), before + 20000)
        self.call("agent", "portal/do", {"action": "withdraw_commission"})
        self.assertEqual(float_(), before + 20050)
        self.call("agent", "portal/do", {"action": "float_request", "amount": 100})
        self.call("admin", "admin/do", {"action": "ask_decide", "admin_pin": "4826", "id": self.ask(), "approve": False, "note": "Deposit not received"})
        self.assertEqual(self.page("agent", "Float & liquidity", 2)["rows"][0][3], "rejected")
        self.call("agent", "portal/do", {"action": "support", "message": "My printer is not working"})
        ticket = self.call("admin", "portal")["data"]["support"][0]
        self.call("admin", "admin/do", {"action": "support_reply", "id": ticket["id"], "reply": "We will call you"})
        self.assertEqual(self.page("agent", "Support", 1)["rows"][0][3], "We will call you")
        self.assertEqual(self.app.one("SELECT SUM(delta) FROM ledger")[0], 0)


    def test_admin_pin_and_password(self):
        login = lambda status=200, **kw: self.app.handle("POST", "/api/login", {"phone": "990000001", "pin": "4826", **kw}, None)
        self.call("admin", "portal/do", {"action": "set_password", "old": "0000", "new": "long-secret", "confirm": "long-secret"}, 403)
        self.call("admin", "portal/do", {"action": "set_password", "old": "4826", "new": "long-secret", "confirm": "long-secret"})
        self.assertEqual(login()[0], 403)
        self.assertEqual(login(password="wrong-guess")[0], 403)
        self.assertEqual(login(password="long-secret")[0], 200)
        self.call("merchant", "portal/do", {"action": "set_password"}, 403)
        self.call("admin", "portal/do", {"action": "change_pin", "old": "4826", "password": "long-secret", "pin": "7193", "confirm": "7193"})
        self.assertEqual(login(password="long-secret")[0], 403)
        self.assertEqual(login(pin="7193", password="long-secret")[0], 200)


class IntegrationsTest(unittest.TestCase):
    def setUp(self):
        self.app = App(":memory:")
        self.owner = self.app.demo_session({"role": "admin"})["token"]

    def post(self, body, token=None, **auth):
        if token is None and "admin_pin" not in body and "admin_password" not in body and "admin_pin" not in auth and "admin_password" not in auth:
            auth = {"admin_pin": "4826"}
        return self.app.handle("POST", "/api/admin/do", {**body, **auth}, token or self.owner)

    def data(self, token=None):
        status, out = self.app.handle("GET", "/api/portal", {}, token or self.owner)
        self.assertEqual(status, 200)
        return out

    def test_save_mask_preserve_and_clear(self):
        # save WhatsApp with secret token
        status, out = self.post({
            "action": "integration_save",
            "provider": "whatsapp",
            "enabled": True,
            "fields": {"phone_number_id": "1234567890", "business_account_id": "987654321", "webhook_url": "https://example.com/wa"},
            "secrets": {"access_token": "EAA-super-secret-token-9942", "verify_token": "verify1234"},
        })
        self.assertEqual(status, 200)
        wa = self.data()["data"]["integrations"]["whatsapp"]
        self.assertTrue(wa["enabled"])
        self.assertTrue(wa["configured"])
        self.assertEqual(wa["fields"]["phone_number_id"], "1234567890")
        self.assertEqual(wa["secrets"]["access_token"], {"configured": True, "preview": "••••9942"})
        self.assertNotIn("super-secret-token", str(wa))
        self.assertNotIn("super-secret-token", str(self.data()["data"]["audit"]))

        # updating non-secret fields with blank secret preserves saved token
        status, _ = self.post({
            "action": "integration_save",
            "provider": "whatsapp",
            "enabled": False,
            "fields": {"phone_number_id": "111222333"},
            "secrets": {"access_token": ""},
        })
        self.assertEqual(status, 200)
        wa = self.data()["data"]["integrations"]["whatsapp"]
        self.assertFalse(wa["enabled"])
        self.assertEqual(wa["fields"]["phone_number_id"], "111222333")
        self.assertTrue(wa["secrets"]["access_token"]["configured"])
        self.assertEqual(wa["secrets"]["access_token"]["preview"], "••••9942")

        # save PawaPay and check Payment providers table reflects it
        status, _ = self.post({
            "action": "integration_save",
            "provider": "pawapay",
            "enabled": True,
            "mode": "sandbox",
            "fields": {"base_url": "https://api.sandbox.pawapay.io"},
            "secrets": {"api_token": "pp-live-secret-5566"},
        })
        self.assertEqual(status, 200)
        rows = self.data()["pages"]["Payment providers"][0]["rows"]
        self.assertIn("Configured (sandbox, enabled)", dict(rows)["PawaPay"])

        # save Google Cloud
        status, _ = self.post({
            "action": "integration_save",
            "provider": "google_cloud",
            "enabled": True,
            "fields": {"project_id": "lipapay-drc", "region": "europe-west1"},
            "secrets": {"api_key": "AIzaSySecretKey7788"},
        })
        self.assertEqual(status, 200)
        gc = self.data()["data"]["integrations"]["google_cloud"]
        self.assertEqual(gc["fields"]["project_id"], "lipapay-drc")
        self.assertEqual(gc["secrets"]["api_key"]["preview"], "••••7788")

        # clear WhatsApp
        status, _ = self.post({"action": "integration_clear", "provider": "whatsapp"})
        self.assertEqual(status, 200)
        wa = self.data()["data"]["integrations"]["whatsapp"]
        self.assertFalse(wa["configured"])
        self.assertFalse(wa["enabled"])

    def test_validation_and_owner_only(self):
        self.assertEqual(self.post({"action": "integration_save", "provider": "unknown"})[0], 400)
        self.assertEqual(self.post({"action": "integration_save", "provider": "pawapay", "mode": "bad"})[0], 400)
        self.assertEqual(self.post({"action": "integration_save", "provider": "whatsapp", "fields": {"webhook_url": "ftp://bad"}})[0], 400)

        # non-owner staff cannot view or edit integrations
        self.post({"action": "staff_add", "name": "Support Staff", "phone": "990000099", "pin": "5182", "perms": ["Customers"]})
        staff_token = self.app.handle("POST", "/api/login", {"phone": "990000099", "pin": "5182"}, None)[1]["token"]
        self.assertEqual(self.data(staff_token)["data"]["integrations"], {})
        self.assertEqual(self.post({"action": "integration_save", "provider": "whatsapp"}, staff_token)[0], 403)
        self.assertEqual(self.post({"action": "integration_clear", "provider": "whatsapp"}, staff_token)[0], 403)

    def test_stepup_password_required_for_crucial_actions(self):
        # Without PIN or password, crucial action is rejected
        code, _ = self.app.handle("POST", "/api/admin/do", {"action": "integration_save", "provider": "whatsapp"}, self.owner)
        self.assertEqual(code, 403)
        # Wrong PIN is rejected
        code, _ = self.app.handle("POST", "/api/admin/do", {"action": "integration_save", "provider": "whatsapp", "admin_pin": "0000"}, self.owner)
        self.assertEqual(code, 403)
        # Once admin password is set, admin_pin alone is no longer enough
        code, _ = self.app.handle("POST", "/api/portal/do", {"action": "set_password", "old": "4826", "new": "AdminPass#2026", "confirm": "AdminPass#2026"}, self.owner)
        self.assertEqual(code, 200)
        code, _ = self.app.handle("POST", "/api/admin/do", {"action": "integration_save", "provider": "whatsapp", "admin_pin": "4826"}, self.owner)
        self.assertEqual(code, 403)
        code, _ = self.app.handle("POST", "/api/admin/do", {"action": "integration_save", "provider": "whatsapp", "admin_password": "wrong"}, self.owner)
        self.assertEqual(code, 403)
        code, _ = self.app.handle("POST", "/api/admin/do", {"action": "integration_save", "provider": "whatsapp", "admin_password": "AdminPass#2026"}, self.owner)
        self.assertEqual(code, 200)


class EmailAuthTests(unittest.TestCase):
    def test_production_email_signup_and_email_login(self):
        sent = []
        app = App(demo=False, open_demo=False, admin_phone="+243990000001", staff_pin="7391")
        app.mailer = lambda to, subject, body: sent.append((to, subject, body))

        # Email is required in production
        code, _ = app.handle("POST", "/api/signup", {"name": "Alice Test", "phone": "820000001", "terms": True}, None)
        self.assertEqual(code, 400)

        # Signup sends 6-digit OTP by email and does not expose demo_code
        code, res = app.handle("POST", "/api/signup", {
            "name": "Alice Test", "phone": "820000001", "email": "Alice@Example.com", "terms": True
        }, None)
        self.assertEqual(code, 200)
        self.assertEqual(res["sent_to"], "alice@example.com")
        self.assertNotIn("demo_code", res)
        self.assertEqual(len(sent), 1)
        self.assertEqual(sent[0][0], "alice@example.com")

        import re
        otp = re.search(r"\b(\d{6})\b", sent[0][2]).group(1)
        code, ver = app.handle("POST", "/api/otp/verify", {"phone": "820000001", "code": otp}, None)
        self.assertEqual(code, 200)
        code, created = app.handle("POST", "/api/pin", {"ticket": ver["ticket"], "pin": "4321", "confirm": "4321"}, None)
        self.assertEqual(code, 200)
        # New production account starts at $0.00
        code, me = app.handle("GET", "/api/me", {}, created["token"])
        self.assertEqual(code, 200)
        self.assertEqual(me["balance"], 0)

        # Sign in using email address (case-insensitive)
        code, login_res = app.handle("POST", "/api/login", {"phone": "ALICE@example.com", "pin": "4321"}, None)
        self.assertEqual(code, 200)
        self.assertIn("token", login_res)

        # Duplicate email is rejected
        code, _ = app.handle("POST", "/api/signup", {
            "name": "Other User", "phone": "820000002", "email": "alice@example.com", "terms": True
        }, None)
        self.assertEqual(code, 409)
        app.db.close()


if __name__ == "__main__":
    unittest.main()
