import CaseDesk from "./CaseDesk.jsx";
import {QrSvg} from "./QrCard.jsx";
import {useEffect, useRef, useState} from "react";
import {Bell, ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Banknote, BarChart3, Building2, ChevronDown, Code, Coins, DollarSign, Droplets, Eye, FileText, GraduationCap, Headphones, IdCard, Landmark, LayoutDashboard, Link2, LogOut, Pencil, X,
  CircleCheck, LayoutGrid, List, Megaphone, PanelLeftClose, PanelLeftOpen, Pause, Play, Percent, QrCode, ScrollText, Search, Settings, ShieldAlert, Smartphone, Store, ToggleRight, Tv, UserCog, Users, Wallet, MessageSquare, Star, Zap} from "lucide-react";
import {api, cents, newKey, offline, portalKind, portalToken, usd} from "./lib.js";
import {LOGOS} from "./logos.js";
import {Back, Field, Form, Logo} from "./ui.jsx";
import AdminPage from "./Admin.jsx";
import Alarm from "./Alarm.jsx";
import LiveReview from "./LiveReview.jsx";
import PasswordPrompt from "./PasswordPrompt.jsx";
import {adminAlerts} from "./alerts.js";

const ICONS = {"Overview": LayoutDashboard, "Payment services": ToggleRight, "Support messages": MessageSquare, "Ratings": Star, "System messages": Megaphone, "Customers": Users, "KYC verification": IdCard, "Wallet management": Wallet, "Transactions": ArrowLeftRight, "Transfers & payouts": Banknote,
  "Merchants": Store, "Agents": UserCog, "Payment providers": Smartphone, "Settlements": Building2, "Fees & tariffs": Percent, "Exchange rates": DollarSign, "Offers & campaigns": Megaphone,
  "Fraud & disputes": ShieldAlert, "Reports & analytics": BarChart3, "Staff & permissions": UserCog, "Audit logs": ScrollText, "System settings": Settings, "Payments": ArrowLeftRight,
  "QR codes": QrCode, "Payment links": Link2, "Invoices": FileText, "Team & access": Users, "Developer API": Code, "Settings": Settings, "Cash in": ArrowDownToLine, "Cash out": ArrowUpFromLine,
  "Float & liquidity": Wallet, "Notifications": Bell, "Commissions": Coins, "Outlet profile": Store, "Support": Headphones};
// admin sidebar: standalone entries first, then collapsible groups (submenus)
const NAV_TOP = ["Overview", "Notifications"];
const NAV_GROUPS = [
  ["Operations", ["Transactions", "Transfers & payouts", "Settlements", "Payment providers"]],
  ["People", ["Customers", "Merchants", "Agents"]],
  ["Risk & oversight", ["Fraud & disputes", "KYC verification", "Wallet management", "Reports & analytics", "Audit logs"]],
  ["Payments setup", ["Payment services", "Fees & tariffs", "Exchange rates", "Offers & campaigns"]],
  ["Communication", ["Support messages", "System messages", "Ratings"]],
  ["System", ["Staff & permissions", "System settings"]],
];
const navGroupOf = n => (NAV_GROUPS.find(([, items]) => items.includes(n)) || [])[0] || null;

const profInitials = name => String(name || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";

function ProfileMenu({name, role, security, onSignOut, onEdit}) {
  const [open, setOpen] = useState(false), [view, setView] = useState(false);
  const ref = useRef(null), btnRef = useRef(null);
  const roleLabel = security?.owner ? "Owner" : role === "admin" ? "Staff" : role[0].toUpperCase() + role.slice(1);
  useEffect(() => {
    if (!open && !view) return;
    const onDoc = e => { if (open && ref.current && !ref.current.contains(e.target)) setOpen(false) };
    const onKey = e => { if (e.key === "Escape") { setOpen(false); setView(false); btnRef.current?.focus() } };
    document.addEventListener("mousedown", onDoc); document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey) };
  }, [open, view]);
  const rows = [["Name", name], ["Role", roleLabel], ...(security?.phone ? [["Sign-in number", security.phone]] : []),
    ...(security ? [["Access", security.owner ? "Owner, everything" : "Staff"], ["Password", security.password ? "Set" : "Not set"], ["Signed-in devices", security.sessions]] : [])];
  return <div className="profmenu" ref={ref}>
    <button type="button" ref={btnRef} className="profbtn" data-profile-toggle="" aria-haspopup="menu" aria-expanded={open}
      aria-label={`Profile: ${name}, ${roleLabel}`} onClick={() => setOpen(v => !v)}>
      <span className="profAvatar" aria-hidden="true">{profInitials(name)}</span>
      <span className="profWho"><b>{name}</b><small>{roleLabel}</small></span>
      <ChevronDown size={15} className="profChev" />
    </button>
    {open && <div className="profdrop card" role="menu" aria-label="Profile" data-profile-menu="">
      <div className="profdropHead"><span className="profAvatar lg" aria-hidden="true">{profInitials(name)}</span>
        <span><b>{name}</b><small>{roleLabel}{security?.phone ? ` · ${security.phone}` : ""}</small></span></div>
      <button type="button" role="menuitem" className="profitem" data-profile-view="" onClick={() => { setOpen(false); setView(true) }}><Eye size={16} />View profile</button>
      <button type="button" role="menuitem" className="profitem" data-profile-edit="" onClick={() => { setOpen(false); onEdit() }}><Pencil size={16} />Edit profile</button>
      <div className="profsep" />
      <button type="button" role="menuitem" className="profitem danger" data-profile-logout="" onClick={onSignOut}><LogOut size={16} />Sign out</button>
    </div>}
    {view && <div className="deskback" onClick={() => setView(false)}>
      <div className="desk profdesk" role="dialog" aria-modal="true" aria-label="Profile" data-profile-dialog="" onClick={e => e.stopPropagation()}>
        <header><span className="profAvatar lg" aria-hidden="true">{profInitials(name)}</span>
          <div><b>{name}</b><span>{roleLabel}</span></div>
          <button type="button" aria-label="Close profile" onClick={() => setView(false)}><X size={16} /></button></header>
        <dl className="profrows">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <div className="deskbtns">
          <button type="button" className="deskbtn solid" onClick={() => { setView(false); onEdit() }}><Pencil size={14} />Edit profile</button>
          <button type="button" className="deskbtn" onClick={() => setView(false)}>Close</button>
        </div>
      </div></div>}
  </div>;
}

