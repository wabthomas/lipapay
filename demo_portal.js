// The offline demo's copy of portal.py (merchant and agent screens) and business.py, on the same records as the admin's.
D.asks = D.asks || [];
const CODE = "CITY01", STAFF_PIN = "4826", CASH = [];
let commission = 0;
const shop = D.staff.find(u => u.role === "merchant"), outlet = D.agents[0], store = merchant(CODE);
const two = n => String(n).padStart(2, "0");
const when = s => { const d = new Date((s + 3600) * 1000); return `${two(d.getUTCDate())} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}` };
const usdText = c => (c < 0 ? "-" : "") + "$" + (Math.abs(c) / 100).toLocaleString("en-US", {minimumFractionDigits: 2});
const moneyText = (v, c) => c === "CDF" ? v.toLocaleString("en-US") + " CDF" : usdText(v);
const both = (usd, cdf) => usdText(usd) + (cdf ? ` + ${cdf.toLocaleString("en-US")} CDF` : "");
const totalOf = rows => both(...["USD", "CDF"].map(c => rows.filter(r => r.currency === c).reduce((s, r) => s + r.amount, 0)));
const table = (title, columns, rows, acts) => ({type: "table", title, columns, rows: rows.map(r => r.map(String)), ...(acts ? {acts} : {})});
const stats = (...items) => ({type: "stats", items: items.map(([label, value]) => ({label, value: String(value)}))});
const note = (title, text) => ({type: "note", title, text});
const form = (title, action, submit, fields, text = "", blocked = "") => ({type: "form", title, action, submit, fields, text, blocked});
const TX_COLS = ["Reference", "Date", "Party", "Type", "Amount", "Status"];
const txRows = rows => rows.map(t => [t.ref, when(t.created), t.party_name, t.kind.replace("_", " "), moneyText(t.amount, t.currency), t.status]);

const payments = () => D.txs.filter(t => t.kind === "merchant" && t.account === CODE || t.kind === "request" && requests[t.account]?.owner === "merchant").sort((a, b) => b.created - a.created);
const myMessages = who => [table("Notifications", ["Date", "Title", "Message"], D.messages.filter(m => !m.to_name || m.to_name === who.name).sort((a, b) => b.at - a.at).slice(0, 30).map(m => [when(m.at), m.title, m.body]))];
const helpDesk = who => [form("Write to support", "support", "Send message", [["message", "How can we help?", "text"]]),
  table("Your messages", ["Date", "Message", "Status", "Reply"], D.support.filter(s => s.phone === who.phone).map(s => [when(s.at), s.message, s.status, s.reply || "—"]))];
const waiting = (who, kind) => D.asks.some(a => a.user_id === who.id && a.kind === kind && a.status === "pending");
const askTable = (who, kind) => table("Your requests", ["Date", "Amount", "Note", "Status", "Administrator"],
  D.asks.filter(a => a.user_id === who.id && a.kind === kind).map(a => [when(a.at), usdText(a.amount), a.note || "—", a.status, a.reply || "—"]));
const suspended = () => [note("Account suspended", "An administrator has paused this account. Write to support from the Support page.")];

function requestTable(kind, title) {
  const list = Object.values(requests).filter(r => r.owner === "merchant" && r.type === kind).sort((a, b) => b.created - a.created);
  const state = r => !r.tx_ref ? "Open" : r.tx_ref === "cancelled" ? "Cancelled" : "Paid";
  return table(title, ["Code", "Created", "Amount", "Note", "Status"], list.map(r => [r.code, when(r.created), moneyText(r.amount, r.currency), r.note || "", state(r)]),
    list.map(r => state(r) === "Open" ? [{label: "Show QR", qr: r.code}, {label: "Copy link", copy: r.code}, {label: "Cancel", action: "cancel_request", body: {code: r.code}, danger: true}] : []));
}

