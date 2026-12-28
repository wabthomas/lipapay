import {useState} from "react";
import {ArrowLeftRight, ArrowRight, BellRing, Blocks, Building2, ChevronRight, CircleCheck, Clock, Coins, DollarSign, Download, IdCard, KeyRound, LayoutGrid, LockKeyhole, Megaphone, MessageSquare, Percent, ScrollText, Search, Server, ShieldAlert, Target, ToggleRight, TrendingDown, TrendingUp, UserCog, UserRound, Users} from "lucide-react";
import {api, cents, offline, portalToken, usd} from "./lib.js";
import {acknowledge, adminAlerts, alertPrefs, askPush, push, pushState, setAlertPref} from "./alerts.js";
import {Agent, Customer, NewAgent} from "./People.jsx";
import Staff from "./Staff.jsx";
import Audit from "./Audit.jsx";
import Integrations from "./Integrations.jsx";
import "./admin.css";

const CRUCIAL = {
  account_status: "Change account status (freeze/block/reactivate)",
  kyc_revoke: "Revoke customer identity verification",
  merchant_status: "Suspend or reactivate merchant",
  settle: "Mark merchant settlement as paid",
  agent_float: "Add float to agent account",
  fees: "Change fee schedule",
  services_all: "Pause or resume all payment services",
  staff_add: "Add a new staff account",
  staff_update: "Change staff permissions",
  staff_pin: "Reset staff PIN",
  staff_signout: "Sign out staff member",
  ask_decide: "Approve or decline float/payout request",
  correct_tx: "Return or correct a payment",
  remove_password: "Remove customer password",
  integration_save: "Save external API credentials",
  integration_clear: "Clear external API credentials",
};
const act = (action, body = {}) => api("admin/do", {action, ...body}, portalToken);
export const money = (v, c) => c === "CDF" ? `${v.toLocaleString("en-US")} CDF` : usd(v);
const both = (d, f) => usd(d) + (f ? ` + ${f.toLocaleString("en-US")} CDF` : "");
export const sum = (rows, key = "amount") => both(...["USD", "CDF"].map(c => rows.filter(x => x.currency === c).reduce((s, x) => s + x[key], 0)));
export const when = s => new Date(s * 1000).toLocaleString("en-GB", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"});
export const words = s => String(s).replace(/_/g, " ");
const TONE = {refunded: "bad", active: "ok", succeeded: "ok", verified: "ok", answered: "ok", pending: "wait", "Not sent": "", frozen: "wait", open: "wait", failed: "bad", blocked: "bad", rejected: "bad", suspended: "bad", paused: "bad", closed: "", none: ""};
export const State = ({v}) => <span className={"state " + (TONE[v] || "")}>{words(v)}</span>;
const href = page => "#" + (window.__OFFLINE__ ? "portal/" : "") + encodeURIComponent(page);

// spreadsheet file of exactly the rows on screen; text that a spreadsheet would run as a formula is defused
export function exportCsv(name, columns, rows) {
  const cell = v => { const s = String(v ?? ""); return `"${(/^[=+@]/.test(s) || /^-[^\d$]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"` };
  const url = URL.createObjectURL(new Blob(["\ufeff" + [columns, ...rows].map(r => r.map(cell).join(",")).join("\n")], {type: "text/csv"}));
  Object.assign(document.createElement("a"), {href: url, download: `lipapay-${name}.csv`}).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// searchable, filterable list; a row opens its details and actions underneath
export function Table({name, columns, rows, cells, filters, detail, onRow, id = r => r.id ?? r.ref}) {
  const [q, setQ] = useState(""), [filter, setFilter] = useState(0), [open, setOpen] = useState(null), [limit, setLimit] = useState(25);
  const list = rows.filter(r => (!filters || filters[filter][1](r)) && (!q || JSON.stringify(Object.values(r)).toLowerCase().includes(q.toLowerCase()) || cells(r).join(" ").toLowerCase().includes(q.toLowerCase())));
  return (
    <div className="card">
      <div className="tools">
        <label className="find"><Search size={15} /><input type="search" aria-label={`Search ${name}`} placeholder="Search" value={q} onChange={e => setQ(e.target.value)} /></label>
        {filters && <div className="chips">{filters.map(([label, test], i) => <button key={label} type="button" aria-pressed={i === filter} onClick={() => { setFilter(i); setOpen(null) }}>{label} <i>{rows.filter(test).length}</i></button>)}</div>}
        <button type="button" className="mini" data-export="" onClick={() => exportCsv(name, columns, list.map(cells))}><Download size={14} />Export</button>
      </div>
      <div className="scroll"><table>
        <thead><tr>{columns.map(c => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {list.slice(0, limit).flatMap(r => {
            const key = id(r), row = <tr key={key} className={detail || onRow ? "tap" : ""} data-row={key} tabIndex={detail || onRow ? 0 : undefined}
              onClick={onRow ? () => onRow(r) : detail && (() => setOpen(open === key ? null : key))} onKeyDown={e => { if (e.key === "Enter") onRow ? onRow(r) : detail && setOpen(open === key ? null : key) }}>
              {cells(r).map((c, j) => <td key={j}>{c in TONE ? <State v={c} /> : c}</td>)}</tr>;
            return open === key ? [row, <tr key={key + "-d"} className="detail"><td colSpan={columns.length}><div>{detail(r)}</div></td></tr>] : [row];
          })}
          {!list.length && <tr><td colSpan={columns.length}>Nothing to show.</td></tr>}
        </tbody>
      </table></div>
      {list.length > limit && <button type="button" className="mini" onClick={() => setLimit(limit + 50)}>Show more ({list.length - limit})</button>}
    </div>
  );
}

// a button that asks to be tapped a second time before doing anything serious
export function Act({children, run, danger, confirm, ...rest}) {
  const [armed, setArmed] = useState(false);
  return <button type="button" className={"mini" + (danger ? " danger" : "") + (armed ? " armed" : "")} {...rest} onBlur={() => setArmed(false)}
    onClick={e => { e.stopPropagation(); if ((danger || confirm) && !armed) return setArmed(true); setArmed(false); run() }}>{armed ? "Tap again to confirm" : children}</button>;
}

// a small form; fields: [name, label, type, initial, options]
export function Fields({fields, label, onSubmit, name}) {
  const initial = () => Object.fromEntries(fields.map(([k, , , v]) => [k, v ?? ""]));
  const [values, setValues] = useState(initial);
  const set = (k, v) => setValues({...values, [k]: v});
  const submit = async e => { e?.preventDefault(); if (await onSubmit(values)) setValues(initial()) };
  return (
    <form className="afields" data-form={name} onSubmit={submit}>
      {fields.map(([k, text, type = "text", , options]) => <label key={k}><span>{text}</span>
        {options ? <select name={k} value={values[k]} onChange={e => set(k, e.target.value)}>{options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
          : <input name={k} type={type} value={values[k]} onChange={e => set(k, e.target.value)} />}</label>)}
      <button type="button" className="mini solid" onClick={submit}>{label}</button>
    </form>
  );
}

const Stats = ({items}) => <div className="stats">{items.map(([label, value, page]) => page
  ? <a className="card" key={label} href={href(page)}><span>{label}</span><b>{value}</b></a>
  : <div className="card" key={label}><span>{label}</span><b>{value}</b></div>)}</div>;
export const Card = ({title, children}) => <div className="card">{title && <h3>{title}</h3>}{children}</div>;
export const Info = ({rows}) => <dl className="info">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
const Bars = ({rows}) => <div className="bars">{rows.map(([label, value, text]) => { const max = Math.max(1, ...rows.map(r => r[1]));
  return <div key={label}><span>{label}</span><i><b style={{width: 100 * value / max + "%"}} /></i><em>{text ?? value}</em></div> })}</div>;

const TX_COLUMNS = ["Reference", "Date", "Customer", "Party", "Type", "Amount", "Fee", "Status"];
const txCells = t => [t.ref, when(t.created), t.customer, t.party, words(t.kind), money(t.amount, t.currency), money(t.fee, t.currency), t.status];
const STATUS_FILTERS = [["All", () => true], ["Succeeded", t => t.status === "succeeded"], ["Pending", t => t.status === "pending"], ["Failed", t => t.status === "failed"]];
const TxTable = ({rows, name}) => <Table name={name} columns={TX_COLUMNS} rows={rows} cells={txCells} filters={STATUS_FILTERS}
  detail={t => <Info rows={[["Customer phone", t.phone], ["Account / code", t.account], ["Provider", t.provider], ["Currency", t.currency], ["Total taken", money(t.amount + t.fee, t.currency)]]} />} />;

const PROVIDERS = [["airtel", "Airtel Money"], ["orange", "Orange Money"], ["mpesa", "Vodacom M-Pesa"], ["afrimoney", "Afrimoney"]];

export function Message({customers, run, one}) {
  return <Fields name="message" label={one ? "Send to this customer" : "Send message"} onSubmit={v => run("message", {id: one || Number(v.id) || null, title: v.title, body: v.body}, "Message sent.")}
    fields={[...(one ? [] : [["id", "To", "text", "", [["", "All customers"], ...customers.map(c => [c.id, `${c.name} · ${c.phone}`])]]]), ["title", "Title"], ["body", "Message"]]} />;
}

export function Accounts({c, run, noun = "account"}) {
  return <div className="acts">
    {c.status !== "active" && c.status !== "pending" && <Act data-do="activate" run={() => run("account_status", {id: c.id, status: "active"}, `${c.name}: active.`)}>Reactivate {noun}</Act>}
    {c.status === "active" && <Act data-do="freeze" confirm run={() => run("account_status", {id: c.id, status: "frozen"}, `${c.name}: payments paused.`)}>Freeze payments</Act>}
    {c.status !== "blocked" && <Act data-do="block" danger run={() => run("account_status", {id: c.id, status: "blocked"}, `${c.name}: blocked and signed out.`)}>Block sign-in</Act>}
    {c.locked && <Act data-do="unlock" run={() => run("unlock", {id: c.id}, "PIN lock cleared.")}>Clear PIN lock</Act>}
  </div>;
}

// float and payout requests waiting for an answer
function Asks({rows, run}) {
  return rows.map(a => <Card key={a.id} title={`${a.name} asks ${a.kind === "float" ? `for ${usd(a.amount)} float` : "to be paid out"}`}>
    <p className="sub">{when(a.at)}{a.note ? ` · ${a.note}` : ""}</p>
    {a.kind === "float" && <Fields name={"approve-" + a.id} label="Approve and add float" fields={[["note", "Cash or bank reference"]]}
      onSubmit={v => run("ask_decide", {id: a.id, approve: true, note: v.note}, `${usd(a.amount)} added to ${a.name}.`)} />}
    <Fields name={"reject-" + a.id} label="Decline" fields={[["note", "Reason (they see it)"]]} onSubmit={v => run("ask_decide", {id: a.id, approve: false, note: v.note}, "Request declined.")} />
  </Card>);
}

function Notifications({data, extra}) {
  const list = adminAlerts(data, extra.pages);
  return <>
    <Card title={list.length ? `${list.length} waiting for you` : "Nothing is waiting for you"}>
      {list.map(a => <a key={a.key} className={"alertrow" + (a.urgent ? " urgent" : "")} href={href(a.page)} onClick={e => { acknowledge([a.key]); if (a.caseId) { e.preventDefault(); dispatchEvent(new CustomEvent("lipa-open-case", {detail: a.caseId})) } }}><b>{a.title}</b><span>{a.text}</span></a>)}
    </Card>
    <Table name="activity" id={a => a.at + a.action} rows={data.audit} columns={["Date", "Who", "Activity"]} cells={a => [when(a.at), a.name, a.action]} />
  </>;
}

const PUSH_TEXT = {granted: "Allowed on this device", denied: "Blocked in this browser. Allow notifications for this site in the browser settings.",
  default: "Not allowed yet", unsupported: "This browser or viewer does not support them"};

function SystemSettings({data, extra, run}) {
  const [prefs, setPrefs] = useState(alertPrefs()), [allowed, setAllowed] = useState(pushState());
  const sec = extra.security, has = name => extra.names.includes(name);
  const mine = (action, body, message) => run.mine(action, body, message);
  const toggle = (key, label, note) => <div className="service" key={key}><span>{label}<small>{note}</small></span>
    <button type="button" role="switch" className="switch" aria-checked={prefs[key] && (key !== "push" || allowed === "granted")} aria-label={label} data-pref={key}
      onClick={() => { setAlertPref(key, !prefs[key]); setPrefs(alertPrefs()) }} /></div>;
  const secret = sec.password ? [["password", "Current password", "password"]] : [];
  const backup = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({exported: new Date().toISOString(), ...data}, null, 2)], {type: "application/json"}));
    Object.assign(document.createElement("a"), {href: url, download: "lipapay-records.json"}).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  // one menu item = one page, ordered by priority: account, operational alarm, own credentials, platform-wide controls, owner integrations, shortcuts last
  const jump = [
    ["system-account", "My account", UserRound],
    ["system-alarm", "Alarm and notifications", BellRing],
    ["system-pin", "Change PIN", KeyRound],
    ["system-password", sec.password ? "Change password" : "Set a password", LockKeyhole],
    ["system-platform", "Platform", Server],
    ...(sec.owner ? [["system-api", "API integrations", Blocks]] : []),
    ["system-manage", "Manage", LayoutGrid],
  ];
  const [section, setSection] = useState(() => { try { const v = localStorage.getItem("lipa-settings-section"); return jump.some(([id]) => id === v) ? v : jump[0][0] } catch { return jump[0][0] } });
  const go = id => { setSection(id); try { localStorage.setItem("lipa-settings-section", id) } catch {} };
  return <div className="setlayout">
    <nav className="card setnav" aria-label="System settings sections" data-setnav="">
      <p className="setnavTitle">Settings</p>
      {jump.map(([id, label, Icon]) => <a key={id} href="#" data-setjump={id} aria-current={section === id ? "true" : undefined}
        onClick={e => { e.preventDefault(); go(id) }}><Icon size={16} />{label}</a>)}
    </nav>
    <div className="setmain">
    {sec.owner && section === "system-api" && <section className="setsec" id="system-api" data-setpage=""><Integrations integrations={data.integrations} run={run} /></section>}
    <div className="setpage">
    {section === "system-alarm" && <section className="setsec" id="system-alarm" data-setpage=""><Card title="Alarm and notifications">
      <p className="sub">A blocked transaction always opens a flashing warning on every admin screen.</p>
      {toggle("sound", "Alarm sound", "Repeats until you review or silence it")}
      {toggle("vibrate", "Vibration", "On phones that support it")}
      {toggle("push", "Push notifications", PUSH_TEXT[allowed])}
      <div className="acts">
        {allowed === "default" && <button type="button" className="mini solid" data-do="allow-push" onClick={async () => setAllowed(await askPush())}>Allow push notifications</button>}
        <button type="button" className="mini" data-do="test-alarm" onClick={() => { dispatchEvent(new Event("lipa-test-alarm")); push("⚠ Test alarm", "Notifications are working.", "test") }}>Test the alarm</button>
      </div>
      <p className="sub">Notifications arrive while the portal is open, including in a background tab. They cannot arrive once the browser is closed.</p>
    </Card></section>}
    {section === "system-pin" && <section className="setsec" id="system-pin" data-setpage=""><Card title="Change PIN">
      <Fields name="pin" label="Change PIN" fields={[["old", "Current PIN", "password"], ...secret, ["pin", "New 4-digit PIN", "password"], ["confirm", "New PIN again", "password"]]}
        onSubmit={v => mine("change_pin", v)} />
    </Card></section>}
    {section === "system-password" && <section className="setsec" id="system-password" data-setpage=""><Card title={sec.password ? "Change password" : "Set a password"}>
      <p className="sub">{sec.password ? "Sign-in asks for your PIN and this password." : "Adds a second secret: sign-in will ask for your PIN and this password. Keep it safe, there is no recovery yet."}</p>
      <Fields key={String(sec.password)} name="password" label="Save password" fields={[["old", "Current PIN", "password"], ...secret, ["new", "New password (8 or more)", "password"], ["confirm", "New password again", "password"]]}
        onSubmit={v => mine("set_password", v)} />
      {sec.password && <Fields name="nopassword" label="Remove password" fields={[["old", "Current PIN", "password"], ...secret]} onSubmit={v => mine("remove_password", v)} />}
    </Card></section>}
    {section === "system-account" && <section className="setsec" id="system-account" data-setpage=""><Card title="My account">
      <Info rows={[["Name", extra.me], ["Sign-in number", sec.phone], ["Access", sec.owner ? "Owner, everything" : "Staff"], ["Signed-in devices", sec.sessions]]} />
      <div className="acts"><Act data-do="signout-others" confirm run={() => mine("signout_others", {})}>Sign out other devices</Act></div>
    </Card></section>}
    {section === "system-platform" && <section className="setsec" id="system-platform" data-setpage=""><Card title="Platform">
      <Info rows={[["Mode", "Production"], ["Data", "Saved by the server"], ["Services switched off", extra.off.length]]} />
      <div className="acts">
        {has("Payment services") && <><Act data-do="pause-all" danger run={() => run("services_all", {active: false}, "All services paused.")}>Pause all payments</Act>
          <Act data-do="resume-all" run={() => run("services_all", {active: true}, "All services resumed.")}>Resume all</Act></>}
        <button type="button" className="mini" data-do="backup" onClick={backup}><Download size={14} />Download records</button>
      </div>
    </Card></section>}
    {section === "system-manage" && <section className="setsec" id="system-manage" data-setpage=""><Card title="Manage">
      <div className="managelinks">{["Payment services", "Fees & tariffs", "Exchange rates", "Payment providers", "Staff & permissions", "Offers & campaigns", "System messages", "Audit logs"].filter(has)
        .map(name => <a key={name} className="task" href={href(name)}><span>{name}</span><b>›</b></a>)}</div>
    </Card></section>}
  </div>
    </div>
  </div>;
}

function Customers({data, run, extra}) {
  const [open, setOpen] = useState(null);
  const chosen = data.customers.find(c => c.id === open), asking = new Set(data.pin_requests.map(r => r.user_id));
  if (chosen) return <Customer key={chosen.id} c={chosen} run={run} extra={extra} back={() => setOpen(null)} />;
  return <Table name="customers" rows={data.customers} columns={["Name", "Phone", "Email", "USD", "CDF", "Identity", "Status"]} onRow={c => setOpen(c.id)}
    cells={c => [asking.has(c.id) ? `${c.name} · needs help` : c.name, c.phone, c.email || "—", usd(c.usd), money(c.cdf, "CDF"), c.kyc, c.status]}
    filters={[["All", () => true], ["Needs help", c => asking.has(c.id)], ["Active", c => c.status === "active"], ["Frozen", c => c.status === "frozen"], ["Blocked", c => c.status === "blocked"]]} />;
}

function Agents({data, run}) {
  const [open, setOpen] = useState(null);
  const chosen = data.agents.find(a => a.id === open);
  if (chosen) return <Agent key={chosen.id} a={chosen} data={data} run={run} back={() => setOpen(null)} />;
  return <>
    <Stats items={[["Agents", data.agents.length], ["Waiting for validation", data.agents.filter(a => a.status === "pending").length], ["Float held", usd(data.agents.reduce((s, a) => s + a.usd, 0))], ["Cash operations", data.txs.filter(t => t.kind.startsWith("cash")).length]]} />
    <NewAgent run={run} />
    <Asks rows={data.asks.filter(a => a.kind === "float")} run={run} />
    <Table name="agents" rows={data.agents} columns={["Outlet", "Phone", "Float", "Operations", "Status"]} onRow={a => setOpen(a.id)}
      cells={a => [a.name, a.phone, usd(a.usd), data.txs.filter(t => t.phone === a.phone && t.kind.startsWith("cash")).length, a.status]} />
  </>;
}

const dashInitials = name => String(name || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";
const relTime = t => { const s = Math.max(0, Date.now() / 1000 - (t || 0));
  if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`; if (s < 2592000) return `${Math.floor(s / 86400)}d ago`; return when(t) };
const KIND_COLORS = ["#d71920", "#17171a", "#35b266", "#e0a100", "#2f80ed", "#9aa0aa"];
const TASK_ICONS = {"Transactions": ArrowLeftRight, "KYC verification": IdCard, "Fraud & disputes": ShieldAlert, "Support messages": MessageSquare,
  "Agents": UserCog, "Settlements": Building2, "Customers": Users};

function Dashboard({data, extra}) {
  const txs = data.txs || [], customers = data.customers || [], support = data.support || [], asks = data.asks || [], audit = data.audit || [];
  const [range, setRange] = useState(7);
  const now = Date.now() / 1000, day = 86400;
  const ok = txs.filter(t => t.status === "succeeded"), failed = txs.filter(t => t.status === "failed");
  const done = txs.filter(t => t.status !== "pending"), revenue = ok.filter(t => t.fee);
  const inWin = (rows, from, to = now, key = "created") => rows.filter(t => t[key] >= from && t[key] <= to);
  const winChip = (rows, key = "created") => {
    const cur = inWin(rows, now - 7 * day, now, key).length, prev = inWin(rows, now - 14 * day, now - 7 * day, key).length;
    if (!prev) return null;
    const d = Math.round(100 * (cur - prev) / prev);
    return <span className={"dashDelta " + (d > 0 ? "up" : d < 0 ? "down" : "flat")}>{d > 0 ? <TrendingUp size={12} /> : d < 0 ? <TrendingDown size={12} /> : null}{Math.abs(d)}%<small>vs prior 7d</small></span>;
  };
  const successRate = done.length ? 100 * ok.length / done.length : 0;
  const statCards = [
    {icon: Users, label: "Customers", value: customers.length, page: "Customers",
      sub: `${inWin(customers, now - 7 * day, now, "since").length} joined this week`, chip: winChip(customers, "since")},
    {icon: ArrowLeftRight, label: "Transaction volume", value: sum(ok), page: "Transactions",
      sub: `${ok.length} successful payments`, chip: winChip(ok)},
    {icon: CircleCheck, label: "Success rate", value: done.length ? `${successRate.toFixed(1)}%` : "—", page: null,
      sub: `${done.length} decided payments`, meter: done.length ? successRate : 0},
    {icon: Coins, label: "Fee revenue", value: sum(revenue, "fee"), page: "Reports & analytics",
      sub: `${revenue.length} fee-bearing payments`, chip: winChip(revenue)},
  ];
  const buckets = (() => {
    const weekly = range === 84, span = weekly ? 7 * day : day, n = weekly ? 12 : range;
    const list = Array.from({length: n}, (_, i) => { const d = new Date((now - (n - i) * span) * 1000);
      return {label: weekly ? d.toLocaleDateString("en-GB", {day: "numeric", month: "short"}) : range === 7 ? d.toLocaleDateString("en-GB", {weekday: "short"}) : String(d.getDate()),
        full: d.toLocaleDateString("en-GB", {weekday: "short", day: "numeric", month: "short"}), ok: 0, fail: 0} });
    const put = (t, key) => { const i = n - 1 - Math.floor((now - t.created) / span); if (i >= 0 && i < n) list[i][key]++ };
    ok.forEach(t => put(t, "ok")); failed.forEach(t => put(t, "fail"));
    return list;
  })();
  const maxBar = Math.max(1, ...buckets.map(b => b.ok + b.fail));
  const rangeOk = buckets.reduce((s, b) => s + b.ok, 0), rangeFail = buckets.reduce((s, b) => s + b.fail, 0);
  const kindCounts = {};
  ok.forEach(t => { kindCounts[t.kind] = (kindCounts[t.kind] || 0) + 1 });
  const kindRows = Object.entries(kindCounts).sort((a, b) => b[1] - a[1]);
  const topKinds = kindRows.slice(0, 5);
  if (kindRows.length > 5) topKinds.push(["Other", kindRows.slice(5).reduce((s, [, v]) => s + v, 0)]);
  const CIRC = 2 * Math.PI * 34;
  let kindOffset = 0;
  const donut = topKinds.map(([kind, count], i) => { const len = ok.length ? CIRC * count / ok.length : 0; const seg = {kind, count, len, off: kindOffset, color: KIND_COLORS[i % KIND_COLORS.length]}; kindOffset += len; return seg });
  const tasks = [["Pending payments", txs.filter(t => t.status === "pending").length, "Transactions"], ["Identity checks waiting", extra.kycPending, "KYC verification"],
    ["Open wrong-transfer cases", extra.disputesOpen, "Fraud & disputes"], ["Unanswered support messages", support.filter(s => s.status === "open").length, "Support messages"],
    ["Float requests", asks.filter(a => a.kind === "float").length, "Agents"], ["Payout requests", asks.filter(a => a.kind === "settle").length, "Settlements"],
    ["Accounts frozen or blocked", customers.filter(c => c.status !== "active").length, "Customers"]].filter(x => extra.names.includes(x[2]));
  const quick = [["Payment services", ToggleRight, extra.off.length], ["KYC verification", IdCard, extra.kycPending], ["Fraud & disputes", ShieldAlert, extra.disputesOpen],
    ["Fees & tariffs", Percent], ["Exchange rates", DollarSign], ["Payment providers", ArrowLeftRight], ["Staff & permissions", UserCog],
    ["System messages", Megaphone], ["Audit logs", ScrollText]].filter(([name]) => extra.names.includes(name));
  const statBody = s => <><span className="dashIcon"><s.icon size={19} /></span><span className="dashStatText">
    <span className="dashLabel">{s.label}</span><b>{s.value}</b><span className="dashSub">{s.sub}</span>
    {s.meter != null && <span className="dashMeter"><i style={{width: `${s.meter}%`}} /></span>}{s.chip}</span></>;
  return <div className="dash" data-dashboard="">
    <div className="dashStats">
      {statCards.map(s => s.page && extra.names.includes(s.page)
        ? <a key={s.label} className="card dashStat" href={href(s.page)} data-stat={s.label}>{statBody(s)}</a>
        : <div key={s.label} className="card dashStat" data-stat={s.label}>{statBody(s)}</div>)}
    </div>
    <div className="dashMain">
      <div className="card dashChartCard">
        <div className="dashHead"><div><h3>Payments activity</h3>
          <p className="sub">{rangeOk} successful · {rangeFail} failed · last {range === 84 ? "12 weeks" : `${range} days`}</p></div>
          <div className="chips" role="group" aria-label="Chart period">{[[7, "7D"], [30, "30D"], [84, "12W"]].map(([n, l]) =>
            <button key={n} type="button" data-range={n} aria-pressed={range === n} onClick={() => setRange(n)}>{l}</button>)}</div></div>
        <div className="dashLegend"><span><i className="lgOk" />Successful</span><span><i className="lgFail" />Failed</span></div>
        <div className={"dashChart" + (range === 30 ? " dense" : "")} role="img" aria-label={`Successful and failed payments per ${range === 84 ? "week" : "day"}`}>
          {buckets.map((b, i) => { const total = b.ok + b.fail, show = range === 30 ? (i % 5 === 0 || i === buckets.length - 1) : true;
            return <div key={i} className={"dashCol" + (i === buckets.length - 1 ? " last" : "")} title={`${b.full}: ${b.ok} successful${b.fail ? `, ${b.fail} failed` : ""}`}>
              <div className="dashColPlot">{total
                ? <div className="dashStack" style={{height: `${Math.max(100 * total / maxBar, 3)}%`}}>
                    <i className="dashFailSeg" style={{height: `${b.fail ? 100 * b.fail / total : 0}%`}} />
                    <i className="dashOkSeg" style={{height: `${b.ok ? 100 * b.ok / total : 0}%`}} /></div>
                : <i className="dashZero" />}</div>
              <span className="dashColLabel">{show ? b.label : " "}</span></div> })}
        </div>
      </div>
      <div className="card dashDonutCard">
        <div className="dashHead"><div><h3>Payments by type</h3><p className="sub">Successful payments</p></div></div>
        {ok.length ? <><div className="dashDonutWrap">
            <svg viewBox="0 0 84 84" className="dashDonut" role="img" aria-label="Successful payments by type">
              <circle cx="42" cy="42" r="34" fill="none" stroke="#8882" strokeWidth="12" />
              {donut.map(s => <circle key={s.kind} cx="42" cy="42" r="34" fill="none" stroke={s.color} strokeWidth="12"
                strokeDasharray={`${Math.max(0, s.len - 1.5)} ${CIRC - Math.max(0, s.len - 1.5)}`} strokeDashoffset={-s.off} transform="rotate(-90 42 42)" />)}
            </svg><div className="dashDonutCenter"><b>{ok.length}</b><span>payments</span></div></div>
          <ul className="dashKinds">{donut.map(s => <li key={s.kind}><i style={{background: s.color}} /><span>{words(s.kind)}</span><b>{s.count}</b><small>{Math.round(100 * s.count / ok.length)}%</small></li>)}</ul></>
        : <p className="sub">No successful payments yet.</p>}
      </div>
    </div>
    <div className="dashLower">
      <div className="card dashCard">
        <div className="dashHead"><h3>Needs attention</h3>
          {extra.names.includes("Notifications") && <a className="dashMore" href={href("Notifications")}>All notifications<ArrowRight size={13} /></a>}</div>
        {tasks.map(([name, n, page]) => { const Icon = TASK_ICONS[page] || Clock; return <a key={name} className="dashTask" href={href(page)} data-task={page}>
          <span className={"dashTaskIcon" + (n ? " on" : "")}><Icon size={15} /></span><span className="dashTaskName">{name}</span><b className={n ? "on" : ""}>{n}</b></a> })}
      </div>
      <div className="card dashCard">
        <div className="dashHead"><h3>Recent activity</h3>
          {extra.names.includes("Audit logs") && <a className="dashMore" href={href("Audit logs")}>Audit logs<ArrowRight size={13} /></a>}</div>
        {audit.length ? <ul className="dashFeed">{audit.slice(0, 6).map(a => <li key={a.id}>
          <span className="dashAvatar">{dashInitials(a.name)}</span>
          <span className="dashFeedText"><b>{a.name}</b><span>{a.action}</span></span><time>{relTime(a.at)}</time></li>)}</ul>
        : <p className="sub">No staff activity recorded yet.</p>}
      </div>
      <div className="card dashCard">
        <div className="dashHead"><h3>Recent transactions</h3>
          {extra.names.includes("Transactions") && <a className="dashMore" href={href("Transactions")}>View all<ArrowRight size={13} /></a>}</div>
        {txs.length ? <ul className="dashFeed">{txs.slice(0, 5).map(t => <li key={t.ref}>
          <span className="dashAvatar">{dashInitials(t.customer)}</span>
          <span className="dashFeedText"><b>{t.party}</b><span>{t.customer} · {words(t.kind)} · {relTime(t.created)}</span></span>
          <span className="dashFeedAmt"><b>{money(t.amount, t.currency)}</b><State v={t.status} /></span></li>)}</ul>
        : <p className="sub">No transactions yet.</p>}
      </div>
    </div>
    {quick.length > 0 && <div className="card dashQuickCard">
      <div className="dashHead"><div><h3>Quick links</h3><p className="sub">Manage the platform</p></div></div>
      <div className="dashQuickGrid">{quick.map(([name, Icon, count]) => <a key={name} className="dashQuick" href={href(name)} data-quick={name}>
        <span className="dashQuickIcon"><Icon size={18} /></span><span className="dashQuickLabel">{name}</span>
        {count ? <b className="dashQuickBadge">{count}</b> : null}<ChevronRight size={15} className="dashQuickChev" /></a>)}</div>
    </div>}
  </div>;
}

const PAGES = {
  "Notifications": Notifications,
  "System settings": SystemSettings,
  "Overview": Dashboard,
  "Customers": Customers,
  "Wallet management": ({data, run}) => <>
    <Stats items={[["Held in USD wallets", usd(data.customers.reduce((s, c) => s + c.usd, 0))], ["Held in CDF wallets", money(data.customers.reduce((s, c) => s + c.cdf, 0), "CDF")], ["Frozen wallets", data.customers.filter(c => c.status !== "active").length]]} />
    <Table name="wallets" rows={data.customers} columns={["Customer", "Phone", "USD account", "CDF account", "Status"]} cells={c => [c.name, c.phone, usd(c.usd), money(c.cdf, "CDF"), c.status]}
      detail={c => <><p className="sub">Freezing keeps the money in the wallet and stops payments out. Balances cannot be typed over: every change comes from a payment or a refund.</p><Accounts c={c} run={run} noun="wallet" /></>} />
  </>,
  "KYC verification": ({data, run, done, blocks}) => <>
    {blocks}
    {data.customers.some(c => c.kyc === "verified") && <Card title="Verified customers">{data.customers.filter(c => c.kyc === "verified").map(c => <div key={c.id} className="vrow"><b>{c.name} · {c.phone}</b>
      <Fields name="revoke" label="Remove verification" fields={[["reason", "Reason (the customer sees it)"]]} onSubmit={v => run("kyc_revoke", {id: c.id, reason: v.reason}, `${c.name}: verification removed.`)} /></div>)}</Card>}
  </>,
  "Transactions": ({data}) => <><Stats items={[["Payments", data.txs.length], ["Successful volume", sum(data.txs.filter(t => t.status === "succeeded"))], ["Failed", data.txs.filter(t => t.status === "failed").length]]} /><TxTable name="transactions" rows={data.txs} /></>,
  "Transfers & payouts": ({data}) => { const rows = data.txs.filter(t => t.kind === "transfer"), wallet = rows.filter(t => t.provider === "lipa");
    return <><Stats items={[["LIPA transfers", wallet.length], ["Mobile money payouts", rows.length - wallet.length], ["Waiting for operator", rows.filter(t => t.status === "pending").length]]} /><TxTable name="transfers" rows={rows} /></> },
  "Merchants": ({data, run}) => <Table name="merchants" id={m => m.code} rows={data.merchants} columns={["Code", "Name", "Payments", "Unsettled", "Status"]}
    cells={m => [m.code, m.name, data.txs.filter(t => t.kind === "merchant" && t.account === m.code && t.status === "succeeded").length, both(m.usd, m.cdf), m.active ? "active" : "suspended"]}
    detail={m => <><p className="sub">A suspended merchant cannot be paid. Money already owed stays until you settle it.</p>
      <div className="acts"><Act data-do="merchant" danger={m.active} run={() => run("merchant_status", {code: m.code, active: !m.active}, `${m.name}: ${m.active ? "suspended" : "active"}.`)}>{m.active ? "Suspend merchant" : "Reactivate merchant"}</Act>
        <a className="mini" href={href("Settlements")}>Settlements</a></div></>} />,
  "Agents": Agents,
  "Payment providers": ({data, extra, run}) => <div className="cards">{PROVIDERS.map(([id, name]) => {
    const rows = data.txs.filter(t => t.provider === id), done = rows.filter(t => t.status !== "pending"), ok = rows.filter(t => t.status === "succeeded"), on = !extra.off.includes(id);
    return <Card key={id} title={name}><State v={on ? "active" : "paused"} />
      <Info rows={[["Connection", "Configured"], ["Payments", rows.length], ["Success rate", done.length ? `${Math.round(100 * ok.length / done.length)}%` : "—"], ["Volume", sum(ok)]]} />
      {extra.names.includes("Payment services") && <Act data-provider={id} danger={on} run={() => run.service(id, !on, name)}>{on ? "Pause provider" : "Resume provider"}</Act>}</Card>;
  })}</div>,
  "Settlements": ({data, run}) => <>
    <Asks rows={data.asks.filter(a => a.kind === "settle")} run={run} />
    <div className="cards">{data.merchants.map(m => <Card key={m.code} title={m.name}><div className="rate">{both(m.usd, m.cdf)}</div><p className="sub">waiting to be paid to the merchant</p>
      {m.usd > 0 || m.cdf > 0 ? <Fields name={"settle-" + m.code} label="Mark as settled" fields={[["bank_ref", "Bank transfer reference"]]} onSubmit={v => run("settle", {code: m.code, bank_ref: v.bank_ref}, `${m.name} settled.`)} />
        : <p className="sub">Nothing to settle.</p>}</Card>)}</div>
    <p className="sub">Send the bank transfer yourself, then record its reference here. No bank is connected.</p>
    <Table name="settlements" rows={data.settlements} columns={["Date", "Merchant", "Amount", "Bank reference", "By"]} cells={s => [when(s.at), s.code, both(s.usd, s.cdf), s.bank_ref, s.who]} />
  </>,
  "Fees & tariffs": ({data, run}) => { const f = data.fees; return <>
    <Card title="Change fees"><p className="sub">New prices apply to the next payment, and customers get a message.</p>
      <Fields key={JSON.stringify(f)} name="fees" label="Save fees" fields={[["mobile_bp", "Mobile money payout (%)", "text", f.mobile_bp / 100], ["mobile_min", "Mobile money minimum ($)", "text", f.mobile_min / 100], ["bill_flat", "Bill payment ($)", "text", f.bill_flat / 100], ["airtime_bp", "Airtime & data (%)", "text", f.airtime_bp / 100]]}
        onSubmit={async v => { const body = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, String(x).trim() === "" ? -1 : Math.round(Number(String(x).replace(",", ".")) * 100)])); await run("fees", body, "Fees saved."); return false }} /></Card>
    <Card title="What a customer pays on $100"><Info rows={[["LIPA transfer", "Free"], ["Mobile money payout", usd(Math.max(f.mobile_min, Math.floor((10000 * f.mobile_bp + 5000) / 10000)))], ["Bill payment", usd(f.bill_flat)], ["Airtime & data", usd(Math.floor((10000 * f.airtime_bp + 5000) / 10000))], ["Merchant payment", "Free"]]} /></Card>
  </> },
  "Offers & campaigns": ({data, run}) => { const options = data.merchants.map(m => [m.code, m.name]);
    const form = (o, done) => <Fields name="offer" label={o.id ? "Save changes" : "Publish offer"} fields={[["merchant", "Merchant", "text", o.merchant || options[0]?.[0], options], ["title", "Offer", "text", o.title], ["detail", "How it works", "text", o.detail]]}
      onSubmit={v => run("offer_save", {id: o.id, ...v}, done)} />;
    return <>
      <Card title="New offer">{form({}, "Offer published.")}</Card>
      <Table name="offers" rows={data.offers} columns={["Merchant", "Offer", "Status"]} cells={o => [o.merchant, o.title, o.active ? "active" : "paused"]}
        detail={o => <>{form(o, "Offer updated.")}<div className="acts"><Act data-do="toggle" run={() => run("offer_toggle", {id: o.id, active: !o.active}, o.active ? "Offer paused." : "Offer published.")}>{o.active ? "Pause" : "Publish"}</Act>
          <Act data-do="delete" danger run={() => run("offer_delete", {id: o.id}, "Offer deleted.")}>Delete</Act></div></>} />
      <p className="sub">Offers are shown to customers. Discounts are not yet applied to payments.</p>
    </> },
  "Fraud & disputes": ({data, blocks}) => <>{blocks}<h3>Declined payments</h3><TxTable name="declined" rows={data.txs.filter(t => t.status === "failed")} /></>,
  "Reports & analytics": Reports,
  "Ratings": ({data}) => { const n = data.ratings.length; return <>
    <Stats items={[["Average", n ? (data.ratings.reduce((s, r) => s + r.stars, 0) / n).toFixed(1) : "—"], ["Ratings", n]]} />
    <Card title="Spread"><Bars rows={[5, 4, 3, 2, 1].map(s => [`${s} star${s > 1 ? "s" : ""}`, data.ratings.filter(r => r.stars === s).length])} /></Card>
    <Table name="ratings" id={r => r.name + r.at} rows={data.ratings} columns={["Date", "Name", "Stars", "Comment"]} cells={r => [when(r.at), r.name, `${r.stars} / 5`, r.comment || "—"]}
      filters={[["All", () => true], ["4–5", r => r.stars > 3], ["3", r => r.stars === 3], ["1–2", r => r.stars < 3]]} />
  </> },
  "Support messages": ({data, run}) => <Table name="support" rows={data.support} columns={["Date", "Name", "Topic", "Message", "Status"]}
    cells={s => [when(s.at), s.name, words(s.topic), s.message.length > 40 ? s.message.slice(0, 40) + "…" : s.message, s.status]}
    filters={[["Open", s => s.status === "open"], ["Answered", s => s.status === "answered"], ["Closed", s => s.status === "closed"], ["All", () => true]]}
    detail={s => <><p className="quote">“{s.message}”</p><p className="sub">{s.phone}{s.ref ? ` · ${s.ref}` : ""}</p>{s.reply && <p className="quote reply">{s.reply}</p>}
      <Fields name="reply" label="Send reply" fields={[["reply", "Reply (arrives in the customer's notifications)"]]} onSubmit={v => run("support_reply", {id: s.id, reply: v.reply}, "Reply sent.")} />
      <div className="acts"><Act data-do="close" run={() => run("support_status", {id: s.id, status: s.status === "closed" ? "open" : "closed"}, "Updated.")}>{s.status === "closed" ? "Reopen" : "Close"}</Act></div></>} />,
  "Staff & permissions": Staff,
  "Audit logs": ({data}) => <Audit data={data} />,
  "System messages": ({data, run}) => <>
    <Card title="Send a message"><Message customers={data.customers} run={run} /></Card>
    <Table name="messages" id={m => m.id} rows={data.messages} columns={["Date", "To", "Title", "Message"]} cells={m => [when(m.at), m.to_name || "All customers", m.title, m.body]} />
  </>,
  "Payment services": ({blocks, run, extra}) => { const items = extra.services || [], total = items.length, off = items.filter(s => !s.active).length, on = total - off;
    return <><div className="card svcControl" data-svc-control="">
      <div className="svcControlText"><h3>Global control</h3>
        <p>Pause every service at once for maintenance or an incident. Payments already in progress still complete — customers only see new payments refused.</p></div>
      <div className="svcControlScore"><b>{total ? `${on}/${total}` : "—"}</b><span>available</span>
        <div className="svcMeter"><i style={{width: total ? `${100 * on / total}%` : "0%"}} /></div>
        <small>{off ? `${off} paused` : "Nothing paused"}</small></div>
      <div className="svcControlActs">
        <Act data-do="pause-all" danger disabled={!total || !on} run={() => run("services_all", {active: false}, "All services paused.")}>Pause all services</Act>
        <Act data-do="resume-all" disabled={!total || !off} run={() => run("services_all", {active: true}, "All services resumed.")}>Resume all</Act>
      </div>
    </div>{blocks}</>; },
};

function Reports({data}) {
  const [days, setDays] = useState(30);
  const since = days === 1 ? new Date().setHours(0, 0, 0, 0) / 1000 : days ? Date.now() / 1000 - days * 86400 : 0;
  const rows = data.txs.filter(t => t.created >= since), ok = rows.filter(t => t.status === "succeeded");
  const groups = [...new Set(ok.map(t => `${t.kind}|${t.currency}`))].map(key => { const list = ok.filter(t => `${t.kind}|${t.currency}` === key); return {key, kind: words(list[0].kind), currency: list[0].currency, count: list.length,
    volume: list.reduce((s, t) => s + t.amount, 0), fees: list.reduce((s, t) => s + t.fee, 0)} });
  return <>
    <div className="chips range">{[[1, "Today"], [7, "7 days"], [30, "30 days"], [0, "All time"]].map(([n, label]) => <button key={n} type="button" data-days={n} aria-pressed={days === n} onClick={() => setDays(n)}>{label}</button>)}</div>
    <Stats items={[["Successful payments", ok.length], ["Volume", sum(ok)], ["Fee revenue", sum(ok, "fee")], ["Failed", rows.filter(t => t.status === "failed").length]]} />
    <Card title="Payments by type"><Bars rows={[...new Set(ok.map(t => t.kind))].map(k => [words(k), ok.filter(t => t.kind === k).length])} />{!ok.length && <p className="sub">No payments in this period.</p>}</Card>
    <Table name="report" id={g => g.key} rows={groups} columns={["Type", "Currency", "Count", "Volume", "Fees"]} cells={g => [g.kind, g.currency, g.count, money(g.volume, g.currency), money(g.fees, g.currency)]} />
  </>;
}

export default function AdminPage({name, data, pages, done, blocks, security, me, renderCase, confirmAction}) {
  const Page = PAGES[name];
  const secureAct = async (action, body) => {
    let extra = {};
    if (CRUCIAL[action] && confirmAction) {
      const auth = await confirmAction(CRUCIAL[action]);
      if (!auth) return {cancelled: true};
      extra = auth;
    }
    return {out: await act(action, {...body, ...extra})};
  };
  const attempt = async (work, message) => { try { await work(); done(message); return true } catch (e) { done(e.message, true); return false } };
  const run = async (action, body, message) => {
    try {
      const res = await secureAct(action, body);
      if (res.cancelled) return false;
      done(message);
      return true;
    } catch (e) { done(e.message, true); return false }
  };
  run.mine = async (action, body) => {
    try { const r = await api("portal/do", {action, ...body}, portalToken); done(r.message); return true } catch (e) { done(e.message, true); return false }
  };
  run.ask = async (action, body) => {                       // for actions that answer with something to show
    try {
      const res = await secureAct(action, body);
      if (res.cancelled) return null;
      done(res.out.message || "Saved.");
      return res.out;
    } catch (e) { done(e.message, true); return null }
  };
  run.fail = message => { done(message, true); return false };
  run.service = (id, active, label) => attempt(() => api("admin/service", {id, active}, portalToken), `${label}: ${active ? "resumed" : "paused"}.`);
  const all = k => Object.values(pages).flat().find(b => b.type === k)?.items || [];
  const services = all("services");
  const extra = {owner: security.owner, renderCase, requests: data.pin_requests, cases: all("disputes"), pages, security, me, names: Object.keys(pages), kycPending: all("kyc").filter(x => x.status === "pending").length, disputesOpen: all("disputes").filter(x => x.status === "open").length,
    services, off: services.filter(s => !s.active).map(s => s.id)};
  return Page ? <Page data={data} run={run} done={done} blocks={blocks} extra={extra} /> : blocks;
}