const call = (path, body) => api(path, body, portalToken);
const prefix = () => offline() ? "portal/" : "";
const link = name => "#" + prefix() + encodeURIComponent(name);
const STATE = {approved: "ok", answered: "ok", refunded: "bad", rejected: "bad", Cancelled: "bad", closed: "wait", open: "wait", succeeded: "ok", Paid: "ok", Completed: "ok", Connected: "ok", pending: "wait", Open: "wait", Simulated: "wait", failed: "bad"};

// what a customer scans or opens to pay a request
const payLink = code => offline() ? `LIPAPAY:${code}` : `${location.origin}/#r=${code}`;

function PayCode({code, onClose}) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(payLink(code)).then(() => setCopied(true), () => {});
  return <div className="paycode" data-paycode={code}>
    <div className="qrframe"><QrSvg text={payLink(code)} label={`QR code for ${code}`} /></div>
    <b>{code}</b><p className="sub">The customer scans this with Scan & Pay, or enters the code.</p>
    <div className="acts"><button type="button" className="mini solid" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
      {onClose && <button type="button" className="mini" onClick={onClose}>Close</button>}</div>
  </div>;
}

function CreateForm({block, done}) {
  const name = block.kind === "link" ? "payment link" : "invoice";
  const [code, setCode] = useState("");
  return <div className="card pform"><h3>New {name}</h3><Form label={`Create ${name}`} onSubmit={async f => {
    const r = await call("request", {type: block.kind, amount: cents(f.amount), note: f.note});
    setCode(r.code); done(`Created. Code ${r.code}.`);
  }}><Field label="Amount (USD)" name="amount" /><Field label="Note" name="note" maxLength={80} /></Form>
    {code && <PayCode code={code} onClose={() => setCode("")} />}</div>;
}

function ActionForm({b, done}) {
  const [round, setRound] = useState(0);
  return <div className="card pform"><h3>{b.title}</h3>{b.text && <p className="sub">{b.text}</p>}
    {b.blocked ? <p className="note" role="status">{b.blocked}</p> : <Form key={round} label={b.submit} onSubmit={async f => {
      const body = Object.fromEntries(b.fields.map(([name, , type]) => [name, type === "money" ? cents(f[name]) : f[name]]));
      const r = await call("portal/do", {action: b.action, ...body});
      setRound(n => n + 1); done(r.message);
    }}>{b.fields.map(([name, label]) => <Field key={name} label={label} name={name} maxLength={name === "message" ? 500 : 80} />)}</Form>}
  </div>;
}

// buttons on a table row: show a code, or do something (asking again, or for the PIN, when money moves)
function RowActions({acts, done}) {
  const [open, setOpen] = useState(null), [pin, setPin] = useState(""), [copied, setCopied] = useState(false);
  const run = async (a, extra = {}) => {
    try { const r = await call("portal/do", {action: a.action, ...a.body, ...extra}); setOpen(null); done(r.message) }
    catch (e) { done(e.message, true) }
    setPin("");
  };
  const press = a => {
    if (a.copy) return navigator.clipboard?.writeText(payLink(a.copy)).then(() => setCopied(true), () => {});
    if (a.action && !a.pin && !a.danger) return run(a);
    setOpen(open?.label === a.label ? null : a);
  };
  return <div className="rowacts">
    <div className="acts">{acts.map(a => <button key={a.label} type="button" className={"mini" + (a.danger ? " danger" : "")} data-act={a.action || (a.qr ? "qr" : "copy")} onClick={() => press(a)}>{a.copy && copied ? "Copied" : a.label}</button>)}</div>
    {open?.qr && <PayCode code={open.qr} onClose={() => setOpen(null)} />}
    {open?.action && <form className="confirm" onSubmit={e => { e.preventDefault(); run(open, open.pin ? {pin} : {}) }}>
      {open.pin && <input name="pin" type="password" inputMode="numeric" maxLength={4} autoFocus aria-label="Your PIN" placeholder="Your PIN" value={pin} onChange={e => setPin(e.target.value)} />}
      <button type="submit" className="mini solid" data-confirm="">Confirm {open.label.toLowerCase()}</button>
      <button type="button" className="mini" onClick={() => setOpen(null)}>Keep</button>
    </form>}
  </div>;
}