function merchantPages() {
  const pays = payments(), ok = pays.filter(p => p.status === "succeeded");
  const cols = ["Reference", "Date", "Customer", "Amount", "Status"];
  const rows = pays.map(p => [p.ref, when(p.created), p.customer, moneyText(p.amount, p.currency), p.status]);
  const acts = pays.map(p => p.status === "succeeded" ? [{label: "Refund", action: "refund", body: {ref: p.ref}, pin: true, danger: true}] : []);
  const today = ok.filter(p => when(p.created).slice(0, 6) === when(now()).slice(0, 6));
  const customers = {};
  for (const p of ok) (customers[p.phone] = customers[p.phone] || []).push(p);
  const owed = both(store.usd, store.cdf), off = !store.active || shop.status !== "active";
  return {
    "Overview": [...(off ? suspended() : []),
      stats(["Today", totalOf(today)], ["All collections", totalOf(ok)], ["Paid transactions", ok.length], ["Awaiting settlement", owed]),
      {type: "actions", title: "Quick actions", items: [["Show code", "QR codes", "red"], ["Payment link", "Payment links", ""], ["New invoice", "Invoices", ""], ["Get paid out", "Settlements", ""]].map(([label, page, cls]) => ({label, page, cls}))},
      table("Latest payments", cols, rows.slice(0, 8), acts.slice(0, 8))],
    "Payments": [table("Payments", cols, rows, acts)],
    "QR codes": [{type: "qr", title: "Merchant code " + CODE, value: "LIPAPAY-MERCHANT:" + CODE, text: "Display this at checkout. Customers open Scan & Pay in LIPAPay and point the camera here."}],
    "Payment links": [{type: "create", kind: "link"}, requestTable("link", "Payment links")],
    "Invoices": [{type: "create", kind: "invoice"}, requestTable("invoice", "Invoices")],
    "Customers": [table("Customers who paid you", ["Name", "Phone", "Payments", "Total"], Object.entries(customers).map(([p, mine]) => [mine[0].customer, p, mine.length, totalOf(mine)]))],
    "Settlements": [stats(["Awaiting settlement", owed]),
      form("Ask to be paid out", "settle_request", "Request settlement", [["note", "Note (optional)", "text"]], "The administrator sends the money to your bank and records the reference.",
        waiting(shop, "settle") ? "Your request is waiting for the administrator." : store.usd > 0 || store.cdf > 0 ? "" : "Nothing to settle yet."),
      askTable(shop, "settle")],
    "Notifications": myMessages(shop),
    "Support": helpDesk(shop),
    "Settings": [table("Business profile", ["Field", "Value"], [["Name", shop.name], ["Code", CODE], ["Phone", shop.phone]])],
  };
}

function agentPages() {
  const float = outlet.usd, sum = k => usdText(CASH.filter(t => t.kind === k).reduce((s, t) => s + t.amount, 0));
  const customers = {};
  for (const t of CASH) (customers[t.party] = customers[t.party] || []).push(t);
  return {
    "Overview": [...(outlet.status !== "active" ? suspended() : []),
      stats(["Available float", usdText(float)], ["Cash in", sum("cash_in")], ["Cash out", sum("cash_out")], ["Commission to collect", usdText(commission)]),
      {type: "cols", blocks: [{type: "actions", title: "Customer service actions", items: [{label: "+ Cash in", page: "Cash in", cls: "red"}, {label: "− Cash out", page: "Cash out", cls: "black"}]},
        {type: "meter", title: "Float health", value: usdText(float), percent: Math.min(100, Math.floor(float / 2500)), ok: float >= 50000, text: (float >= 50000 ? "Healthy" : "Low") + " · top up below $500"}]},
      table("Recent transactions", TX_COLS, txRows(CASH.slice(0, 8)))],
    "Cash in": [stats(["Available float", usdText(float)]), {type: "cash", direction: "in"}],
    "Cash out": [stats(["Available float", usdText(float)]), {type: "cash", direction: "out"}],
    "Float & liquidity": [stats(["Available float", usdText(float)]),
      form("Ask for more float", "float_request", "Send request", [["amount", "Amount (USD)", "money"], ["note", "Note (optional)", "text"]], "Pay the administrator by cash or bank, then send the request.",
        waiting(outlet, "float") ? "Your request is waiting for the administrator." : ""),
      askTable(outlet, "float")],
    "Commissions": [stats(["To collect", usdText(commission)], ["Earned in total", usdText(CASH.reduce((s, t) => s + Math.floor((t.amount + 50) / 100), 0))]),
      form("Move commission to float", "withdraw_commission", "Move to float", [], "You earn 1% on every cash in and cash out.", commission > 0 ? "" : "Nothing to collect yet."),
      table("By transaction", ["Reference", "Commission"], CASH.map(t => [t.ref, usdText(Math.floor((t.amount + 50) / 100))]))],
    "Transactions": [table("Cash transactions", TX_COLS, txRows(CASH))],
    "Customers": [table("Customers served", ["Name", "Phone", "Visits"], Object.entries(customers).map(([p, mine]) => [mine[0].party_name, p, mine.length]))],
    "Notifications": myMessages(outlet),
    "Support": helpDesk(outlet),
    "Outlet profile": [table("Outlet", ["Field", "Value"], [["Name", outlet.name], ["Phone", outlet.phone]])],
  };
}

const ask = (who, kind, amount, text) => { if (waiting(who, kind)) fail("You already have a request waiting for an answer.");
  D.asks.push({id: Date.now() + Math.random(), user_id: who.id, name: who.name, code: who === shop ? CODE : null, kind, amount, note: String(text || "").trim().slice(0, 80), status: "pending", reply: null, at: now()}) };
