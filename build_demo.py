"""Build demo.html: the customer app in one file, with an in-browser stand-in for the server.
Portal pages are a read-only snapshot taken from the real backend. Usage: python3 build_demo.py"""
import json
import time
from pathlib import Path
from server import App

app = App()
app.refresh_rate()      # the offline demo carries the market rate of the day it was built, when there is a connection
tok = app.demo_session({"role": "customer"})["token"]
app.run("INSERT INTO kyc(user_id,status,doc_type,created) VALUES(1,'verified','voter',0)")     # to make the sample history
for i, (kind, provider, party, amount) in enumerate([("transfer", "mpesa", "+243810000001", 12500), ("merchant", "lipa", "CITY01", 850)]):
    body = {"kind": kind, "provider": provider, "party": party, "amount": amount, "idempotency_key": f"sample-{i:04d}", "pin": "1234"}
    body["total"] = app.handle("POST", "/api/quote", body, tok)[1]["total"]
    assert app.handle("POST", "/api/pay", body, tok)[0] == 200
for number in ("+243990000001", "+243990000002", "+243990000003"):
    app.log(app.one("SELECT * FROM users WHERE phone=?", number), "Signed in")
snapshot = {r: app.handle("GET", "/api/portal", {}, app.demo_session({"role": r})["token"])[1] for r in ("admin", "merchant", "agent")}
app.run("DELETE FROM kyc")
me = app.handle("GET", "/api/me", {}, tok)[1]
for x in me["transactions"]:
    x["sample"] = True      # sample history does not count towards the unverified daily limit