function DataTable({b, done}) {
  const [all, setAll] = useState(false), [q, setQ] = useState("");
  const rows = b.rows.map((r, i) => ({r, acts: b.acts?.[i] || []})).filter(x => !q || x.r.join(" ").toLowerCase().includes(q.toLowerCase()));
  const acting = b.acts?.some(a => a.length);
  return <div className="card"><h3>{b.title}{b.sample && <small className="amber"> Sample data</small>}</h3>
    {b.rows.length > 6 && <input type="search" className="tablefind" aria-label={`Search ${b.title}`} placeholder="Search" value={q} onChange={e => setQ(e.target.value)} />}
    <div className="scroll"><table className="stack">
      <thead><tr>{b.columns.map(c => <th key={c}>{c}</th>)}{acting && <th>Actions</th>}</tr></thead>
      <tbody>{rows.length ? rows.slice(0, all ? rows.length : 25).map(({r, acts}, i) => <tr key={r[0] + r[1] + (b.rows.length - i)} data-row={r[0]}>
        {r.map((c, j) => <td key={j} data-label={b.columns[j]}>{STATE[c] ? <span className={"state " + STATE[c]}>{c}</span> : c}</td>)}
        {acting && <td className="actcell">{acts.length > 0 && <RowActions acts={acts} done={done} />}</td>}</tr>)
        : <tr><td colSpan={b.columns.length + (acting ? 1 : 0)}>Nothing yet.</td></tr>}</tbody>
    </table></div>
    {!all && rows.length > 25 && <button type="button" className="mini" onClick={() => setAll(true)}>Show all ({rows.length})</button>}
  </div>;
}

function CashForm({block, done}) {
  const key = useRef(null);
  return <div className="card pform"><h3>Cash {block.direction}</h3><p className="sub">{block.direction === "in" ? "Take the customer's cash, then add it to their wallet." : "The customer types their PIN, then you hand over the cash."}</p><Form label={`Confirm cash ${block.direction}`} onChange={() => { key.current = null }} onSubmit={async f => {
    key.current = key.current || newKey();
    const tx = await call("agent/cash", {direction: block.direction, phone: f.phone, amount: cents(f.amount), pin: f.pin, idempotency_key: key.current});
    key.current = null;
    done(`Cash ${block.direction} confirmed for ${tx.party_name}. Reference ${tx.ref}.`);
  }}>
    <Field label="Customer phone" name="phone" detect placeholder="999 228 985" /><Field label="Amount (USD)" name="amount" />
    <Field label={block.direction === "in" ? "Your agent PIN" : "Customer PIN (customer types it)"} name="pin" type="password" maxLength={4} />
  </Form></div>;
}

// Presentation only (logos, icons, wording): the server stays the source of truth for group, id, name and active.
const SERVICE_META = {
  lipa: {logo: LOGOS.lipa, desc: "Transfers and deposits between LIPAPay wallets."},
  airtel: {logo: LOGOS.airtel, desc: "Send to and receive from Airtel Money numbers."},
  orange: {logo: LOGOS.orange, desc: "Send to and receive from Orange Money numbers."},
  mpesa: {logo: LOGOS.mpesa, desc: "Send to and receive from Vodacom M-Pesa numbers."},
  afrimoney: {logo: LOGOS.afrimoney, desc: "Send to and receive from Afrimoney numbers."},
  snel: {icon: Zap, color: "#b7791f", bg: "#fdf3e0", desc: "Electricity bill payments (SNEL)."},
  regideso: {icon: Droplets, color: "#1d6fb8", bg: "#e7f2fb", desc: "Water bill payments (REGIDESO)."},
  canal: {icon: Tv, color: "#6d28d9", bg: "#f1eafd", desc: "Canal+ subscriptions and renewals."},
  school: {icon: GraduationCap, color: "#0f766e", bg: "#e2f4f1", desc: "School fees paid from the wallet."},
  airtime: {icon: Smartphone, color: "#c2410c", bg: "#fdeedd", desc: "Airtime and mobile data for every operator."},
  merchant: {icon: Store, color: "#d71920", bg: "#fdeeee", desc: "Payments to merchants by code, QR or till number."},
  request: {icon: Link2, color: "#334155", bg: "#edf1f5", desc: "Payment requests, invoices and payment links."},
};
const GROUP_META = {
  "Money transfers and deposits": {icon: ArrowLeftRight, blurb: "Wallets and mobile money operators customers send to, or deposit from."},
  "Bill payments": {icon: FileText, blurb: "Utilities and subscriptions paid from the wallet."},
  "Other payments": {icon: Banknote, blurb: "Top-ups and checkout payments."},
};