const closeAsks = (who, kind, status, reply) => D.asks.filter(a => a.user_id === who.id && a.kind === kind && a.status === "pending").forEach(a => Object.assign(a, {status, reply}));
const BIZ = {
  settle_request(b) { if (store.usd <= 0 && store.cdf <= 0) fail("There is nothing to settle yet."); ask(shop, "settle", store.usd, b.note); audit("City Market asked for a settlement"); return "Settlement requested. You will be notified when it is paid." },
  refund(b) {
    const t = payments().find(p => p.ref === b.ref);
    if (!t || t.status !== "succeeded") fail("This payment cannot be refunded.");
    if (b.pin !== STAFF_PIN) fail("Wrong PIN. The demo PIN for merchants and agents is 4826.");
    const key = t.currency === "CDF" ? "cdf" : "usd";
    if (store[key] < t.amount) fail("This money was already settled to your bank. Refund the customer from there.");
    store[key] -= t.amount; t.status = "refunded";
    const paid = ME.transactions.find(x => x.ref === t.ref);
    if (paid) paid.status = "refunded";
    ME[wallet(t.currency)] += t.amount;
    ME.transactions.unshift({kind: "refund", provider: "lipa", party: shop.phone, party_name: shop.name, amount: t.amount, fee: 0, currency: t.currency, ref: "LP-DEMO" + (ME.transactions.length + 1), created: now(), status: "succeeded", balance_after: ME[wallet(t.currency)]});
    notify("Payment refunded", `${shop.name} returned ${moneyText(t.amount, t.currency)} to you.`, FRANK); audit("Refunded " + t.ref);
    return moneyText(t.amount, t.currency) + " refunded to the customer.";
  },
  cancel_request(b) { const r = requests[b.code]; if (!r || r.tx_ref) fail("This code was already paid or cancelled."); r.tx_ref = "cancelled"; return "Cancelled. That code can no longer be paid." },
  float_request(b) { if (!(b.amount >= 100 && b.amount <= 1000000)) fail("Enter an amount from $1 to $10,000."); ask(outlet, "float", b.amount, b.note); audit(outlet.name + " asked for float"); return "Request sent to the administrator." },
  withdraw_commission() { if (commission <= 0) fail("You have no commission to move yet."); const moved = commission; outlet.usd += moved; commission = 0; audit("Moved commission to float"); return usdText(moved) + " added to your float." },
  support(b, who) { const message = String(b.message || "").trim(); if (message.length < 10 || message.length > 500) fail("Describe what happened in 10 to 500 characters.");
    D.support.unshift({id: Date.now() + Math.random(), at: now(), name: who.name, phone: who.phone, topic: who === shop ? "merchant" : "agent", ref: "", message, status: "open", reply: null}); return "Message sent. The reply will appear here." },
};
const MAY = {merchant: ["settle_request", "refund", "cancel_request", "support"], agent: ["float_request", "withdraw_commission", "support"]};

// what the administrator does reaches the other two
const floatDone = ADMIN.agent_float, settleDone = ADMIN.settle, replyDone = ADMIN.support_reply;
ADMIN.agent_float = b => { floatDone(b); closeAsks(outlet, "float", "approved", b.reference); notify("Float added", `${usdText(b.amount)} was added to your float. Reference ${b.reference}.`, outlet.id) };
ADMIN.settle = b => { settleDone(b); if (b.code === CODE) { closeAsks(shop, "settle", "approved", b.bank_ref); notify("Settlement paid", `Your settlement was sent to your bank. Reference ${b.bank_ref}.`, shop.id) } };
ADMIN.support_reply = b => { replyDone(b); const s = D.support.find(x => x.id === b.id), who = [shop, outlet].find(u => u.phone === s.phone); if (who) notify("Reply from support", s.reply, who.id) };
ADMIN.ask_decide = b => {
  const a = D.asks.find(x => x.id === b.id && x.status === "pending") || fail("This request was already answered.");
  const who = a.user_id === shop.id ? shop : outlet;
  if (b.approve === true) { if (a.kind !== "float") fail("Record the bank transfer to approve a settlement."); ADMIN.agent_float({id: who.id, amount: a.amount, reference: text(b, "note", 4, 40, "Reference")}) }
  else { const reason = text(b, "note", 5, 120, "Reason"); closeAsks(who, a.kind, "rejected", reason); notify("Request not approved", reason, who.id); audit("Declined a request from " + who.name) }
};

