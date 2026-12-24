// Audit logs: who did what, sorted into kinds, with the sensitive moments pulled to the front.
import {useState} from "react";
import {AlertTriangle, ArrowLeft, Download, Search} from "lucide-react";
import {exportCsv} from "./Admin.jsx";

// first match wins: [category, sensitive?, why it matters, pattern]
const RULES = [
  ["Sign-ins", false, "", /^signed in$/i],
  ["Support & messages", false, "", /^(asked|message|announcement|replied|support message)/i],
  ["Content", false, "", /^(saved |deleted )?offer\b/i],
  ["Identity", true, "Private identity documents were opened", /viewed identity/i],
  ["Identity", true, "A verification was removed or refused", /verification removed|identity rejected/i],
  ["Security", true, "Changes how someone signs in", /\bpin\b|password|reset code|two-factor/i],
  ["Team & access", true, "Changes who can do what", /staff|team member|permission|access|added .* to the team/i],
  ["Money", true, "Money was moved, returned or credited", /refund|released|returned|settled|float|cash (in|out)|commission|credit|wrong transfer|corrected/i],
  ["Accounts", true, "An account was restricted", /blocked|suspended|frozen|freeze|froze|deactivat|remov|delet/i],
  ["Pricing & settings", true, "Changes what customers pay or can use", /fee|exchange rate|tariff|paused|activated|provider/i],
  ["Identity", false, "", /identity|kyc|verif/i],
  ["Support & messages", false, "", /message|support|transcript|statement|request|contact details|help/i],
  ["Accounts", false, "", /account|agent|merchant|customer|signed out|validated/i],
  ["Content", false, "", /offer|banner|campaign/i],
];
const classify = a => { const [kind, flag, why] = RULES.find(r => r[3].test(a.action)) || ["Other", false, ""]; return {...a, kind, flag, why, ref: a.action.match(/LP-[A-Z0-9-]+/i)?.[0]} };
const roleOf = a => a.role === "admin" ? a.title || (a.phone === "+243990000001" ? "Owner" : "Staff") : a.role ? a.role[0].toUpperCase() + a.role.slice(1) : "Staff";
const full = s => new Date(s * 1000).toLocaleString("en-GB", {weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit"});
const clock = s => new Date(s * 1000).toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit"});
const dayName = s => { const d = new Date(s * 1000).toDateString(), now = Date.now();
  return d === new Date(now).toDateString() ? "Today" : d === new Date(now - 864e5).toDateString() ? "Yesterday" : new Date(s * 1000).toLocaleDateString("en-GB", {weekday: "long", day: "numeric", month: "long"}) };
const ago = s => { const m = Math.max(0, Math.round((Date.now() / 1000 - s) / 60)); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago` };
const night = s => { const h = new Date(s * 1000).getHours(); return h >= 22 || h < 6 };
const initials = n => n.split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
const who = a => a.phone || a.name;
const PERIODS = [["Today", () => new Date().setHours(0, 0, 0, 0) / 1000], ["7 days", () => Date.now() / 1000 - 7 * 86400], ["30 days", () => Date.now() / 1000 - 30 * 86400], ["All", () => 0]];
const count = (rows, key) => rows.reduce((m, r) => m.set(r[key], (m.get(r[key]) || 0) + 1), new Map());

// patterns worth a human look, worked out from the log itself
function signals(rows) {
  const out = [], people = new Map();
  rows.forEach(r => people.set(who(r), [...(people.get(who(r)) || []), r]));
  for (const [key, list] of people) {
    const name = list[0].name, moved = list.filter(r => r.flag);
    const burst = moved.find((r, i) => moved[i + 4] && r.at - moved[i + 4].at < 600);
    if (burst) out.push({key, name, text: "5 or more sensitive actions within 10 minutes"});
    const looks = list.filter(r => /viewed identity/i.test(r.action)).length;
    if (looks >= 3) out.push({key, name, text: `Opened identity documents ${looks} times`});
    const late = moved.filter(r => night(r.at)).length;
    if (late) out.push({key, name, text: `${late} sensitive action${late > 1 ? "s" : ""} between 22:00 and 06:00`});
  }
  return out;
}

const save = rows => exportCsv("audit", ["Date", "Who", "Role", "Category", "Sensitive", "Action"], rows.map(a => [full(a.at), a.name, roleOf(a), a.kind, a.flag ? "Yes" : "", a.action]));

function Timeline({rows, all, person, limit, more}) {
  const [open, setOpen] = useState(null);
  let last = "";
  if (!rows.length) return <p className="sub">Nothing matches these filters.</p>;
  return <ol className="trail">{rows.slice(0, limit).map((a, i) => { const key = a.id ?? a.at + a.action, head = dayName(a.at), show = head !== last; last = head;
    const related = open === key && a.ref ? all.filter(x => x.ref === a.ref && x !== a) : [];
    const around = open === key ? all.filter(x => x !== a && who(x) === who(a) && Math.abs(x.at - a.at) < 900).slice(0, 4) : [];
    return <li key={key + ":" + i}>{show && <h4>{head}</h4>}
      <button type="button" className={"event" + (a.flag ? " flag" : "")} data-event="" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>
        <time>{clock(a.at)}</time><span><b>{a.action}</b><small>{a.name} · {roleOf(a)}</small></span><em>{a.kind}</em></button>
      {open === key && <div className="eventmore" data-eventmore="">
        <dl className="info">{[["Exact time", full(a.at)], ["Done by", `${a.name} (${roleOf(a)})`], ["Number", a.phone || "—"], ["Category", a.kind], ["Reference", a.ref || "—"], ["Why it is marked", a.why || "Routine action"]]
          .map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {related.length > 0 && <><b>Same transaction</b><ul>{related.map((x, n) => <li key={n}>{full(x.at)} — {x.name}: {x.action}</li>)}</ul></>}
        {around.length > 0 && <><b>Same person, within 15 minutes</b><ul>{around.map((x, n) => <li key={n}>{clock(x.at)} — {x.action}</li>)}</ul></>}
        {!person && <button type="button" className="mini" data-do="open-person" onClick={() => more(who(a))}>See everything by {a.name}</button>}
      </div>}
    </li> })}</ol>;
}

export default function Audit({data}) {
  const all = data.audit.map(classify);
  const [view, setView] = useState("people"), [period, setPeriod] = useState(3), [kind, setKind] = useState(""), [q, setQ] = useState(""), [flagged, setFlagged] = useState(false), [person, setPerson] = useState(null), [limit, setLimit] = useState(30);
  const since = PERIODS[period][1](), needle = q.trim().toLowerCase();
  const inPeriod = all.filter(a => a.at >= since);
  const rows = inPeriod.filter(a => (!person || who(a) === person) && (!kind || a.kind === kind) && (!flagged || a.flag) && (!needle || `${a.action} ${a.name} ${a.phone || ""} ${roleOf(a)}`.toLowerCase().includes(needle)));
  const people = [...new Set(rows.map(who))].map(key => { const list = rows.filter(a => who(a) === key); return {key, list, a: list[0]} });
  const open = key => { setPerson(key); setKind(""); setQ(""); setFlagged(false); setLimit(30); window.scrollTo(0, 0) };
  const theirs = person ? inPeriod.filter(a => who(a) === person) : inPeriod;
  const kinds = [...count(theirs, "kind")].sort((a, b) => b[1] - a[1]);
  const alerts = signals(inPeriod).filter(s => !person || s.key === person);
  const me = person && all.find(a => who(a) === person);
  const member = person && [...(data.staff || []), ...(data.agents || [])].find(s => s.phone === person);
  const bars = person && Array.from({length: 14}, (_, i) => { const d = new Date(Date.now() - (13 - i) * 864e5); return {d, n: all.filter(a => who(a) === person && new Date(a.at * 1000).toDateString() === d.toDateString()).length} });
  const top = Math.max(1, ...(bars || []).map(b => b.n));

  return <div className="audit" data-audit="">
    {person && me && <div className="card auditperson" data-person={person}>
      <div className="teamhead"><button type="button" className="mini" data-do="back-audit" onClick={() => open(null)}><ArrowLeft size={14} />Everyone</button>
        <span className="face">{initials(me.name)}</span><div><h3>{me.name}</h3><p className="sub">{roleOf(me)} · {me.phone || "no number"}{me.status && ` · ${me.status === "active" ? "Active" : "Suspended"}`}</p></div></div>
      <dl className="info">{[["Last activity", full(me.at)], ["First on record", full(all.filter(a => who(a) === person).at(-1).at)], ["Signed in on", member?.devices != null ? `${member.devices} device${member.devices === 1 ? "" : "s"}` : "—"],
        ["Can open", me.role !== "admin" ? `Own ${me.role} portal` : member ? member.perms ? member.perms.join(", ") : "Everything (owner)" : "—"]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="spark" role="img" aria-label="Actions per day, last 14 days">{bars.map((b, i) => <i key={i} title={`${b.d.toDateString()}: ${b.n}`} style={{height: `${6 + 44 * b.n / top}px`}} data-on={b.n ? "" : undefined} />)}</div>
      <p className="sub">Actions per day, last 14 days</p>
    </div>}

    <div className="stats">{[["Actions", theirs.length], [person ? "Days active" : "People active", new Set(theirs.map(a => person ? new Date(a.at * 1000).toDateString() : who(a))).size],
      ["Sensitive", theirs.filter(a => a.flag).length], ["Needs attention", alerts.length]].map(([l, n]) => <div className="card" key={l}><span className="sub">{l}</span><b>{n}</b></div>)}</div>

    {alerts.length > 0 && <div className="card attention"><h3><AlertTriangle size={16} />Worth a look</h3>
      {alerts.map((s, i) => <button type="button" key={i} onClick={() => open(s.key)}><b>{s.name}</b><span>{s.text}</span></button>)}</div>}

    <div className="teambar chips">
      <label className="find"><Search size={15} /><input type="search" aria-label="Search audit logs" placeholder="Search a person, action or reference" value={q} onChange={e => setQ(e.target.value)} /></label>
      {PERIODS.map(([l], i) => <button type="button" key={l} aria-pressed={period === i} onClick={() => setPeriod(i)}>{l}</button>)}
      <button type="button" data-do="sensitive" aria-pressed={flagged} onClick={() => setFlagged(!flagged)}>Sensitive only</button>
      {!person && ["people", "timeline"].map(v => <button type="button" key={v} data-view={v} aria-pressed={view === v} onClick={() => setView(v)}>{v === "people" ? "People" : "Timeline"}</button>)}
      <button type="button" data-export="" onClick={() => save(rows)}><Download size={13} />Export</button>
    </div>
    <div className="kinds">{kinds.map(([k, n]) => <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(kind === k ? "" : k)}>{k} <i>{n}</i></button>)}</div>

    {!person && view === "people" ? <div className="members">{people.map(({key, list, a}) => { const n = list.filter(x => x.flag).length;
      return <button type="button" key={key} className="card member" data-row={key} onClick={() => open(key)}>
        <span className="top"><span className="face">{initials(a.name)}</span><span className="who"><b>{a.name}</b><small>{roleOf(a)}</small></span></span>
        <span className="last">{a.action}<small>{ago(a.at)}</small></span>
        <span className="tally"><span>{list.length} action{list.length === 1 ? "" : "s"}</span>{n > 0 && <em>{n} sensitive</em>}</span>
      </button> })}{!people.length && <p className="sub">Nothing matches these filters.</p>}</div>
      : <div className="card"><Timeline rows={rows} all={all} person={person} limit={limit} more={open} />
        {rows.length > limit && <button type="button" className="mini" onClick={() => setLimit(limit + 30)}>Show more ({rows.length - limit})</button>}</div>}
  </div>;
}
