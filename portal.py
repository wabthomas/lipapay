"""Read models for the admin, merchant and agent portals. Each page is a list of blocks."""
from kyc import DOCS, PHOTOS
from datetime import datetime, timezone, timedelta


def usd(c):
    return f"{'-' if c < 0 else ''}${abs(c) / 100:,.2f}"


def money(value, currency):
    return usd(value) if currency == "USD" else f"{value:,} CDF"


def both(dollars, francs):
    """Totals are kept apart by currency; francs are only mentioned when there are some."""
    return usd(dollars) + (f" + {francs:,} CDF" if francs else "")


def total(rows):
    return both(*(sum(r["amount"] for r in rows if r["currency"] == c) for c in ("USD", "CDF")))


def owed_to(app, name):
    return both(app.balance(name), app.balance(name + ":CDF"))


def when(t):
    return datetime.fromtimestamp(t, timezone(timedelta(hours=1))).strftime("%d %b %H:%M")


def stats(*items):
    return {"type": "stats", "items": [{"label": a, "value": b} for a, b in items]}


def table(title, columns, rows, sample=False):
    return {"type": "table", "title": title, "columns": columns, "rows": [list(map(str, r)) for r in rows], "sample": sample}


def note(title, text):
    return {"type": "note", "title": title, "text": text}


FEES = table("Fee schedule (read only)", ["Service", "Fee"], [["LIPA transfer", "Free"], ["Mobile money payout", "1.5%, min $0.50"],
             ["Bill payment", "$0.25"], ["Airtime & data", "1.0%"], ["Merchant payment", "Free"], ["Agent commission", "1.0%"]])
PROVIDER_ROWS = [["Airtel Money", "Simulated"], ["Orange Money", "Simulated"], ["Vodacom M-Pesa", "Simulated"], ["PawaPay", "Not connected"]]
TXC = ["Reference", "Date", "Party", "Type", "Amount", "Status"]


def tx_rows(rows):
    return [[t["ref"], when(t["created"]), t["party_name"], t["kind"].replace("_", " "), money(t["amount"], t["currency"]), t["status"]] for t in rows]


def table_with(title, columns, rows, acts):
    """A table whose rows carry buttons: acts[i] belongs to rows[i]."""
    return {**table(title, columns, rows), "acts": acts}


def form(title, action, submit, fields, text="", blocked=""):
    return {"type": "form", "title": title, "action": action, "submit": submit, "fields": fields, "text": text, "blocked": blocked}


def requests_table(app, uid, kind, title):
    rows = app.run("SELECT * FROM requests WHERE user_id=? AND type=? ORDER BY created DESC", uid, kind).fetchall()
    state = lambda r: "Open" if not r["tx_ref"] else "Cancelled" if r["tx_ref"] == "cancelled" else "Paid"
    return table_with(title, ["Code", "Created", "Amount", "Note", "Status"],
                      [[r["code"], when(r["created"]), money(r["amount"], r["currency"]), r["note"], state(r)] for r in rows],
                      [[{"label": "Show QR", "qr": r["code"]}, {"label": "Copy link", "copy": r["code"]},
                        {"label": "Cancel", "action": "cancel_request", "body": {"code": r["code"]}, "danger": True}]
                       if state(r) == "Open" else [] for r in rows])


def inbox(app, uid):
    return [table("Notifications", ["Date", "Title", "Message"],
                  [[when(m["created"]), m["title"], m["body"]] for m in app.messages_for(uid)])]


def help_desk(app, uid):
    rows = app.run("SELECT * FROM support WHERE user_id=? ORDER BY id DESC LIMIT 30", uid).fetchall()
    return [form("Write to support", "support", "Send message", [["message", "How can we help?", "text"]]),
            table("Your messages", ["Date", "Message", "Status", "Reply"],
                  [[when(r["created"]), r["message"], r["status"], r["reply"] or "—"] for r in rows])]