// the administrator's own sign-in security
const ADMIN_LOGIN = {pin: STAFF_PIN, password: null};
const ADMIN_ME = {
  confirm(b) { if (b.old !== ADMIN_LOGIN.pin) fail("Wrong PIN."); if (ADMIN_LOGIN.password && b.password !== ADMIN_LOGIN.password) fail(b.password ? "Wrong password." : "Enter your administrator password.") },
  change_pin(b) { this.confirm(b); if (!/^\d{4}$/.test(b.pin) || new Set(b.pin).size === 1) fail("PIN must be 4 digits, not all the same."); if (b.pin !== b.confirm) fail("The two PINs do not match."); ADMIN_LOGIN.pin = b.pin; audit("Changed their PIN"); return "PIN changed. Other devices were signed out." },
  set_password(b) { if (!(String(b.new || "").length >= 8 && b.new.length <= 64) || b.new !== b.confirm) fail("Use at least 8 characters, typed the same twice."); this.confirm(b); ADMIN_LOGIN.password = b.new; audit("Set their password"); return "Password saved. You will need it with your PIN at the next sign-in." },
  remove_password(b) { this.confirm(b); ADMIN_LOGIN.password = null; audit("Removed their password"); return "Password removed. Sign-in uses your PIN only." },
  signout_others() { return "Signed out everywhere else." },
};
routes.portal = (b, role) => {
  sync();
  if (role === "admin") return {...SNAPSHOT.admin, security: {password: Boolean(ADMIN_LOGIN.password), sessions: 1, phone: "+243990000001", owner: true}};
  const who = role === "merchant" ? shop : outlet;
  return {name: who.name, role, pages: role === "merchant" ? merchantPages() : agentPages()};
};
routes["portal/do"] = (b, role) => {
  sync();
  if (role === "admin") { if (!["change_pin", "set_password", "remove_password", "signout_others"].includes(b.action)) fail("You cannot do that."); return {message: ADMIN_ME[b.action](b)} }
  if (!MAY[role]?.includes(b.action)) fail("You cannot do that.");
  if (b.action !== "support" && (role === "merchant" ? !store.active || shop.status !== "active" : outlet.status !== "active")) fail("This account is suspended. Contact support.");
  return {message: BIZ[b.action](b, role === "merchant" ? shop : outlet)};
};
routes.request = (b, role) => {
  need("request");
  const currency = b.currency || "USD"; check(b.amount, currency);
  const code = "R" + Array.from({length: 8}, () => "0123456789ABCDEF"[Math.random() * 16 | 0]).join("");
  requests[code] = {code, type: b.type, amount: b.amount, currency, note: String(b.note || "").trim().slice(0, 80), created: now(), owner: role === "merchant" ? "merchant" : "me", tx_ref: null};
  return {code, amount: b.amount, type: b.type, currency};
};
routes["agent/cash"] = (b, role) => {
  if (role !== "agent") fail("Agents only.");
  if (outlet.status !== "active") fail("This outlet is suspended.");
  if (!(b.amount >= 100 && b.amount <= 100000)) fail("Enter an amount from $1.00 to $1,000.00.");
  sync();
  const number = phone(b.phone), customer = D.customers.find(c => c.phone === number) || fail("No customer wallet uses that number.");
  const mine = number === ME.phone, into = b.direction === "in";
  if (b.pin !== (into ? STAFF_PIN : mine ? ME.pin : "2580")) fail(into ? "Wrong agent PIN." : "Wrong customer PIN.");
  if (into && outlet.usd < b.amount) fail("Not enough float for this cash in.");
  if (!into && (mine ? ME.balance : customer.usd) < b.amount) fail("The customer does not have enough money.");
  const sign = into ? 1 : -1, ref = "LP-CASH" + (CASH.length + 1), kind = "cash_" + b.direction, name = mine ? ME.name : customer.name;
  outlet.usd -= sign * b.amount; commission += Math.floor((b.amount + 50) / 100);
  if (mine) { ME.balance += sign * b.amount; ME.transactions.unshift({mirror: true, ref: ref + "C", kind, provider: "agent", party: outlet.phone, party_name: outlet.name, amount: b.amount, fee: 0, currency: "USD", status: "succeeded", created: now(), balance_after: ME.balance}) }
  else customer.usd += sign * b.amount;
  const t = {ref, kind, party: number, party_name: name, amount: b.amount, currency: "USD", status: "succeeded", created: now()};
  CASH.unshift(t);
  D.txs.unshift({ref, created: t.created, customer: outlet.name, phone: outlet.phone, party: name, account: number, kind, provider: "agent", amount: b.amount, fee: 0, currency: "USD", status: "succeeded"});
  notify(into ? "Cash added" : "Cash withdrawn", `${usdText(b.amount)} ${into ? "was added to" : "was taken from"} your wallet at ${outlet.name}.`, customer.id);
  audit(`Cash ${b.direction} ${usdText(b.amount)} for ${number}`);
  return t;
};
