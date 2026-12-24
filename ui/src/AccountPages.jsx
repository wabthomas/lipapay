import {useEffect, useState, useRef} from "react";
import Dock from "./Dock.jsx";
import {ShieldAlert, BadgeCheck, Bell, BookOpen, Calendar, Camera, Check, Clock, Copy, FileText, Fingerprint, Gauge, Globe, History, Info, KeyRound, Languages, LifeBuoy, Lock, LogOut, Percent,
  RefreshCw, Search, ShieldCheck, Smartphone, Star, Sun, Tag, Trash2, User, Hash, Wallet, X} from "lucide-react";
import {api, customerToken, go, setSignedOut} from "./lib.js";
import {t, lang, setLang} from "./i18n.js";
import {Field, Form, NetworkInput, Row, Title} from "./ui.jsx";
import {LOGOS} from "./logos.js";
import {detectNetwork} from "./network.js";
import {themeMode, setTheme} from "./theme.js";
import {ZONES, zone, zoneName, setZone} from "./zone.js";
import {notifyPrefs} from "./notify.js";
import {NotificationSettings, Sheet} from "./wallet.jsx";
import "./settings.css";

export const APP_VERSION = "1.0.0 (Build 1)";
const act = (action, body = {}) => api("account", {action, ...body});
const THEMES = [["light", "Light"], ["dark", "Dark"], ["system", "Same as phone"]];
const usdLimit = c => c === null ? t("No personal limit") : `$${(c / 100).toLocaleString("en-US")}`;

// tells the server what this sign-in is running on, for the Devices page
export function deviceName() {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone / iPad" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Computer";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox/.test(ua) ? "Firefox" : /Chrome/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "App";
  return `${os} · ${browser}`;
}

