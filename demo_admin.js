// The offline demo's copy of admin.py: the same actions on the records held in the browser.
const D = SNAPSHOT.admin.data;
const now = () => Date.now() / 1000;
const OWNER = {name: "Operations Admin", phone: "+243990000001", role: "admin", title: null, status: "active"};
const audit = (action, by = OWNER) => D.audit.unshift({id: Date.now() + Math.random(), at: now(), name: by.name, phone: by.phone, role: by.role || "admin", title: by.title ?? null, status: by.status || "active", action});
const notify = (title, body, id) => { const m = {id: Date.now() + Math.random(), title, body, created: now()}; if (!id || id === FRANK) ME.messages = [m, ...(ME.messages || [])];
  D.messages.unshift({id: m.id, at: m.created, title, body, to_name: id ? account(id).name : null}) };
const FRANK = D.customers[0].id;
const text = (b, k, low, high, label) => { const v = String(b[k] || "").trim(); return v.length >= low && v.length <= high ? v : fail(`${label}: enter ${low} to ${high} characters.`) };
const account = id => D.customers.find(c => c.id === id) || D.agents.find(c => c.id === id) || D.staff.find(c => c.id === id) || fail("Unknown account.");
const merchant = code => D.merchants.find(m => m.code === code) || fail("Unknown merchant.");
const block = (page, type) => SNAPSHOT.admin.pages[page].find(x => x.type === type);
const publish = () => ME.offers = D.offers.filter(o => o.active && merchant(o.merchant).active);
const setOff = (id, active) => { ME.off = ME.off.filter(x => x !== id).concat(active ? [] : [id]); const s = block("Payment services", "services").items.find(s => s.id === id); if (s) s.active = active };
// bring in what the customer app has done since the demo opened
function sync() {
  for (const t of [...ME.transactions].reverse()) {
    if (["topup", "received"].includes(t.kind) || t.sample || t.mirror) continue;
    const old = D.txs.find(x => x.ref === t.ref);
    if (old) old.status = t.status;
    else D.txs.unshift({ref: t.ref, created: t.created, customer: ME.name, phone: ME.phone, party: t.party_name, account: t.party, kind: t.kind, provider: t.provider, amount: t.amount, fee: t.fee || 0, currency: t.currency, status: t.status});
  }
  Object.assign(D.customers[0], {name: ME.name, email: ME.email, usd: ME.balance, cdf: ME.balance_cdf, kyc: ME.kyc.status});
  for (const r of [...(ME.reports || [])].reverse()) if (!D.support.some(s => s.id === r.id)) D.support.unshift({...r, at: r.created, name: ME.name, phone: ME.phone, status: "open", reply: null});
  if (ME.ratings?.mine) D.ratings = [{at: now(), name: ME.name, ...ME.ratings.mine}, ...D.ratings.filter(r => r.name !== ME.name)];
}
const member = id => { const u = account(id); return u.role === "admin" && u.perms ? u : fail("The owner account cannot be changed.") };
const newPin = p => { if (!/^\d{4}$/.test(p) || new Set(p).size === 1) fail("PIN must be 4 digits, not all the same.") };
const ADMIN = {
  account_status(b) {
    const u = account(b.id); if (u.role === "admin" && !u.perms) fail("The owner account cannot be changed.");
    u.status = b.status; if (b.id === FRANK) ME.status = b.status;
    if (D.customers.includes(u) && b.status !== "blocked") notify(b.status === "frozen" ? "Payments paused" : "Your account is active", b.status === "frozen" ? "Payments from your account are paused. Contact support." : "You can use your account again.", b.id);
    audit(`Account ${b.status}: ${u.name}`);
  },
  unlock(b) { account(b.id).locked = false; audit("PIN lock cleared: " + account(b.id).name) },
  message(b) { const title = text(b, "title", 3, 60, "Title"), body = text(b, "body", 5, 400, "Message"); notify(title, body, b.id); audit("Message sent: " + title) },
  support_reply(b) { const s = D.support.find(x => x.id === b.id), reply = text(b, "reply", 2, 400, "Reply"); Object.assign(s, {reply, status: "answered"}); if (s.phone === ME.phone) notify("Reply from support", reply, FRANK); audit("Replied to a support message") },
  support_status(b) { D.support.find(x => x.id === b.id).status = b.status; audit("Support message " + b.status) },
  kyc_revoke(b) { const reason = text(b, "reason", 5, 200, "Reason"), c = account(b.id); if (c.kyc !== "verified") fail("This customer is not verified.");
    c.kyc = "rejected"; if (b.id === FRANK) ME.kyc = {...ME.kyc, status: "rejected", reason, at: now()};
    for (const k of block("KYC verification", "kyc").items) if (k.id === b.id) Object.assign(k, {status: "rejected", reason}); audit("Identity verification removed: " + c.name) },
  merchant_status(b) { const m = merchant(b.code); m.active = b.active; ME.merchantsOff = D.merchants.filter(x => !x.active).map(x => x.code); publish(); audit(`Merchant ${b.active ? "activated" : "suspended"}: ${m.name}`) },
  settle(b) { const m = merchant(b.code), bank_ref = text(b, "bank_ref", 4, 40, "Bank reference"); if (m.usd <= 0 && m.cdf <= 0) fail("There is nothing to settle.");
    D.settlements.unshift({id: Date.now(), at: now(), code: m.code, usd: m.usd, cdf: m.cdf, bank_ref, who: "Operations Admin"}); m.usd = m.cdf = 0; audit(`Settled ${m.name} (${bank_ref})`) },
  agent_float(b) { const a = account(b.id), reference = text(b, "reference", 4, 40, "Reference"); if (!(b.amount >= 100 && b.amount <= 1000000)) fail("Enter an amount from $1 to $10,000."); a.usd += b.amount; audit(`Added float to ${a.name} (${reference})`) },
  fees(b) { const f = {mobile_bp: b.mobile_bp, mobile_min: b.mobile_min, bill_flat: b.bill_flat, airtime_bp: b.airtime_bp}; if (!Object.values(f).every(v => Number.isInteger(v) && v >= 0 && v <= 1000)) fail("Percentages can be 0 to 10%, fixed fees $0 to $10.");
    if (JSON.stringify(f) !== JSON.stringify(D.fees)) { D.fees = f; ME.fees = f; notify("Fees have changed", "See Fees & tariffs for the new prices."); audit("Changed the fee schedule") } },
  offer_save(b) { merchant(b.merchant); const o = {merchant: b.merchant, title: text(b, "title", 5, 60, "Offer"), detail: text(b, "detail", 5, 120, "Details")};
    if (b.id) Object.assign(D.offers.find(x => x.id === b.id), o); else D.offers.push({...o, id: Date.now(), active: 1}); publish(); audit("Saved offer: " + o.title) },
  offer_toggle(b) { D.offers.find(x => x.id === b.id).active = b.active ? 1 : 0; publish(); audit(b.active ? "Offer published" : "Offer paused") },
  offer_delete(b) { D.offers = D.offers.filter(x => x.id !== b.id); publish(); audit("Offer deleted") },
  services_all(b) { for (const s of block("Payment services", "services").items) setOff(s.id, b.active); notify(b.active ? "Payments are available again" : "Payments are paused", b.active ? "You can use all services again." : "We have paused payments for now."); audit(b.active ? "Resumed all services" : "Paused all services") },
  staff_add(b) { const name = text(b, "name", 2, 60, "Name"); newPin(b.pin); const number = phone(b.phone);
    if (!b.perms?.length) fail("Choose at least one section."); if ([...D.staff, ...D.customers].some(u => u.phone === number)) fail("This number already has an account.");
    D.staff.push({id: Date.now(), name, phone: number, role: "admin", perms: b.perms, title: String(b.title || "").trim().slice(0, 40), status: "active", usd: 0, cdf: 0, locked: false, devices: 0, seen: null, activity: []}); audit("Added staff account: " + name) },
  staff_update(b) { const u = member(b.id); if (!b.perms?.length) fail("Choose at least one section."); Object.assign(u, {perms: b.perms, title: String(b.title || "").trim().slice(0, 40)}); audit("Changed the access of " + u.name) },
  staff_pin(b) { const u = member(b.id); newPin(b.pin); u.devices = 0; audit("Set a new PIN for " + u.name) },
  staff_signout(b) { const u = member(b.id); u.devices = 0; audit("Signed out " + u.name) },
  integration_save(b) {
    const names = {whatsapp: "WhatsApp", pawapay: "PawaPay", google_cloud: "Google Cloud"};
    const key = b.provider; if (!names[key]) fail("Unknown integration.");
    D.integrations = D.integrations || {};
    const prev = D.integrations[key] || {fields: {}, secrets: {}};
    const secrets = {...prev.secrets};
    for (const [k, v] of Object.entries(b.secrets || {})) {
      const s = String(v || "").trim();
      if (s) secrets[k] = {configured: true, preview: s.length >= 8 ? "••••" + s.slice(-4) : "••••"};
    }
    const fields = {...prev.fields, ...(b.fields || {})};
    const configured = Object.values(secrets).some(x => x?.configured) || Object.values(fields).some(Boolean);
    D.integrations[key] = {enabled: Boolean(b.enabled), configured, updated: now(), fields, secrets, ...(key === "pawapay" ? {mode: b.mode || "sandbox"} : {})};
    audit(`Updated ${names[key]} API settings`);
    return {message: `${names[key]} API settings saved.`, integrations: D.integrations};
  },
  integration_clear(b) {
    const names = {whatsapp: "WhatsApp", pawapay: "PawaPay", google_cloud: "Google Cloud"};
    const key = b.provider; if (!names[key]) fail("Unknown integration.");
    if (D.integrations) delete D.integrations[key];
    audit(`Cleared ${names[key]} API settings`);
    return {message: `${names[key]} API settings cleared.`, integrations: D.integrations || {}};
  },
};