const relTime = t => { const s = Math.max(0, Date.now() / 1000 - (t || 0));
  if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`; if (s < 2592000) return `${Math.floor(s / 86400)}d ago`;
  return new Date((t || 0) * 1000).toLocaleDateString("en-GB", {day: "numeric", month: "short"}) };

function Services({block, done, txs}) {
  const [busy, setBusy] = useState("");
  const [busyGroup, setBusyGroup] = useState("");
  const [armedGroup, setArmedGroup] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [view, setView] = useState("grid");
  const groups = [...new Set(block.items.map(s => s.group))];
  const [activeGroup, setActiveGroup] = useState(groups[0] || "");
  const layoutRef = useRef(null);
  useEffect(() => {
    const root = layoutRef.current;
    if (!root) return;
    const obs = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) setActiveGroup(e.target.dataset.svcSec) }), {rootMargin: "-20% 0px -65% 0px"});
    root.querySelectorAll("[data-svc-sec]").forEach(s => obs.observe(s));
    return () => obs.disconnect();
  }, [query, filter]);
  const toggle = async s => {
    setBusy(s.id);
    try { await call("admin/service", {id: s.id, active: !s.active}); done(`${s.name} is now ${s.active ? "unavailable" : "available"} to customers.`) }
    catch (e) { done(e.message, true) }
    setBusy("");
  };
  // pause or resume every service of one group, one call per service that actually changes
  const toggleGroup = async (group, items, active) => {
    const changed = items.filter(s => s.active !== active);
    if (!changed.length) return;
    setBusyGroup(group);
    try {
      for (const s of changed) await call("admin/service", {id: s.id, active});
      done(`${group}: ${changed.length} service${changed.length > 1 ? "s" : ""} ${active ? "resumed" : "paused"}.`);
    } catch (e) { done(e.message, true) }
    setBusyGroup("");
  };
  const matches = s => (filter === "all" || (filter === "on") === s.active)
    && (!query || `${s.name} ${s.id} ${s.group} ${SERVICE_META[s.id]?.desc || ""}`.toLowerCase().includes(query.toLowerCase()));
  const visible = block.items.filter(matches);
  const filters = [["all", "All", block.items.length], ["on", "Available", block.items.filter(s => s.active).length],
    ["off", "Paused", block.items.filter(s => !s.active).length]];
  // usage per service, from the transactions already loaded for the portal (kinds are unambiguous: bills carry their biller as provider)
  const svcOf = t => t.kind === "bill" ? t.provider : t.kind === "airtime" ? "airtime" : t.kind === "merchant" ? "merchant" : t.kind === "request" ? "request" : t.provider;
  const usage = {};
  (txs || []).forEach(t => {
    if (t.status !== "succeeded") return;
    const id = svcOf(t);
    if (!block.items.some(s => s.id === id)) return;
    const u = usage[id] || (usage[id] = {count: 0, usd7: 0, cdf7: 0, last: 0});
    u.count++; u.last = Math.max(u.last, t.created || 0);
    if (t.created >= Date.now() / 1000 - 7 * 86400) { if (t.currency === "CDF") u.cdf7 += t.amount; else u.usd7 += t.amount }
  });
  const fmtVol = u => { if (!u) return "—"; const parts = []; if (u.usd7) parts.push(usd(u.usd7)); if (u.cdf7) parts.push(`${u.cdf7.toLocaleString("en-US")} CDF`); return parts.join(" + ") || "—" };
  const paused = block.items.filter(s => !s.active);
  const slug = g => g.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const goTo = id => document.getElementById(id)?.scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start"});
  return <div className="svcLayout" ref={layoutRef} data-services-page="">
    <aside className="card svcRail" data-svc-rail="" aria-label="Payment services summary">
      <p className="svcRailTitle">Groups</p>
      {groups.map(g => { const items = block.items.filter(s => s.group === g), on = items.filter(s => s.active).length;
        const GroupIcon = (GROUP_META[g] || {icon: ToggleRight}).icon;
        return <a key={g} href="#" data-svc-jump={g} aria-current={activeGroup === g ? "true" : undefined}
          onClick={e => { e.preventDefault(); setActiveGroup(g); goTo(`svc-group-${slug(g)}`) }}>
          <GroupIcon size={15} /><span>{g}</span><b className={on === items.length ? "full" : on ? "" : "none"}>{on}/{items.length}</b></a> })}
      <div className="svcRailSep" />
      <p className="svcRailTitle">Paused</p>
      {paused.length ? paused.map(s => <a key={s.id} href="#" className="svcRailPausedLink" data-svc-jumpcard={s.id}
        onClick={e => { e.preventDefault(); goTo(`svc-${s.id}`) }}><i className="svcRailDot" />{s.name}</a>)
        : <p className="svcRailOk"><CircleCheck size={15} />All services available</p>}
    </aside>
    <div className="svcMain">
    <div className="svcBar">
      <label className="find"><Search size={15} /><input type="search" aria-label="Search payment services" placeholder="Search a service — Airtel, SNEL, airtime…"
        value={query} onChange={e => setQuery(e.target.value)} /></label>
      <div className="chips" role="group" aria-label="Filter by status">
        {filters.map(([id, label, count]) => <button key={id} type="button" data-svc-filter={id} aria-pressed={filter === id}
          onClick={() => setFilter(id)}>{label} <i>{count}</i></button>)}
      </div>
      {(query || filter !== "all") && <span className="svcShown">{visible.length} of {block.items.length} shown</span>}
      <div className="svcView" role="group" aria-label="Card view">
        <button type="button" data-svc-view="grid" aria-pressed={view === "grid"} aria-label="Grid view" title="Grid view" onClick={() => setView("grid")}><LayoutGrid size={15} /></button>
        <button type="button" data-svc-view="list" aria-pressed={view === "list"} aria-label="List view" title="List view" onClick={() => setView("list")}><List size={15} /></button>
      </div>
    </div>
    {groups.map(g => {
      const items = block.items.filter(s => s.group === g);
      const shown = items.filter(matches);
      if (!shown.length) return null;
      const on = items.filter(s => s.active).length;
      const Meta = GROUP_META[g] || {icon: ToggleRight, blurb: ""};
      const GroupIcon = Meta.icon;
      const groupBusy = busyGroup === g || items.some(s => busy === s.id);
      return <section className="svcGroup" key={g} id={`svc-group-${slug(g)}`} data-svc-sec={g} aria-label={g}>
        <div className="svcGroupHead">
          <span className="svcGroupIcon"><GroupIcon size={19} /></span>
          <div className="svcGroupText"><h3>{g}</h3><p>{Meta.blurb}</p></div>
          <span className={"svcGroupCount" + (on === items.length ? " full" : on ? "" : " none")}>{on}/{items.length} available</span>
          <span className="svcGroupMeter" aria-hidden="true"><i style={{width: `${items.length ? 100 * on / items.length : 0}%`}} /></span>
          {on > 0
            ? <button type="button" className={"mini danger" + (armedGroup === g ? " armed" : "")} data-svc-group={g} disabled={groupBusy}
                onBlur={() => setArmedGroup("")}
                onClick={() => { if (armedGroup !== g) return setArmedGroup(g); setArmedGroup(""); toggleGroup(g, items, false) }}>
                <Pause size={13} />{armedGroup === g ? "Tap again to pause" : "Pause group"}</button>
            : <button type="button" className="mini solid" data-svc-group={g} disabled={groupBusy}
                onClick={() => toggleGroup(g, items, true)}>
                <Play size={13} />Resume group</button>}
        </div>
        <div className={"svcGrid" + (view === "list" ? " list" : "")}>
          {shown.map(s => {
            const meta = SERVICE_META[s.id] || {};
            const Icon = meta.icon;
            const u = usage[s.id];
            return <article className={"card svcCard" + (s.active ? "" : " off")} key={s.id} id={`svc-${s.id}`} data-svc-card={s.id}>
              <div className="svcTop">
                <span className="svcLogo" style={Icon ? {color: meta.color, background: meta.bg} : undefined}>
                  {meta.logo ? <img src={meta.logo} alt="" /> : Icon ? <Icon size={22} /> : <ToggleRight size={22} />}
                </span>
                <span className={"svcPill " + (s.active ? "on" : "off")}><i />{s.active ? "Available" : "Paused"}</span>
              </div>
              <h4>{s.name}</h4>
              <p className="svcId">{s.id}</p>
              <p className="svcDesc">{meta.desc || (s.active ? "Accepting new payments from customers." : "New payments through this service are refused.")}</p>
              <div className="svcMeta">
                <span><small>Payments</small><b>{u ? u.count : "—"}</b></span>
                <span><small>Volume · 7d</small><b>{fmtVol(u)}</b></span>
                <span><small>Last payment</small><b>{u?.last ? relTime(u.last) : "—"}</b></span>
              </div>
              <div className="svcFoot">
                <span className="svcEffect">{s.active ? "Accepting new payments" : "New payments refused"}</span>
                <button type="button" role="switch" className="switch" aria-checked={s.active} aria-label={s.name} data-service={s.id}
                  disabled={busy === s.id || Boolean(busyGroup)} onClick={() => toggle(s)} />
              </div>
            </article>;
          })}
        </div>
      </section>;
    })}
    {!visible.length && <div className="card svcEmpty" data-svc-empty="">
      <b>No service matches{query ? ` “${query}”` : ""}{filter !== "all" ? ` in “${filters.find(f => f[0] === filter)[1]}”` : ""}.</b>
      <p>Try another name, or show every service again.</p>
      <button type="button" className="mini solid" onClick={() => { setQuery(""); setFilter("all") }}>Show all services</button>
    </div>}
    <div className="svcSoon" data-svc-soon="">
      <span className="svcSoonItem"><Coins size={17} /><span><b>Crypto transfers</b><small>Bitcoin, USDT, USDC</small></span><em>Coming soon</em></span>
      <span className="svcSoonItem"><Landmark size={17} /><span><b>Bank transfers</b><small>Bank account in and out</small></span><em>Coming soon</em></span>
    </div>
    <p className="hint svcHint">Crypto and bank transfers are not built yet, so they always show “Coming soon”. Switching a service off stops new payments through it; payments already in progress still complete.</p>
    </div>
  </div>;
}

export const RateCredit = () => <a className="link" href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">Rates By Exchange Rate API</a>;

function Rate({block, done}) {
  const [busy, setBusy] = useState(false);
  const save = async body => {
    setBusy(true);
    try {
      const r = await call("admin/rate", body), now = `1 USD = ${r.rate.toLocaleString("en-US")} CDF`;
      done(r.fetched ? `Saved: ${now}.` : `The rate service could not be reached. Keeping ${now} and trying again later.`);
    } catch (e) { done(e.message) }
    setBusy(false);
  };
  const auto = block.mode === "auto";
  return <>
    <div className="card"><h3>Current rate</h3><div className="rate" id="currentrate">1 USD = {block.rate.toLocaleString("en-US")} CDF</div>
      <p className="sub">{!auto ? `Set by an administrator${block.updated ? " · " + block.updated : ""}` : block.updated ? `Updated automatically · ${block.updated}` : "Automatic: waiting for the first update"}</p></div>
    <div className="card"><h3>Automatic</h3>
      <p className="sub">Follows the public market rate. The server checks every 6 hours; the source updates once a day.</p>
      <button type="button" className={"btn" + (auto ? " alt" : "")} id="rateauto" disabled={busy} onClick={() => save({mode: "auto"})}>{auto ? "Update now" : "Use automatic rate"}</button>
      <RateCredit />
    </div>
    <div className="card"><h3>Set it yourself</h3>
      <p className="sub">Your rate stays in force until you change it or switch back to automatic.</p>
      <Form label="Save my rate" onSubmit={async f => {
        const text = String(f.rate).replace(/[\s,]/g, "");
        if (!/^\d+$/.test(text)) throw new Error("Enter a whole number of francs, such as 2300.");
        await save({mode: "manual", rate: +text});
      }}><Field label="CDF for 1 USD" name="rate" inputMode="numeric" defaultValue={block.rate} key={block.rate} /></Form>
    </div>
  </>;
}

function Case({c, done}) {
  const [heard, setHeard] = useState({}), [note, setNote] = useState("");
  const decide = async action => {
    try { await call("admin/dispute", {id: c.id, action, note, sender_heard: !!heard.s, recipient_heard: !!heard.r, operator_returned: !!heard.o}); done(action === "refund" ? `${c.ref}: refunded to ${c.sender}.` : `${c.ref}: released to ${c.recipient}.`) }
    catch (e) { done(e.message) }
  };
  return (
    <div className="card case" data-case={c.ref}>
      <h3>{c.amount} · {c.ref} <small className={c.status === "open" ? "amber" : "green"}>{c.status}</small></h3>
      <p className="sub">{c.date} · {c.mobile && !c.waiting && c.status === "open" ? "Mobile money, already sent: ask the operator to return it" : <>{c.held} {c.status === "refunded" ? "refunded" : "blocked"}{c.partial && c.status === "open" && !c.mobile ? " (the rest was already spent)" : ""}</>}</p>
      <p><b>Sender:</b> {c.sender} · <a href={"tel:" + c.sender_phone}>{c.sender_phone}</a><br />“{c.reason}”</p>
      <p><b>Recipient:</b> {c.recipient} · <a href={"tel:" + c.recipient_phone}>{c.recipient_phone}</a><br />{c.reply ? `“${c.reply}”` : "No answer in the app yet."}</p>
      {c.status === "open" ? <>
        <label className="check"><input type="checkbox" checked={!!heard.s} onChange={e => setHeard({...heard, s: e.target.checked})} /> I have consulted the sender</label>
        <label className="check"><input type="checkbox" checked={!!heard.r} onChange={e => setHeard({...heard, r: e.target.checked})} /> I have consulted the recipient</label>
        {c.mobile && !c.waiting && <label className="check"><input type="checkbox" checked={!!heard.o} onChange={e => setHeard({...heard, o: e.target.checked})} /> The operator has returned the money (needed to refund)</label>}
        <input aria-label="Decision note" placeholder="Decision note (both sides will see it)" value={note} maxLength={300} onChange={e => setNote(e.target.value)} />
        <div className="casebtns"><button type="button" className="btn" data-decide="refund" onClick={() => decide("refund")}>Refund sender</button>
          <button type="button" className="btn alt" data-decide="release" onClick={() => decide("release")}>Release to recipient</button></div>
      </> : c.note && <p className="sub">Decision: {c.note}</p>}
    </div>
  );
}

const DisputeCases = ({block, done}) => <><h3>Wrong transfers</h3>{block.items.length ? block.items.map(c => <Case key={c.id} c={c} done={done} />) : <div className="card">No blocked transfers.</div>}</>;

function KycCase({c, done}) {
  const [reason, setReason] = useState("");
  const decide = async action => {
    try { await call("admin/kyc", {id: c.id, action, reason}); done(`${c.name}: ${action === "approve" ? "verified" : "not approved"}.`) }
    catch (e) { done(e.message) }
  };
  return (
    <div className="card case" data-kyccase={c.phone}>
      <h3>{c.name} <small className={c.status === "verified" ? "green" : c.status === "pending" ? "amber" : "red"}>{c.status}</small></h3>
      <p className="sub">{c.phone} · {c.doc} · {c.date}</p>
      {c.status === "pending" ? <>
        <div className="kycshots">{c.photos.map((p, i) => <figure key={i}><a href={p} download={`kyc-${c.id}-${i}.jpg`}><img src={p} alt="" /></a><figcaption>{["ID document", "Looking straight", "Head turned"][i]}</figcaption></figure>)}</div>
        <p className="sub">Check: same face in all three, name matches the account, document not expired or altered.</p>
        <input aria-label="Reason for rejection" placeholder="Reason, if rejecting (the customer sees it)" value={reason} maxLength={200} onChange={e => setReason(e.target.value)} />
        <div className="casebtns"><button type="button" className="btn" data-kyc-decide="approve" onClick={() => decide("approve")}>Approve</button>
          <button type="button" className="btn alt" data-kyc-decide="reject" onClick={() => decide("reject")}>Reject</button></div>
      </> : c.reason && <p className="sub">Reason: {c.reason}</p>}
    </div>
  );
}

const KycCases = ({block, done}) => <>{block.items.length ? block.items.map(c => <KycCase key={c.id} c={c} done={done} />) : <div className="card">Nobody has asked for verification yet.</div>}</>;

function Announce({done}) {
  const [title, setTitle] = useState(""), [body, setBody] = useState("");
  const send = async () => {
    try { await call("admin/announce", {title, body}); setTitle(""); setBody(""); done("Message sent to all customers.") }
    catch (e) { done(e.message) }
  };
  return <div className="card case"><h3>Send a message to all customers</h3>
    <input aria-label="Title" placeholder="Title" value={title} maxLength={60} onChange={e => setTitle(e.target.value)} />
    <input aria-label="Message" placeholder="Message" value={body} maxLength={400} onChange={e => setBody(e.target.value)} />
    <button type="button" className="btn" data-announce="" onClick={send}>Send</button></div>;
}

function Block({b, done, txs}) {
  const head = <h3>{b.title}</h3>;
  switch (b.type) {
    case "stats": return <div className="stats">{b.items.map(s => <div className="card" key={s.label}><span>{s.label}</span><b>{s.value}</b></div>)}</div>;
    case "note": return <div className="card">{head}<p className="sub">{b.text}</p></div>;
    case "cols": return <div className="cols">{b.blocks.map((x, i) => <div key={i}><Block b={x} done={done} /></div>)}</div>;
    case "chart": { const max = Math.max(1, ...b.values); return <div className="card">{head}<p className="sub">{b.text}</p><div className="chart">{b.values.map((v, i) => <i key={i} style={{height: Math.max(3, 100 * v / max) + "%"}} title={usd(v)} />)}</div></div> }
    case "meter": return <div className="card">{head}<div className="rate">{b.value}</div><div className="meter"><i style={{width: b.percent + "%"}} /></div><small className={b.ok ? "green" : "red"}>{b.text}</small></div>;
    case "actions": return <div className="card">{head}<div className="quick">{b.items.map(x => { const Icon = ICONS[x.page] || FileText; return <a key={x.label} className={x.cls} href={link(x.page)}><Icon size={20} />{x.label.replace(/^[+−] /, "")}</a> })}</div></div>;
    case "table": return <DataTable b={b} done={done} />;
    case "form": return <ActionForm b={b} done={done} />;
    case "announce": return <Announce done={done} />;
    case "kyc": return <KycCases block={b} done={done} />;
    case "disputes": return <DisputeCases block={b} done={done} />;
    case "qr": return <div className="card center qrcard">{head}<div className="qrframe"><QrSvg text={b.value} label={b.title} /></div><p className="sub">{b.text}</p></div>;
    case "rate": return <Rate block={b} done={done} />;
    case "services": return <Services block={b} done={done} txs={txs} />;
    case "create": return <CreateForm block={b} done={done} />;
    case "cash": return <CashForm block={b} done={done} />;
    default: return null;
  }
}

// admin screens keep these server-made blocks and draw everything else from the records
const ADMIN_BLOCKS = ["services", "rate", "kyc", "disputes"];

const PORTAL_META = {
  admin: {title: "LIPAPay Administrator", label: "Admin portal", loginNote: "Staff sign in with their phone number and PIN.", href: "./admin"},
  merchant: {title: "LIPAPay Merchant Portal", label: "Merchant portal", loginNote: "Merchants sign in with their phone number and PIN.", href: "./merchant"},
  agent: {title: "LIPAPay Agent Portal", label: "Agent portal", loginNote: "Agents sign in with their phone number and PIN.", href: "./agent"},
};
const activePortal = () => portalKind(); // "admin", "merchant", "agent", or "" in offline demo

export default function Portal({hash}) {
  const portal = activePortal();
  const [bad, setBad] = useState(false);
  const [data, setData] = useState(null), [flash, setFlash] = useState(""), [error, setError] = useState(""), [version, setVersion] = useState(0);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [stepup, setStepup] = useState(null);
  const reload = () => setVersion(v => v + 1);
  const [desk, setDesk] = useState(null);           // the blocked transaction open in the case desk
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem("lipa-sidebar") === "collapsed" } catch { return false } });
  const toggleSidebar = () => setCollapsed(v => { const next = !v; try { localStorage.setItem("lipa-sidebar", next ? "collapsed" : "expanded") } catch {} return next });
  const [openGroup, setOpenGroup] = useState(() => { try { return localStorage.getItem("lipa-nav-open") || null } catch { return null } });
  useEffect(() => { const wanted = hash.startsWith(prefix()) ? hash.slice(prefix().length) : "", g = navGroupOf(wanted); if (g) setOpenGroup(g) }, [hash]);
  useEffect(() => { try { localStorage.setItem("lipa-nav-open", openGroup || "") } catch {} }, [openGroup]);
  useEffect(() => { const open = e => setDesk(e.detail); addEventListener("lipa-open-case", open); return () => removeEventListener("lipa-open-case", open) }, []);
  const confirmAction = (label, hasPassword) => new Promise(resolve => setStepup({label, hasPassword, resolve}));
  const closeStepup = result => { setStepup(cur => { if (cur) cur.resolve(result); return null }) };
  useEffect(() => {
    let live = true;
    (async () => {
      if (!portalToken.get()) return live && setData(false);
      try { const d = await call("portal"); if (live) { setData(d); setUpdatedAt(Date.now() / 1000) } } catch (e) { portalToken.set(null); if (live) { setError(e.message); setData(false) } }
    })();
    return () => { live = false };
  }, [version]);
  const signedIn = Boolean(data);
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    // the administrator keeps listening in a background tab, so that the alarm can ring
    const load = () => { if (!document.hidden || data?.role === "admin") call("portal").then(d => { if (live) { setData(d); setUpdatedAt(Date.now() / 1000) } }, () => {}) };
    load();                                   // fresh records every time a screen is opened
    const timer = setInterval(load, data?.role === "admin" ? 5000 : 6000);
    return () => { live = false; clearInterval(timer) };
  }, [signedIn, data?.role, hash]);

  if (data === null) return null;
  if (data === false) {
    const meta = PORTAL_META[portal] || PORTAL_META.admin;
    return (
      <div className="login"><h1>{meta.title}</h1><p className="sub">{meta.loginNote}</p>
        <Form label="Sign in" onSubmit={async f => { portalToken.set(null); portalToken.set((await call("login", f)).token); setError(""); reload() }}>
          <Field label="Phone number" name="phone" /><Field label="PIN" name="pin" type="password" maxLength={4} />
          <Field label="Password (only if you set one)" name="password" type="password" maxLength={64} required={false} />
        </Form>
        <div className="error">{error}</div>
        {!offline() && <p className="center portallinks">
          {["admin", "merchant", "agent"].filter(r => r !== portal).map(r => <a key={r} className="link" href={PORTAL_META[r].href}>{PORTAL_META[r].label}</a>)}
          <a className="link" href="./">Customer app</a>
        </p>}
      </div>
    );
  }

  const done = (message, failed) => { setFlash(message); setBad(Boolean(failed)); document.querySelector(".shell")?.scrollIntoView(); reload() };
  const alerts = data.role === "admin" ? adminAlerts(data.data, data.pages) : [];
  const disputes = data.role === "admin" ? Object.values(data.pages).flat().find(b => b.type === "disputes")?.items || [] : [];
  const badge = n => alerts.filter(a => n === "Notifications" || a.page === n).length;
  const names = Object.keys(data.pages), wanted = hash.startsWith(prefix()) ? hash.slice(prefix().length) : "";
  const page = names.includes(wanted) ? wanted : names[0];
  const navLink = n => { const Icon = ICONS[n] || FileText, count = badge(n);
    return <a key={n} href={link(n)} aria-current={n === page ? "page" : undefined}
      aria-label={count ? `${n}, ${count} waiting` : n} data-tip={count ? `${n} · ${count} waiting` : n}
      onClick={() => setFlash("")}><Icon size={17} /><span className="navlabel">{n}</span>{count > 0 && <i className="navbadge">{count}</i>}</a> };
  const signOut = async e => { e?.preventDefault(); await call("logout", {}).catch(() => {}); portalToken.set(null); setData(false) };
  const editProfile = () => {
    const target = ["Outlet profile", "Settings", "System settings"].find(n => names.includes(n));
    if (!target) return;
    location.hash = link(target);
    if (target === "System settings") setTimeout(() => document.getElementById("system-account")?.scrollIntoView({behavior: "smooth", block: "start"}), 450);
  };
  const canReview = data.role === "admin" && (data.security?.owner || data.data.perms?.includes("Transactions") || data.data.perms?.includes("Reports & analytics"));
  const wrongPortal = portal && data.role !== portal && !offline();
  return (
    <div className="shell">
      {data.role === "admin" && <Alarm alerts={alerts} onReview={setDesk} />}
      {data.role === "admin" && <PasswordPrompt request={stepup} onCancel={() => closeStepup(null)} onConfirm={closeStepup} />}
      {data.role === "admin" && desk && <CaseDesk key={desk} practice={desk === "test"} item={disputes.find(c => c.id === desk)} customers={data.data.customers}
        owner={data.security.owner} canMessage={data.data.perms === null || data.data.perms.some(p => p === "Customers" || p === "System messages")}
        canFreeze={data.data.perms === null || data.data.perms.includes("Customers")} close={() => setDesk(null)} changed={reload} />}
      <aside className={collapsed ? "collapsed" : undefined} data-sidebar={collapsed ? "collapsed" : "expanded"}>
        <div className="sidehead">
          {collapsed ? <span className="sidemark" aria-hidden="true">L<b>P</b></span> : <Logo />}
          <button type="button" className="sidetoggle" data-sidebar-toggle="" aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={toggleSidebar}>
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>
        {data.role === "admin" ? <>
          {NAV_TOP.filter(n => names.includes(n)).map(navLink)}
          {NAV_GROUPS.map(([g, items]) => { const shown = items.filter(n => names.includes(n));
            if (!shown.length) return null;
            const open = openGroup === g || collapsed, total = shown.reduce((s, n) => s + badge(n), 0);
            return <div className="navgroup" key={g}>
              <button type="button" className="navgrouphead" data-navgroup={g} aria-expanded={openGroup === g}
                onClick={() => setOpenGroup(openGroup === g ? null : g)}>
                <span>{g}</span>{total > 0 && <b className="navgroupbadge">{total}</b>}
                <ChevronDown size={14} className="navchev" aria-hidden="true" />
              </button>
              {open && <div className="navsub">{shown.map(navLink)}</div>}
            </div> })}
          {names.filter(n => !NAV_TOP.includes(n) && !NAV_GROUPS.some(([, items]) => items.includes(n))).map(navLink)}
        </> : names.map(navLink)}
        <div className="sep" />
        {!offline() && <a href="./" aria-label="Customer app" data-tip="Customer app"><Smartphone size={17} /><span className="navlabel">Customer app</span></a>}
        <a href="#" id="out" aria-label="Sign out" data-tip="Sign out" onClick={signOut}><LogOut size={17} /><span className="navlabel">Sign out</span></a>
      </aside>
      <section key={data.role + page}>
        {canReview && <LiveReview data={data.data} updatedAt={updatedAt} href={link} />}
        {wrongPortal && <div className="note">This is a <b>{data.role}</b> account. Open the dedicated <a href={PORTAL_META[data.role].href}>{PORTAL_META[data.role].label}</a>.</div>}
        <div className="topbar profbar">
          <ProfileMenu name={data.name} role={data.role} security={data.security} onSignOut={signOut} onEdit={editProfile} />
          {page !== names[0] && <Back onClick={() => history.back()} />}
          <h1>{page}</h1>
        </div>
        <p className="sub">{data.name} · {data.role}</p>
        {flash && <div className={"note" + (bad ? " bad" : "")} role="status">{flash}</div>}
        {data.role === "admin"
          ? <AdminPage confirmAction={label => confirmAction(label, Boolean(data.security?.password))} renderCase={c => <Case key={c.id} c={c} done={done} />} security={data.security} me={data.name} name={page} data={data.data} pages={data.pages} done={done} blocks={data.pages[page].filter(b => ADMIN_BLOCKS.includes(b.type)).map((b, i) => <Block key={i} b={b} done={done} txs={data.data?.txs} />)} />
          : data.pages[page].map((b, i) => <Block key={i} b={b} done={done} />)}
      </section>
    </div>
  );
}