MOCK = r"""
// Stand-in for server.py so the demo runs with no server. Nothing here is real money.
(() => {
const SNAPSHOT = __DATA__, ME = __ME__, MERCHANTS = {CITY01: "City Market", COFFEE: "Coffee House", TECHZN: "TechZone"}, requests = {}, MARKET = ME.cdf_rate;
const BILL = {snel: "SNEL", regideso: "REGIDESO", canal: "Canal+", school: "School fees"};
const fail = m => { throw new Error(m) };
const cash = (v, cur) => cur === "CDF" ? v.toLocaleString("en-US") + " CDF" : "$" + (v / 100).toFixed(2);
const phone = v => { const d = String(v).replace(/[\s()-]/g, "").replace(/^(\+243|0)/, ""); return /^[89]\d{8}$/.test(d) ? "+243" + d : fail("Enter a valid 9-digit DRC mobile number.") };
const need = id => { if (ME.off.includes(id)) fail("This service is not available right now.") };
const units = (usd, cur) => cur === "CDF" ? Math.floor(usd * ME.cdf_rate / 100) : usd;
const check = (amount, cur) => { if (!(amount >= units(100, cur) && amount <= units(100000, cur))) fail("That amount is outside the limits for this account.") };
const wallet = cur => cur === "CDF" ? "balance_cdf" : "balance";
const PEOPLE = {"+243810000001": "A. Kabila", [ME.phone]: ME.name};
function quote(b) {
  if (ME.status && ME.status !== "active") fail("Payments from your account are paused. Contact support.");
  let {kind, provider, party, amount} = b, name;
  need(["airtime", "merchant", "request"].includes(kind) ? kind : provider);
  let asked;
  if (kind === "request") { party = String(party).trim().toUpperCase(); asked = requests[party];
    if (!asked || asked.tx_ref) fail("That payment code is unknown or already paid.");
    if (asked.owner !== "merchant") fail("You cannot pay your own request.");
    amount = asked.amount; provider = "lipa"; name = MERCHANTS.CITY01 }
  const cur = asked?.currency || b.currency || "USD"; check(amount, cur);
  if (kind === "transfer") { party = phone(party); if (party === ME.phone) fail("You cannot send money to yourself.");
    if (provider === "lipa" && party !== "+243810000001") fail("No LIPA wallet uses that number. Try 810 000 001.");
    const net = {airtel: "Airtel Money", orange: "Orange Money", mpesa: "Vodacom M-Pesa", afrimoney: "Afrimoney"}[provider], known = PEOPLE[party];
    name = provider === "lipa" ? known : known ? known + " · " + net : net + " · " + party }
  else if (kind === "merchant") { party = String(party).trim().toUpperCase(); name = MERCHANTS[party] || fail("Unknown merchant code."); if ((ME.merchantsOff || []).includes(party)) fail("This merchant cannot take payments right now.") }
  else if (kind === "bill") { if (!/^[A-Za-z0-9-]{4,20}$/.test(party)) fail("Enter the account number (4–20 characters)."); name = BILL[provider] }
  else if (kind === "airtime") { party = phone(party); name = "Airtime · " + (PEOPLE[party] || party) }
  const f = ME.fees, pct = bp => Math.floor((amount * bp + 5000) / 10000);
  const fee = kind === "transfer" && provider !== "lipa" ? Math.max(units(f.mobile_min, cur), pct(f.mobile_bp)) : kind === "bill" ? units(f.bill_flat, cur) : kind === "airtime" ? pct(f.airtime_bp) : 0;
  const inUsd = (v, c) => c === "CDF" ? Math.floor(v * 100 / ME.cdf_rate) : v;
  const spent = ME.transactions.filter(x => !x.sample && x.status !== "failed" && ["transfer", "bill", "airtime", "merchant", "request"].includes(x.kind) && Date.now() / 1000 - x.created < 86400).reduce((s, x) => s + inUsd(x.amount, x.currency), 0);
  if (ME.kyc.status !== "verified" && spent + inUsd(amount, cur) > ME.kyc.limit) fail("Verify your identity to pay more than $100 a day.");
  if (ME.account.own_limit !== null && spent + inUsd(amount, cur) > ME.account.own_limit) fail("This is over the daily limit you set in Transaction Limits.");
  return {kind, provider, party, party_name: name, amount, fee, total: amount + fee, currency: cur};
}
// the unverified daily limit, worked out the same way as kyc.py does it
function me() {
  const usd = x => x.currency === "CDF" ? Math.floor(x.amount * 100 / ME.cdf_rate) : x.amount;
  const paid = ME.transactions.filter(x => !x.sample && x.status !== "failed" && ["transfer", "bill", "airtime", "merchant", "request"].includes(x.kind) && Date.now() / 1000 - x.created < 86400).sort((a, b) => a.created - b.created);
  const spent = paid.reduce((s, x) => s + usd(x), 0);
  let left = ME.kyc.limit - spent, next = null, next_amount = null;
  if (left < 100) for (const x of paid) { left += usd(x); if (left >= 100) { next = x.created + 86400; next_amount = Math.min(left, ME.kyc.limit); break } }
  ME.kyc = {...ME.kyc, spent, next, next_amount};
  return ME;
}
const routes = {
  demo: b => ({token: b.role}), login: b => demoLogin(b), account: b => { const out = (MINE[b.action] || (() => fail("Unknown action.")))(b) || {}; return {...out, me: me()} }, portal: (b, role) => { if (role === "admin") sync(); return SNAPSHOT[role] }, "admin/do": b => { sync(); refreshPeople(); return (ADMIN[b.action] || (() => fail("Unknown action.")))(b) || {} }, logout: () => ({}), me: () => me(), quote,
  pay(b) {
    const q = quote(b);
    if (b.pin !== ME.pin) fail("Wrong PIN. The demo PIN is 1234.");
    if (q.total > ME[wallet(q.currency)]) fail(`Not enough balance in your ${q.currency} account for this payment and its fee.`);
    const ext = q.kind === "transfer" && q.provider !== "lipa";
    const t = {...q, balance_after: null, ref: "LP-DEMO" + (ME.transactions.length + 1), created: Date.now() / 1000, status: ext && q.party.endsWith("000") ? "failed" : ext && q.party.endsWith("999") ? "pending" : "succeeded"};
    if (ext && t.status !== "failed") t.freeze_until = t.created + 1800;
    if (t.status !== "failed") ME[wallet(q.currency)] -= q.total;
    t.balance_after = ME[wallet(q.currency)];
    if (q.kind === "transfer" && q.provider === "lipa") t.freeze_until = t.created + 1800;
    if (t.status === "pending") setTimeout(() => t.status = "succeeded", 8000);
    if (q.kind === "merchant" || q.kind === "request") D.merchants.find(m => m.code === (q.kind === "request" ? "CITY01" : q.party))[q.currency === "CDF" ? "cdf" : "usd"] += q.amount;
    if (q.kind === "request") requests[q.party].tx_ref = t.ref;
    ME.transactions.unshift(t); return t;
  },
  deposit(b) {
    need(b.provider);
    const cur = b.currency || "USD"; check(b.amount, cur);
    const t = {currency: cur, kind: "deposit", provider: b.provider, party: phone(b.phone || ME.phone), party_name: "Deposit · " + b.provider, amount: b.amount, fee: 0, ref: "LP-DEMO" + (ME.transactions.length + 1), created: Date.now() / 1000, status: "pending"};
    setTimeout(() => { t.status = "succeeded"; ME[wallet(cur)] += t.amount; t.balance_after = ME[wallet(cur)] }, 5000);
    ME.transactions.unshift(t); return t;
  },
  profile(b) {
    if ("name" in b && b.name.trim().length < 2) fail("Enter your full name.");
    if (b.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email)) fail("That email address does not look right.");
    Object.assign(ME, b); return ME;
  },
  kyc(b) {
    ME.kycPhotos = [b.document, b.selfie, b.turned]; ME.kycDoc = {voter: "Voter card", passport: "Passport", licence: "Driving licence"}[b.doc_type];
    ME.kyc = {...ME.kyc, status: "pending", reason: null, at: Date.now() / 1000};
    SNAPSHOT.admin.pages["KYC verification"][0].items = [{id: 1, name: ME.name, phone: ME.phone, date: "now", status: "pending", doc: {voter: "Voter card", passport: "Passport", licence: "Driving licence"}[b.doc_type], photos: [b.document, b.selfie, b.turned]}];
    return {kyc: ME.kyc};
  },
  "admin/kyc"(b) {
    if (b.action === "reject" && String(b.reason || "").trim().length < 5) fail("To reject, tell the customer why.");
    const status = b.action === "approve" ? "verified" : "rejected";
    ME.kyc = {...ME.kyc, status, reason: status === "rejected" ? b.reason : null, at: Date.now() / 1000};
    Object.assign(SNAPSHOT.admin.pages["KYC verification"][0].items[0], {status, photos: [], reason: ME.kyc.reason}); audit("Identity " + status + ": " + ME.name);
    return {};
  },
  dispute(b) {
    const tx = ME.transactions.find(x => x.ref === b.ref);
    if (String(b.reason || "").trim().length < 10) fail("Explain what happened in 10 to 300 characters.");
    if (b.pin !== ME.pin) fail("Wrong PIN. The demo PIN is 1234.");
    const c = {id: Date.now(), role: "sender", ref: b.ref, other: tx.party_name, amount: tx.amount, held: tx.provider !== "lipa" && tx.status === "succeeded" ? 0 : tx.amount, mobile: tx.provider !== "lipa", waiting: tx.status === "pending", currency: tx.currency, status: "open", reason: b.reason.trim(), created: Date.now() / 1000};
    ME.disputes = [c, ...(ME.disputes || [])];
    SNAPSHOT.admin.pages["Fraud & disputes"][1].items.unshift({id: c.id, ref: c.ref, date: "now", status: "open", amount: cash(c.amount, c.currency), held: cash(c.held, c.currency), sender: ME.name, sender_phone: ME.phone, reason: c.reason, recipient: tx.party_name, recipient_phone: tx.party, mobile: c.mobile, waiting: c.waiting});
    return {held: c.held};
  },
  "dispute/cancel"(b) { Object.assign(ME.disputes.find(x => x.id === b.id), {status: "cancelled", closed: Date.now() / 1000}); SNAPSHOT.admin.pages["Fraud & disputes"][1].items.find(x => x.id === b.id).status = "cancelled"; return {} },
  "admin/dispute"(b) {
    const c = ME.disputes.find(x => x.id === b.id), row = SNAPSHOT.admin.pages["Fraud & disputes"][1].items.find(x => x.id === b.id);
    if (!b.sender_heard || !b.recipient_heard) fail("Consult both the sender and the recipient first.");
    if (String(b.note || "").trim().length < 5) fail("Write a short note explaining the decision.");
    if (b.action === "refund" && c.mobile) { if (!c.waiting && !b.operator_returned) fail("Confirm that the operator has returned the money first."); c.held = c.amount }
    audit("Wrong transfer " + (b.action === "refund" ? "refunded" : "released"));
    c.status = row.status = b.action === "refund" ? "refunded" : "released"; c.note = row.note = b.note; c.closed = Date.now() / 1000;
    if (b.action === "refund") { ME[wallet(c.currency)] += c.held; ME.transactions.unshift({kind: "refund", provider: "lipa", party: "", party_name: c.other, amount: c.held, fee: 0, currency: c.currency, ref: "LP-DEMO" + (ME.transactions.length + 1), created: Date.now() / 1000, status: "succeeded"}) }
    return {};
  },
  rating(b) { if (!b.stars) fail("Choose from 1 to 5 stars."); ME.ratings = {mine: {stars: b.stars, comment: b.comment}, count: 1, average: b.stars}; return ME.ratings },
  support(b) {
    const message = String(b.message || "").trim();
    if (message.length < 10) fail("Describe what happened in 10 to 500 characters.");
    ME.reports = [{id: Date.now(), topic: b.topic, ref: String(b.ref || "").toUpperCase(), message, created: Date.now() / 1000}, ...(ME.reports || [])];
    return {reports: ME.reports};
  },
  lookup(b) { const p = phone(b.phone); return {phone: p, name: PEOPLE[p] || null, own: p === ME.phone} },
  "admin/rate"(b) {
    const block = SNAPSHOT.admin.pages["Exchange rates"][0];
    if (b.mode === "manual" && !(b.rate >= 500 && b.rate <= 20000)) fail("Enter a whole number of francs per dollar, from 500 to 20,000.");
    const rate = b.mode === "manual" ? b.rate : MARKET;
    Object.assign(block, {mode: b.mode, rate, updated: "saved in this demo"});
    Object.assign(ME, {cdf_rate: rate, rate_mode: b.mode}); audit("Exchange rate " + b.mode + ": " + rate);
    return {mode: b.mode, rate, fetched: true};
  },
  "admin/service"(b) {
    setOff(b.id, b.active); audit(`${b.active ? "Activated" : "Deactivated"} ${b.id}`);
    return b;
  },
  request(b) { need("request"); const code = "R" + Math.random().toString(16).slice(2, 10).toUpperCase(); requests[code] = b; return {code, amount: b.amount, type: b.type, currency: b.currency || "USD"} }
};
__ADMIN__
__ACCOUNT__
__PORTAL__
window.fetch = async (url, opts = {}) => {
  try { const out = routes[url.replace("api/", "")](JSON.parse(opts.body || "{}"), (opts.headers?.Authorization || "").slice(7)); return {ok: true, status: 200, json: async () => structuredClone(out)} }
  catch (e) { return {ok: false, status: 400, json: async () => ({error: e.message})} }
};
window.__OFFLINE__ = true;
})();
"""

dump = lambda o: json.dumps(o).replace("</", "<\\/")
safe = lambda js: js.replace("</script", "<\\/script")
css = Path("ui/demo-build/assets/demo.css").read_text()
scripts = [MOCK.replace("__ADMIN__", Path("demo_admin.js").read_text()).replace("__ACCOUNT__", Path("demo_account.js").read_text()).replace("__PORTAL__", Path("demo_portal.js").read_text()).replace("__ME__", dump(me)).replace("__DATA__", dump(snapshot)), safe(Path("ui/demo-build/assets/demo.js").read_text())]
Path("demo.html").write_text(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    f"<title>LIPAPay demo</title><style>{css}</style></head><body><div id=\"root\"></div>"
    + f"<script>{scripts[0]}</script><script type=\"module\">{scripts[1]}</script></body></html>")
print("demo.html written")