def asks_table(app, uid, kind, title):
    rows = app.run("SELECT * FROM asks WHERE user_id=? AND kind=? ORDER BY id DESC LIMIT 30", uid, kind).fetchall()
    return table(title, ["Date", "Amount", "Note", "Status", "Administrator"],
                 [[when(r["created"]), usd(r["amount"]), r["note"] or "—", r["status"], r["reply"] or "—"] for r in rows])


def paused(app, user):
    """A warning at the top of the overview when the account cannot take money."""
    if user["status"] == "pending":
        return [note("Waiting for validation", "An administrator must validate this outlet before you can handle cash.")]
    off = user["status"] != "active" or user["role"] == "merchant" and app.merchant_off(user["org"])
    return [note("Account suspended", "An administrator has paused this account. Write to support from the Support page.")] if off else []


def services(app):
    off = app.services_off()
    return {"type": "services", "items": [{"group": g, "id": i, "name": n, "active": i not in off} for g, i, n in app.SERVICES]}


def rate_block(app):
    info = app.rate_info()
    return {"type": "rate", "mode": info["mode"], "rate": info["rate"], "updated": when(info["updated"]) if info["updated"] else None}


def disputes_block(app):
    rows = app.run("SELECT d.*, s.name sname, s.phone sphone, COALESCE(r.name, t.party_name) rname, COALESCE(r.phone, t.party) rphone, t.status tstatus "
                   "FROM disputes d JOIN users s ON s.id=d.sender_id JOIN tx t ON t.id=d.tx_id LEFT JOIN users r ON r.id=d.recipient_id ORDER BY d.status='open' DESC, d.id DESC LIMIT 100").fetchall()
    return {"type": "disputes", "items": [{"id": d["id"], "ref": d["ref"], "date": when(d["created"]), "status": d["status"],
             "amount": money(d["amount"], d["currency"]), "held": money(d["held"], d["currency"]), "partial": d["held"] < d["amount"],
             "sender": d["sname"], "sender_phone": d["sphone"], "reason": d["reason"], "recipient": d["rname"],
             "recipient_phone": d["rphone"], "reply": d["reply"], "note": d["note"],
             "mobile": d["recipient_id"] is None, "waiting": d["tstatus"] == "pending"} for d in rows]}


def kyc_block(app):
    rows = app.run("SELECT k.*, u.name, u.phone FROM kyc k JOIN users u ON u.id=k.user_id ORDER BY k.status='pending' DESC, k.created DESC LIMIT 100").fetchall()
    items = [{"id": r["user_id"], "name": r["name"], "phone": r["phone"], "date": when(r["created"]), "status": r["status"],
              "doc": DOCS[r["doc_type"]], "reason": r["reason"],
              "photos": [r[k] for k in PHOTOS] if r["status"] == "pending" else []} for r in rows]     # only while being reviewed
    return {"type": "kyc", "items": items}