export function SettingsPage({me, flow, refresh}) {
  const [query, setQuery] = useState(null), [sheet, setSheet] = useState(""), [note, setNote] = useState("");
  const photo = useRef(null);
  const a = me.account, verified = me.kyc.status === "verified";
  const kyc = {verified: "Verified", pending: "Under review", rejected: "Not approved", none: "Not verified"}[me.kyc.status];
  const off = <span className="switch" role="switch" aria-checked="false" aria-disabled="true" />;
  // [page or action, title, line under it, icon, extra row props]
  const groups = [
    ["Account Settings", [["account", "Personal Information", t("Edit Profile"), User], ["verify", "Verification Status", t(kyc), ShieldCheck, verified ? {noteClass: "green"} : {}],
      ["payments", "Payment Methods", t("Link wallets for deposits & withdrawals"), Wallet], ["devices", "Devices", t("Manage trusted devices"), Smartphone], ["limits", "Transaction Limits", t("View and manage spending limits"), Gauge]]],
    ["App Settings", [["alerts", "Notifications", notifyPrefs().mute ? t("Muted") : t("Sound and vibration"), Bell], ["lang", "Language", lang() === "fr" ? "Français" : "English", Languages],
      ["theme", "Theme", t(THEMES.find(x => x[0] === themeMode())[1]), Sun], ["timezone", "Timezone", t(ZONES.find(x => x[0] === zoneName())[1]), Clock], ["purge", "Purge Cache", t("Reload fresh data from server"), RefreshCw, {chevron: false, tone: "amber"}]]],
    ["Security", [["pin", "Change PIN Code", t("Update your 4-digit PIN"), Hash], ["password", "Change Password", t(a.password ? "Update your account password" : "Not set yet"), Lock],
      ["twofa", "Two-Factor Authentication", t(a.twofa ? "Enabled" : "Off"), ShieldCheck, a.twofa ? {noteClass: "green"} : {}], ["passkeys", "Passkeys", t("Passwordless sign-in") + " · " + t("Coming soon"), KeyRound],
      ["biometric", "Biometric Authentication", t("Fingerprint or face ID") + " · " + t("Coming soon"), Fingerprint, {disabled: true, end: off}],
      ["screenshots", "Allow Screenshots", t("Blocking them is coming to the phone app"), Camera, {disabled: true, end: <span className="switch" role="switch" aria-checked="true" aria-disabled="true" />}]]],
    ["More", [["history", "History", "", History], ["offers", "Offers", "", Tag], ["tariffs", "Fees & tariffs", "", Percent], ["guide", "How to use LIPAPay", "", BookOpen], ["help", "Help and support", "", LifeBuoy],
      ["terms", "Terms and conditions", "", FileText], ["about", "About us", "", Info], ["rating", "Ratings", "", Star]]],
    ["Danger Zone", [["delete", "Delete Account", t("Permanently delete your account"), Trash2]]],
  ];
  const plain = text => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), wanted = plain((query || "").trim());
  const shown = groups.map(([name, rows]) => [name, rows.filter(([, title]) => plain(title + " " + t(title)).includes(wanted))]).filter(([, rows]) => rows.length);

  const open = async key => {
    if (key !== "purge") return go(key);
    try { for (const k of await window.caches?.keys() || []) await window.caches.delete(k) } catch {}
    refresh(); setNote("Fresh data loaded.");
  };
  const signOut = async () => { await api("logout", {}).catch(() => {}); customerToken.set(null); setSignedOut(true); flow.draft = {}; flow.quote = flow.receipt = null; go("login") };
  const copy = async () => { try { await navigator.clipboard.writeText(a.client_id); setNote("Client ID copied.") } catch { setNote("Copying is not available here.") } };

  return (
    <>
      <Title as="h2" extra={<Dock photo={photo}>{me.photo ? <img src={me.photo} alt="" /> : <User size={20} />}</Dock>} end={<div className={"searchwrap" + (query !== null ? " open" : "")}>
        <input className="search" type="search" aria-label={t("Search")} placeholder={t("Search")} value={query || ""} tabIndex={query === null ? -1 : 0} aria-hidden={query === null}
          onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === "Escape") setQuery(null) }} />
        <button type="button" className="searchbtn" aria-label={t("Search")} aria-expanded={query !== null} onClick={() => setQuery(query === null ? "" : null)}>{query === null ? <Search size={19} /> : <X size={19} />}</button>
      </div>}>{t("Settings")}</Title>
      <div className="card idcard">
        <div className="idleft">
          <button type="button" className="idphoto" aria-label={t("Change photo")} onClick={() => go("account")}>
            <i ref={photo}>{me.photo ? <img src={me.photo} alt="" /> : <User size={32} />}</i></button>
          <button type="button" className={"kycpill " + me.kyc.status} data-kyc={me.kyc.status} onClick={() => open("verify")}>
            {verified ? <BadgeCheck size={14} /> : me.kyc.status === "pending" ? <Clock size={14} /> : <ShieldAlert size={14} />}{t(kyc)}</button>
          {!me.photo && <small aria-hidden="true">{t("Tap to upload")}</small>}
        </div>
        <div>
          <h3>{me.name}{verified && <BadgeCheck size={18} className="tick-ok" aria-hidden="true" />}</h3>
          <p><Fingerprint size={14} />{t("Client ID")}: <b>{a.client_id}</b><button type="button" className="copyid" aria-label={t("Copy")} onClick={copy}><Copy size={14} /></button></p>
          <p><User size={14} /><b>{t("Individual Account")}</b></p>
          <p><Calendar size={14} />{t("Member since")} <b>{new Date(a.since * 1000).getFullYear()}</b></p>
        </div>
      </div>
      {note && <p className="note" role="status">{t(note)}</p>}
      {!shown.length && <p className="sub center">{t("Nothing found.")}</p>}
      {shown.map(([name, rows]) => <section key={name} className={"setgroup" + (name === "Danger Zone" ? " danger" : "")}>
        <h4>{t(name)}</h4>
        <div>{rows.map(([key, title, line, Icon, extra = {}]) => <Row key={key} icon={Icon} title={t(title)} note={line || undefined} data-item={key} chevron={false} onClick={() => open(key)} {...extra} />)}</div>
      </section>)}
      <button type="button" className="btn disconnect" data-disconnect="" onClick={() => setSheet("out")}><LogOut size={18} />{t("Sign Out")}</button>
      <p className="hint center">{t("Version")} {APP_VERSION}</p>
      {sheet === "out" && <Sheet title={t("Sign Out")} onClose={() => setSheet("")}>
        <p className="sub">{t("You will need your number and PIN to sign in again.")}</p>
        <div className="confirmbtns"><button type="button" className="btn" data-confirm="" onClick={signOut}>{t("Yes, sign out")}</button></div>
      </Sheet>}
    </>
  );
}

const Choices = ({options, value, pick}) => <div className="setgroup"><div role="radiogroup">{options.map(([k, name]) =>
  <button key={k} type="button" role="radio" aria-checked={value === k} className="card row" data-choice={k} onClick={() => pick(k)}><span className="grow">{t(name)}</span>{value === k && <Check size={18} />}</button>)}</div></div>;
