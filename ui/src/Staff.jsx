// Staff & permissions: the team, what each person may open, and the owner's controls over their sign-in.
import {useState} from "react";
import {ArrowLeft, Check, Plus, Search} from "lucide-react";
import {Act, Fields, when} from "./Admin.jsx";

const GROUPS = [
  ["Customers", "Accounts, identity and help", ["Customers", "KYC verification", "Support messages", "Ratings"]],
  ["Money", "Balances, payments and pricing", ["Wallet management", "Transactions", "Transfers & payouts", "Settlements", "Fees & tariffs", "Exchange rates"]],
  ["Partners and growth", "Merchants, agents and campaigns", ["Merchants", "Agents", "Payment providers", "Offers & campaigns", "System messages"]],
  ["Risk and oversight", "Disputes, reports and records", ["Fraud & disputes", "Reports & analytics", "Audit logs", "Payment services"]],
];
const ROLES = [
  ["Customer support", ["Customers", "Support messages", "Ratings"]],
  ["Compliance officer", ["KYC verification", "Customers", "Fraud & disputes", "Audit logs"]],
  ["Finance officer", ["Wallet management", "Transactions", "Transfers & payouts", "Settlements", "Reports & analytics"]],
  ["Operations manager", ["Payment services", "Merchants", "Agents", "Payment providers", "Offers & campaigns", "System messages", "Transactions"]],
  ["Auditor", ["Audit logs", "Reports & analytics"]],
];
const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
const initials = n => n.split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
const roleName = s => !s.perms ? "Owner" : s.title || ROLES.find(([, p]) => same(p, s.perms))?.[0] || "Custom role";
const state = s => s.status === "active" ? "Active" : "Suspended";

function Access({chosen, set, sections}) {
  const toggle = name => set(chosen.includes(name) ? chosen.filter(x => x !== name) : [...chosen, name]);
  return <>
    <div className="rolepick" role="group" aria-label="Role presets">{ROLES.map(([name, perms]) => <button key={name} type="button" data-preset={name} aria-pressed={same(perms, chosen)} onClick={() => set([...perms])}>
      <b>{name}</b><small>{perms.length} sections</small></button>)}</div>
    <div className="permgroups">{GROUPS.map(([title, about, all]) => { const names = all.filter(n => sections.includes(n)), on = names.filter(n => chosen.includes(n)).length;
      return <fieldset key={title}><legend><b>{title}</b><small>{about}</small>
        <button type="button" onClick={() => set(on === names.length ? chosen.filter(x => !names.includes(x)) : [...new Set([...chosen, ...names])])}>{on === names.length ? "Clear" : "All"}</button></legend>
        {names.map(n => <label key={n}><span>{n}</span><input type="checkbox" name={n} checked={chosen.includes(n)} onChange={() => toggle(n)} /></label>)}
      </fieldset> })}</div>
  </>;
}

function NewMember({sections, run, back}) {
  const [chosen, set] = useState([]);
  return <div className="team">
    <div className="card teamhead"><button type="button" className="mini" data-do="back-team" onClick={back}><ArrowLeft size={14} />Team</button><div><h3>Add a team member</h3><p className="sub">Choose a role, adjust the access, then create the account.</p></div></div>
    <div className="card"><h3>1. Access</h3><Access chosen={chosen} set={set} sections={sections} /><p className="sub">{chosen.length} of {sections.length} sections selected.</p></div>
    <div className="card"><h3>2. Person</h3>
      <Fields name="staff" label="Create account" fields={[["name", "Full name"], ["phone", "Mobile number"], ["pin", "Temporary 4-digit PIN", "password"], ["title", "Job title (optional)"]]}
        onSubmit={async v => { const ok = await run("staff_add", {...v, perms: chosen}, `${v.name} can now sign in.`); if (ok) back(); return ok }} />
    </div>
  </div>;
}