def admin(app):
    q = lambda sql, *a: app.run(sql, *a).fetchall()
    # one row per payment: mirror rows written for the other party are left out
    txs = q("SELECT t.*, u.name sender FROM tx t JOIN users u ON u.id=t.user_id WHERE kind NOT IN ('topup','received') "
            "AND NOT (kind LIKE 'cash%' AND u.role='customer') ORDER BY t.id DESC LIMIT 200")
    ok = [t for t in txs if t["status"] == "succeeded"]
    done = [t for t in txs if t["status"] != "pending"]
    customers = q("SELECT * FROM users WHERE role='customer'")
    wallets = [[c["name"], c["phone"], usd(app.balance(f"wallet:{c['id']}")), money(app.balance(f"wallet:{c['id']}:CDF"), "CDF")] for c in customers]
    volume, revenue = total(ok), owed_to(app, "revenue:fees")
    overview = [stats(("Customers", len(customers)), ("Transaction volume", volume),
                      ("Success rate", f"{100 * len(ok) / len(done):.1f}%" if done else "—"), ("Net fee revenue", revenue)),
                table("Recent transactions", TXC, tx_rows(txs[:8])), table("Provider health", ["Provider", "State"], PROVIDER_ROWS)]
    by_kind = {}
    for t in ok:
        key = (t["kind"], t["currency"])
        n, v = by_kind.get(key, (0, 0))
        by_kind[key] = (n + 1, v + t["amount"])
    staff = q("SELECT * FROM users WHERE role!='customer'")
    logs = q("SELECT a.*, u.name FROM audit a JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 100")
    failed = [t for t in txs if t["status"] == "failed"]
    days = [0] * 12
    for t in ok:
        age = int((app.clock() - t["created"]) // 86400)
        if 0 <= age < 12:
            days[11 - age] += t["amount"] if t["currency"] == "USD" else t["amount"] * 100 // app.rate()
    overview = [overview[0],
                {"type": "cols", "blocks": [{"type": "chart", "title": "Transaction volume", "text": "Last 12 days · in USD equivalent · demo data", "values": days}, overview[2]]},
                {"type": "cols", "blocks": [overview[1], table("Attention required", ["Item", "Count"],
                    [["Pending payments", sum(t["status"] == "pending" for t in txs)], ["Declined payments", sum(t["status"] == "failed" for t in txs)],
                     ["KYC awaiting review", app.one("SELECT COUNT(*) FROM kyc WHERE status='pending'")[0]], ["Open disputes", app.one("SELECT COUNT(*) FROM disputes WHERE status='open'")[0]]])]}]
    return {
        "Overview": overview,
        "Notifications": [],
        "Payment services": [services(app)],
        "Ratings": [stats(("Average", app.ratings(0)["average"] or "—"), ("Ratings", app.ratings(0)["count"])),
                    table("Customer ratings", ["Date", "Name", "Stars", "Comment"], [[when(r["at"]), r["name"], f"{r['stars']} / 5", r["comment"] or "—"]
                          for r in q("SELECT r.*, u.name FROM ratings r JOIN users u ON u.id=r.user_id ORDER BY r.at DESC LIMIT 200")])],
        "Support messages": [table("Messages from customers", ["Date", "Name", "Phone", "Topic", "Reference", "Message"],
                                   [[when(m["created"]), m["name"], m["phone"], m["topic"].title() if m["topic"] != "wrong" else "Wrong transfer",
                                     m["ref"] or "—", m["message"]] for m in q("SELECT s.*, u.name, u.phone FROM support s JOIN users u ON u.id=s.user_id ORDER BY s.id DESC LIMIT 200")])],
        "Customers": [table("Customers", ["Name", "Phone", "Email"], [[c["name"], c["phone"], c["email"] or "—"] for c in customers])],
        "KYC verification": [kyc_block(app)],
        "Wallet management": [table("Wallet balances", ["Customer", "Phone", "USD account", "CDF account"], wallets)],
        "Transactions": [table("All transactions", TXC, tx_rows(txs))],
        "Transfers & payouts": [table("Transfers", TXC, tx_rows([t for t in txs if t["kind"] == "transfer"]))],
        "Merchants": [table("Merchants", ["Code", "Name", "Unsettled"], [[c, n, owed_to(app, f"merchant:{c}")] for c, n in [("CITY01", "City Market"), ("COFFEE", "Coffee House"), ("TECHZN", "TechZone")]])],
        "Agents": [table("Agents", ["Outlet", "Phone", "Float"], [[a["name"], a["phone"], usd(app.balance(f"wallet:{a['id']}"))] for a in staff if a["role"] == "agent"])],
        "Payment providers": [table("Providers", ["Provider", "State"], [
            ["Airtel Money", "Simulated"],
            ["Orange Money", "Simulated"],
            ["Vodacom M-Pesa", "Simulated"],
            ["PawaPay", (lambda p: f"Configured ({p.get('mode', 'sandbox')}{', enabled' if p.get('enabled') else ''})" if p.get("configured") else "Not connected")(app.integrations_public().get("pawapay", {}))],
        ])],
        "Settlements": [table("Amounts awaiting settlement", ["Merchant", "Amount"], [[c, owed_to(app, f"merchant:{c}")] for c in ("CITY01", "COFFEE", "TECHZN")]),
                        note("Not built", "Bank settlement runs need a banking partner.")],
        "Fees & tariffs": [FEES],
        "Exchange rates": [rate_block(app)],
        "Offers & campaigns": [table("Offers", ["Merchant", "Offer"], [["Coffee House", "10% off next order"], ["TechZone", "$5 off accessories"], ["City Market", "Rewards on purchases"]], True)],
        "Fraud & disputes": [table("Declined payments", TXC, tx_rows(failed)), disputes_block(app)],
        "Reports & analytics": [table("Succeeded payments by type", ["Type", "Count", "Volume"], [[k.replace("_", " "), n, money(v, c)] for (k, c), (n, v) in by_kind.items()])],
        "Staff & permissions": [table("Business and staff accounts", ["Name", "Phone", "Role"], [[u["name"], u["phone"], u["role"]] for u in staff])],
        "Audit logs": [table("Activity", ["Date", "Who", "Action"], [[when(x["at"]), x["name"], x["action"]] for x in logs])],
        "System messages": [{"type": "announce"}, table("Sent to all customers", ["Date", "Title", "Message"],
                            [[when(m["created"]), m["title"], m["body"]] for m in q("SELECT * FROM messages WHERE user_id IS NULL ORDER BY id DESC LIMIT 100")])],
        "System settings": [],
    }


def merchant(app, user):
    code = user["org"]
    pays = app.run("SELECT t.*, u.name payer, u.phone pphone FROM tx t JOIN users u ON u.id=t.user_id WHERE (kind='merchant' AND party=?) "
                   "OR (kind='request' AND party IN (SELECT code FROM requests WHERE user_id=?)) ORDER BY t.id DESC", code, user["id"]).fetchall()
    rows = [[p["ref"], when(p["created"]), p["payer"], money(p["amount"], p["currency"]), p["status"]] for p in pays]
    cols = ["Reference", "Date", "Customer", "Amount", "Status"]
    acts = [[{"label": "Refund", "action": "refund", "body": {"ref": p["ref"]}, "pin": True, "danger": True}]
            if p["status"] == "succeeded" else [] for p in pays]
    ok = [p for p in pays if p["status"] == "succeeded"]
    today = [p for p in ok if when(p["created"])[:6] == when(app.clock())[:6]]
    custs = {}
    for p in ok:
        custs.setdefault((p["payer"], p["pphone"]), []).append(p)
    owed = owed_to(app, f"merchant:{code}")
    waiting = app.waiting_ask(user["id"], "settle")
    has_money = app.balance(f"merchant:{code}") > 0 or app.balance(f"merchant:{code}:CDF") > 0
    qr = {"type": "qr", "title": f"Merchant code {code}", "value": f"LIPAPAY-MERCHANT:{code}",
          "text": "Display this at checkout. Customers open Scan & Pay in LIPAPay and point the camera here."}
    return {
        "Overview": paused(app, user) + [
            stats(("Today", total(today)), ("All collections", total(ok)), ("Paid transactions", len(ok)), ("Awaiting settlement", owed)),
            {"type": "actions", "title": "Quick actions", "items": [{"label": label, "page": page, "cls": cls} for label, page, cls in
             [("Show code", "QR codes", "red"), ("Payment link", "Payment links", ""), ("New invoice", "Invoices", ""), ("Get paid out", "Settlements", "")]]},
            table_with("Latest payments", cols, rows[:8], acts[:8])],
        "Payments": [table_with("Payments", cols, rows, acts)],
        "QR codes": [qr],
        "Payment links": [{"type": "create", "kind": "link"}, requests_table(app, user["id"], "link", "Payment links")],
        "Invoices": [{"type": "create", "kind": "invoice"}, requests_table(app, user["id"], "invoice", "Invoices")],
        "Customers": [table("Customers who paid you", ["Name", "Phone", "Payments", "Total"],
                            [[n, ph, len(mine), total(mine)] for (n, ph), mine in custs.items()])],
        "Settlements": [stats(("Awaiting settlement", owed)),
                        form("Ask to be paid out", "settle_request", "Request settlement", [["note", "Note (optional)", "text"]],
                             "The administrator sends the money to your bank and records the reference.",
                             "Your request is waiting for the administrator." if waiting else "" if has_money else "Nothing to settle yet."),
                        asks_table(app, user["id"], "settle", "Your requests")],
        "Notifications": inbox(app, user["id"]),
        "Support": help_desk(app, user["id"]),
        "Settings": [table("Business profile", ["Field", "Value"], [["Name", user["name"]], ["Code", code], ["Phone", user["phone"]]])],
    }


def agent(app, user):
    txs = app.run("SELECT * FROM tx WHERE user_id=? AND kind LIKE 'cash%' ORDER BY id DESC", user["id"]).fetchall()
    float_, commission = app.balance(f"wallet:{user['id']}"), app.balance(f"commission:{user['id']}")
    total_of = lambda k: usd(sum(t["amount"] for t in txs if t["kind"] == k))
    earned = sum((t["amount"] + 50) // 100 for t in txs)
    custs = {}
    for t in txs:
        custs.setdefault((t["party_name"], t["party"]), []).append(t)
    waiting = app.waiting_ask(user["id"], "float")
    rules = app.rules_of(user)
    hidden = ([] if rules["cash_in"] else ["Cash in"]) + ([] if rules["cash_out"] else ["Cash out"]) + ([] if rules["float"] else ["Float & liquidity"])
    pages = {
        "Overview": paused(app, user) + [
            stats(("Available float", usd(float_)), ("Cash in", total_of("cash_in")), ("Cash out", total_of("cash_out")), ("Commission to collect", usd(commission))),
            {"type": "cols", "blocks": [{"type": "actions", "title": "Customer service actions", "items": [{"label": "+ Cash in", "page": "Cash in", "cls": "red"}, {"label": "− Cash out", "page": "Cash out", "cls": "black"}]},
                                        {"type": "meter", "title": "Float health", "value": usd(float_), "percent": min(100, float_ // 2500), "ok": float_ >= 50_000,
                                         "text": ("Healthy" if float_ >= 50_000 else "Low") + " · top up below $500"}]},
            table("Recent transactions", TXC, tx_rows(txs[:8]))],
        "Cash in": [stats(("Available float", usd(float_))), {"type": "cash", "direction": "in"}],
        "Cash out": [stats(("Available float", usd(float_))), {"type": "cash", "direction": "out"}],
        "Float & liquidity": [stats(("Available float", usd(float_))),
                              form("Ask for more float", "float_request", "Send request", [["amount", "Amount (USD)", "money"], ["note", "Note (optional)", "text"]],
                                   "Pay the administrator by cash or bank, then send the request.",
                                   "Your request is waiting for the administrator." if waiting else ""),
                              asks_table(app, user["id"], "float", "Your requests")],
        "Commissions": [stats(("To collect", usd(commission)), ("Earned in total", usd(earned))),
                        form("Move commission to float", "withdraw_commission", "Move to float", [], "You earn 1% on every cash in and cash out.",
                             "" if commission > 0 else "Nothing to collect yet."),
                        table("By transaction", ["Reference", "Commission"], [[t["ref"], usd((t["amount"] + 50) // 100)] for t in txs])],
        "Transactions": [table("Cash transactions", TXC, tx_rows(txs))],
        "Customers": [table("Customers served", ["Name", "Phone", "Visits"], [[n, p, len(mine)] for (n, p), mine in custs.items()])],
        "Notifications": inbox(app, user["id"]),
        "Support": help_desk(app, user["id"]),
        "Outlet profile": [table("Outlet", ["Field", "Value"], [["Name", user["name"]], ["Phone", user["phone"]], ["Address", user["address"] or "—"], ["Limit per operation", usd(rules["max"])]])],
    }
    for block in pages["Overview"]:                       # no shortcut to a page the outlet may not use
        for part in block.get("blocks", []):
            if part["type"] == "actions":
                part["items"] = [x for x in part["items"] if x["page"] not in hidden]
    return {name: blocks for name, blocks in pages.items() if name not in hidden}


def merchant_data(app, user):
    code = user["org"]
    reqs = app.run("SELECT * FROM requests WHERE user_id=? ORDER BY created DESC", user["id"]).fetchall()
    req_kind = {r["code"]: r["type"] for r in reqs}
    pays = app.run("SELECT t.*, u.name payer, u.phone pphone FROM tx t JOIN users u ON u.id=t.user_id WHERE (kind='merchant' AND party=?) "
                   "OR (kind='request' AND party IN (SELECT code FROM requests WHERE user_id=?)) ORDER BY t.id DESC", code, user["id"]).fetchall()
    asks = app.run("SELECT * FROM asks WHERE user_id=? AND kind='settle' ORDER BY id DESC LIMIT 30", user["id"]).fetchall()
    sup = app.run("SELECT * FROM support WHERE user_id=? ORDER BY id DESC LIMIT 30", user["id"]).fetchall()
    return {
        "profile": {"name": user["name"], "code": code, "phone": user["phone"], "status": user["status"], "suspended": app.merchant_off(code)},
        "unsettled": {"usd": app.balance(f"merchant:{code}"), "cdf": app.balance(f"merchant:{code}:CDF")},
        "waiting_settle": bool(app.waiting_ask(user["id"], "settle")),
        "txs": [{"ref": p["ref"], "created": p["created"], "customer": p["payer"], "phone": p["pphone"], "amount": p["amount"],
                 "currency": p["currency"], "status": p["status"], "kind": req_kind.get(p["party"], p["kind"]) if p["kind"] == "request" else "qr",
                 "party": p["party"], "provider": p["provider"]} for p in pays],
        "requests": [{"code": r["code"], "type": r["type"], "amount": r["amount"], "currency": r["currency"], "note": r["note"],
                      "created": r["created"], "tx_ref": r["tx_ref"],
                      "status": "Open" if not r["tx_ref"] else "Cancelled" if r["tx_ref"] == "cancelled" else "Paid"} for r in reqs],
        "asks": [{"id": a["id"], "amount": a["amount"], "note": a["note"], "status": a["status"], "reply": a["reply"], "created": a["created"]} for a in asks],
        "messages": [{"id": m["id"], "created": m["created"], "title": m["title"], "body": m["body"]} for m in app.messages_for(user["id"])],
        "support": [{"id": r["id"], "created": r["created"], "message": r["message"], "status": r["status"], "reply": r["reply"]} for r in sup],
    }


def portal_data(app, user, ApiError):
    role = user["role"]
    if role not in ("admin", "merchant", "agent"):
        raise ApiError("This account has no portal access.", 403)
    pages = admin(app) if role == "admin" else merchant(app, user) if role == "merchant" else agent(app, user)
    if role == "merchant":
        return {"name": user["name"], "role": role, "pages": pages, "data": merchant_data(app, user)}
    if role != "admin":
        return {"name": user["name"], "role": role, "pages": pages}
    data = app.admin_data(user)
    if data["perms"] is not None:                        # staff see only their own sections
        pages = {k: v for k, v in pages.items() if k in ("Overview", "Notifications", "System settings") or k in data["perms"]}
        pages["Overview"] = []
    return {"name": user["name"], "role": role, "pages": pages, "data": data, "security": app.admin_security(user)}