const Done = ({text}) => text ? <p className="note" role="status">{t(text)}</p> : null;
const Pin = ({name = "pin", label = "Security PIN"}) => <Field label={label} name={name} className="pin" type="password" inputMode="numeric" maxLength={4} autoComplete="off" />;

export function LanguagePage({refresh}) {
  return <><Title>{t("Language")}</Title><Choices options={[["en", "English"], ["fr", "Français"]]} value={lang()} pick={code => { setLang(code); refresh() }} /></>;
}
export function ThemePage() {
  const [mode, setMode] = useState(themeMode());
  return <><Title>{t("Theme")}</Title><Choices options={THEMES} value={mode} pick={m => { setTheme(m); setMode(m) }} /></>;
}
export function TimezonePage() {
  const [z, set] = useState(zoneName());
  return <><Title sub={t("Dates and times in the app are shown in this timezone.")}>{t("Timezone")}</Title><Choices options={ZONES} value={z} pick={v => { setZone(v); set(v) }} />
    <p className="hint center">{t("Now")}: {new Date().toLocaleTimeString("en-GB", {timeZone: zone(), hour: "2-digit", minute: "2-digit"})}</p></>;
}
export function AlertsPage() {
  return <><Title sub={t("Sound and vibration while the app is open.")}>{t("Notifications")}</Title><NotificationSettings />
    <p className="hint">{t("Push notifications when the app is closed are not available yet.")}</p></>;
}

export function PaymentsPage({me, refresh}) {
  const [number, setNumber] = useState(""), [error, setError] = useState("");
  const change = async (action, body) => { setError(""); try { await act(action, body); setNumber(""); refresh(); return true } catch (e) { setError(e.message); return false } };
  return (
    <>
      <Title sub={t("Link mobile money numbers to pick them quickly when you deposit.")}>{t("Payment Methods")}</Title>
      {me.account.linked.map(x => { const net = detectNetwork(x.phone); return <div className="card linkrow" key={x.id} data-linked={x.phone}>
        {net ? <img src={LOGOS[net]} alt={net} /> : <Wallet size={24} />}<b>{x.phone}</b>
        <button type="button" className="link" onClick={() => change("link_remove", {id: x.id})}>{t("Remove")}</button></div> })}
      {!me.account.linked.length && <p className="sub">{t("No linked numbers yet.")}</p>}
      <Form label={t("Link number")} onSubmit={() => change("link_add", {phone: number})}>
        <label htmlFor="link">{t("Mobile money number")}</label>
        <NetworkInput number={number}><input id="link" type="tel" inputMode="tel" placeholder="0XX XXX XXXX" value={number} onChange={e => setNumber(e.target.value)} /></NetworkInput>
      </Form>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="hint">{t("Each deposit is still approved on that phone. Bank cards are coming soon.")}</p>
    </>
  );
}

