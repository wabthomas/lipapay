// The offline demo's copy of account.py.
ME.pin = "1234";
const needPin = p => { if (p !== ME.pin) fail("Wrong PIN.") };
const needSecrets = b => { needPin(b.pin); if (ME.secret && b.password !== ME.secret) fail("Wrong password.") };
const four = p => { if (!/^\d{4}$/.test(p) || new Set(p).size === 1) fail("PIN must be 4 digits, not all the same.") };
const device = {id: "this-device", name: "This browser", seen: Date.now() / 1000, current: true};
const MINE = {
  link_add(b) { const p = phone(b.phone), list = ME.account.linked; if (list.length >= 4) fail("You can link up to 4 numbers."); if (list.some(x => x.phone === p)) fail("That number is already linked."); list.push({id: Date.now(), phone: p}) },
  link_remove(b) { ME.account.linked = ME.account.linked.filter(x => x.id !== b.id) },
  devices: () => ({devices: [device]}),
  device_name(b) { device.name = String(b.name).slice(0, 60) },
  device_remove: () => ({devices: [device]}),
  limit(b) { needPin(b.pin); ME.account.own_limit = b.cents },
  change_pin(b) { needPin(b.old); four(b.pin); if (b.pin !== b.confirm) fail("The two PINs do not match."); ME.pin = b.pin },
  password(b) { if (String(b.new || "").length < 8 || b.new !== b.confirm) fail("Use at least 8 characters, typed the same twice."); needSecrets(b); ME.secret = b.new; ME.account.password = true },
  twofa(b) { if (b.on) needPin(b.pin); else needSecrets(b); ME.account.twofa = b.on },
  delete(b) { needSecrets(b); if (ME.balance || ME.balance_cdf) fail("Empty both accounts before deleting your account."); ME.deleted = true },
};
let loginCode = "";
function demoLogin(b) {
  if (phone(b.phone) === "+243990000001") {
    if (b.pin !== ADMIN_LOGIN.pin) fail("Wrong number or PIN.");
    if (ADMIN_LOGIN.password && b.password !== ADMIN_LOGIN.password) fail(b.password ? "Wrong password." : "Enter your administrator password.");
    return {token: "admin"};
  }
  if (ME.deleted || b.pin !== ME.pin || phone(b.phone) !== ME.phone) fail("Wrong number or PIN. The demo number is 999 228 985.");
  if (ME.account.twofa) {
    if (!b.code) { loginCode = String(Math.floor(100000 + Math.random() * 900000)); return {code_needed: true, demo_code: loginCode} }
    if (b.code !== loginCode) fail("Incorrect code. Check it and try again.");
  }
  return {token: "customer"};
}