function Member({s, sections, run, back}) {
  const [chosen, set] = useState(s.perms || sections), [title, setTitle] = useState(s.title || "");
  const changed = s.perms && (!same(chosen, s.perms) || title !== (s.title || ""));
  return <div className="team" data-member={s.phone}>
    <div className="card teamhead"><button type="button" className="mini" data-do="back-team" onClick={back}><ArrowLeft size={14} />Team</button>
      <span className="face">{initials(s.name)}</span><div><h3>{s.name}</h3><p className="sub">{roleName(s)} · {s.phone}</p></div><span className={"pill " + (s.status === "active" ? "on" : "off")}>{state(s)}</span></div>
    {!s.perms ? <div className="card"><h3>Full access</h3><p className="sub">The owner can open every section, decide refunds and manage the team. This account cannot be changed here. Change its PIN and password in System settings.</p></div>
      : <div className="card"><h3>Access</h3>
        <label className="jobtitle"><span>Job title</span><input name="title" maxLength={40} value={title} placeholder={roleName({...s, title: ""})} onChange={e => setTitle(e.target.value)} /></label>
        <Access chosen={chosen} set={set} sections={sections} />
        <div className="savebar"><span>{chosen.length} of {sections.length} sections{changed ? " · not saved" : ""}</span>
          <button type="button" className="mini solid" data-do="save-access" disabled={!changed} onClick={() => run("staff_update", {id: s.id, perms: chosen, title}, `Access saved for ${s.name}.`)}><Check size={14} />Save changes</button></div>
      </div>}
    {s.perms && <div className="card"><h3>Security</h3>
      <p className="sub">{s.devices ? `Signed in on ${s.devices} device${s.devices > 1 ? "s" : ""}.` : "Not signed in anywhere."} Last seen: {s.seen ? when(s.seen) : "never"}.</p>
      <Fields name="staffpin" label="Set new PIN" fields={[["pin", "New temporary PIN", "password"]]} onSubmit={v => run("staff_pin", {id: s.id, pin: v.pin}, `${s.name} has a new PIN and was signed out.`)} />
      <div className="acts">
        <Act data-do="staff-signout" confirm run={() => run("staff_signout", {id: s.id}, `${s.name} was signed out.`)}>Sign out all devices</Act>
        {s.status === "active" ? <Act data-do="suspend" danger run={() => run("account_status", {id: s.id, status: "blocked"}, `${s.name} is suspended.`)}>Suspend account</Act>
          : <Act data-do="reactivate" confirm run={() => run("account_status", {id: s.id, status: "active"}, `${s.name} is active again.`)}>Reactivate account</Act>}
      </div>
    </div>}
    <div className="card"><h3>Recent activity</h3>{s.activity.length ? <ul className="timeline">{s.activity.map((a, i) => <li key={i}><span>{a.action}</span><small>{when(a.at)}</small></li>)}</ul> : <p className="sub">Nothing yet.</p>}</div>
  </div>;
}

export default function Staff({data, run}) {
  const [open, setOpen] = useState(null), [view, setView] = useState("team"), [q, setQ] = useState(""), [filter, setFilter] = useState("All");
  const team = data.staff.filter(s => s.role === "admin"), sections = data.sections;
  const chosen = team.find(s => s.id === open);
  if (open === "new") return <NewMember sections={sections} run={run} back={() => setOpen(null)} />;
  if (chosen) return <Member key={chosen.id} s={chosen} sections={sections} run={run} back={() => setOpen(null)} />;
  const list = team.filter(s => (filter === "All" || state(s) === filter) && `${s.name} ${s.phone} ${roleName(s)}`.toLowerCase().includes(q.toLowerCase()));
  return <div className="team">
    <div className="stats">{[["Team members", team.length], ["Active", team.filter(s => s.status === "active").length], ["Suspended", team.filter(s => s.status !== "active").length], ["Signed in now", team.filter(s => s.devices).length]]
      .map(([k, v]) => <div className="card" key={k}><span>{k}</span><b>{v}</b></div>)}</div>
    <div className="teambar">
      <label className="find"><Search size={15} /><input type="search" aria-label="Search the team" placeholder="Search name, number or role" value={q} onChange={e => setQ(e.target.value)} /></label>
      <div className="chips">{["All", "Active", "Suspended"].map(f => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</button>)}</div>
      <div className="chips">{[["team", "Team"], ["matrix", "Access matrix"]].map(([k, n]) => <button key={k} type="button" data-view={k} aria-pressed={view === k} onClick={() => setView(k)}>{n}</button>)}</div>
      <button type="button" className="mini solid" data-do="add-member" onClick={() => setOpen("new")}><Plus size={14} />Add member</button>
    </div>
    {view === "team" ? <div className="members">{list.map(s => <button type="button" className="card member" key={s.id} data-row={s.phone} onClick={() => setOpen(s.id)}>
      <span className="top"><span className="face">{initials(s.name)}</span><span className="who"><b>{s.name}</b><small>{s.phone}</small></span><i className={"dot " + (s.status === "active" ? "on" : "off")} title={state(s)} /></span>
      <span className="role">{roleName(s)}</span>
      <span className="meter"><i style={{width: 100 * (s.perms ? s.perms.length : sections.length) / sections.length + "%"}} /></span>
      <small>{s.perms ? `${s.perms.length} of ${sections.length} sections` : "Full access"} · {s.seen ? "seen " + when(s.seen) : "never signed in"}</small>
    </button>)}{!list.length && <p className="sub">Nobody matches.</p>}</div>
      : <div className="card scroll"><table className="matrix"><thead><tr><th>Section</th>{list.map(s => <th key={s.id}>{s.name}</th>)}</tr></thead>
        <tbody>{GROUPS.flatMap(([title, , names]) => [<tr key={title} className="group"><th colSpan={list.length + 1}>{title}</th></tr>,
          ...names.filter(n => sections.includes(n)).map(n => <tr key={n}><td>{n}</td>{list.map(s => <td key={s.id}>{!s.perms || s.perms.includes(n) ? <Check size={15} aria-label="Yes" /> : <span aria-label="No">–</span>}</td>)}</tr>)])}</tbody></table></div>}
    <p className="sub">Merchants and agents sign in to their own portals; manage them under Merchants and Agents. Only the owner can manage the team and decide refunds.</p>
  </div>;
}