export function DevicesPage() {
  const [list, setList] = useState(null), [error, setError] = useState("");
  const load = async (action = "devices", body) => { try { setList((await act(action, body)).devices) } catch (e) { setError(e.message) } };
  useEffect(() => { (async () => { await act("device_name", {name: deviceName()}).catch(() => {}); load() })() }, []);
  return (
    <>
      <Title sub={t("Where your account is signed in now.")}>{t("Devices")}</Title>
      {list?.map(d => <div className="card linkrow" key={d.id} data-device={d.id}><Smartphone size={22} />
        <b>{d.name}<small>{d.current ? t("This device") : new Date(d.seen * 1000).toLocaleString("en-GB", {timeZone: zone(), day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"})}</small></b>
        {!d.current && <button type="button" className="link" onClick={() => load("device_remove", {id: d.id})}>{t("Sign out")}</button>}</div>)}
      {list?.length > 1 && <button type="button" className="btn alt" onClick={() => load("device_remove", {id: null})}>{t("Sign out all other devices")}</button>}
      {list?.length === 1 && <p className="hint">{t("No other device is signed in.")}</p>}
      {error && <p className="error">{error}</p>}
    </>
  );
}

export function LimitsPage({me, refresh}) {
  const [done, setDone] = useState(""), [cents, setCents] = useState(me.account.own_limit);
  const unverified = me.kyc.status !== "verified";
  return (
    <>
      <Title sub={t("View and manage spending limits")}>{t("Transaction Limits")}</Title>
      <div className="card"><dl>
        <dt>{t("Per payment")}</dt><dd>$1,000</dd>
        <dt>{t("Daily limit for your identity status")}</dt><dd>{unverified ? usdLimit(me.kyc.limit) : t("No daily limit")}</dd>
        <dt>{t("Paid in the last 24 hours")}</dt><dd>${(me.kyc.spent / 100).toFixed(2)}</dd>
        <dt>{t("Your own daily limit")}</dt><dd>{usdLimit(me.account.own_limit)}</dd>
      </dl></div>
      {unverified && <button type="button" className="btn alt" onClick={() => go("verify")}>{t("Verify your identity")}</button>}
      <h3>{t("Set your own daily limit")}</h3>
      <div className="limitpick">{[null, 5000, 10000, 50000, 100000].map(c => <button key={String(c)} type="button" data-limit={String(c)} aria-pressed={cents === c} onClick={() => { setCents(c); setDone("") }}>{c === null ? t("None") : usdLimit(c)}</button>)}</div>
      <Form label={t("Save limit")} onSubmit={async f => { await act("limit", {cents, pin: f.pin}); refresh(); setDone("Limit saved.") }}><Pin /></Form>
      <Done text={done} />
    </>
  );
}

export function PinPage() {
  const [done, setDone] = useState(""), [round, setRound] = useState(0);
  return <><Title sub={t("Other devices are signed out when you change it.")}>{t("Change PIN Code")}</Title>
    <Form key={round} label={t("Change PIN")} onSubmit={async f => { setDone(""); await act("change_pin", f); setDone("Your PIN was changed."); setRound(round + 1) }}>
      <Pin name="old" label={t("Current PIN")} /><Pin name="pin" label={t("New PIN")} /><Pin name="confirm" label={t("Repeat new PIN")} />
    </Form><Done text={done} /></>;
}

const Secret = ({name, label}) => <Field label={label} name={name} type="password" autoComplete="off" maxLength={64} />;

export function PasswordPage({me, refresh}) {
  const [done, setDone] = useState(""), [round, setRound] = useState(0);
  return <><Title sub={t("Your password is asked, with your PIN, to turn off two-factor sign-in or delete your account.")}>{t("Change Password")}</Title>
    <Form key={round} label={t(me.account.password ? "Change password" : "Set password")} onSubmit={async f => { setDone(""); await act("password", f); refresh(); setDone("Password saved."); setRound(round + 1) }}>
      {me.account.password && <Secret name="password" label={t("Current password")} />}
      <Secret name="new" label={t("New password (8 characters or more)")} /><Secret name="confirm" label={t("Repeat new password")} /><Pin />
    </Form><Done text={done} /></>;
}

export function TwoFactorPage({me, refresh}) {
  const on = me.account.twofa, [done, setDone] = useState("");
  return <><Title sub={t("Signing in asks for your PIN and then a code sent to your number.")}>{t("Two-Factor Authentication")}</Title>
    <div className="card linkrow"><ShieldCheck size={22} /><b>{t(on ? "Enabled" : "Off")}</b></div>
    <Form key={String(on)} label={t(on ? "Turn off" : "Turn on")} onSubmit={async f => { await act("twofa", {...f, on: !on}); refresh(); setDone(on ? "Two-factor sign-in is off." : "Two-factor sign-in is on.") }}>
      <Pin />{on && me.account.password && <Secret name="password" label={t("Password")} />}
    </Form><Done text={done} /><p className="hint">{t("Demo: no SMS is sent. The code is shown on the sign-in screen.")}</p></>;
}

export function PasskeysPage() {
  return <><Title sub={t("Passwordless sign-in")}>{t("Passkeys")}</Title>
    <div className="card center"><KeyRound size={34} /><h3>{t("Coming soon")}</h3><p className="sub">{t("Passkeys are not available yet. Keep using your PIN, and turn on two-factor sign-in for extra safety.")}</p></div>
    <button type="button" className="btn alt" onClick={() => go("twofa")}>{t("Two-Factor Authentication")}</button></>;
}

export function DeletePage({me, flow}) {
  return <><Title sub={t("This cannot be undone.")}>{t("Delete Account")}</Title>
    <div className="card"><p className="sub">{t("Both accounts must be empty, with no pending payment or open case. Your personal extras are removed; payment records are kept as financial rules require.")}</p>
      <dl><dt>{t("USD account")}</dt><dd>${(me.balance / 100).toFixed(2)}</dd><dt>{t("CDF account")}</dt><dd>{me.balance_cdf.toLocaleString("en-US")} CDF</dd></dl></div>
    <Form label={t("Delete my account")} onSubmit={async f => { await act("delete", f); customerToken.set(null); setSignedOut(true); flow.draft = {}; go("login") }}>
      <Pin />{me.account.password && <Secret name="password" label={t("Password")} />}
    </Form></>;
}
