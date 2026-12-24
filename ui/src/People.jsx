// One customer or one agent in full: who they are, what they did, and what the administrator can do about it.
import {useState} from "react";
import {ArrowLeft, Copy, Download, Eye, Mail, Share2, X} from "lucide-react";
import {cents, usd} from "./lib.js";
import {Accounts, Act, Card, Fields, Info, Message, State, Table, money, sum, when, words} from "./Admin.jsx";
import {canShare, download, gmailUrl, mailtoUrl, share, totals} from "./statement.js";

const seen = s => s ? when(s) : "Not signed in";
const Head = ({who, sub, back}) => <div className="card profilehead">
  <button type="button" className="mini" data-do="back-list" onClick={back}><ArrowLeft size={14} />All</button>
  {who.photo ? <img src={who.photo} alt="" /> : <span className="avatar">{who.name.slice(0, 1).toUpperCase()}</span>}
  <div><h3>{who.name}</h3><p className="sub">{sub}</p></div>
  <State v={who.status} />
</div>;

function Draft({draft, close}) {
  const [copied, setCopied] = useState("");
  const copy = () => { const text = `To: ${draft.to}\nSubject: ${draft.subject}\n\n${draft.body}`;
    const by_hand = () => setCopied("Select the text above and copy it.");
    navigator.clipboard ? navigator.clipboard.writeText(text).then(() => setCopied("Copied."), by_hand) : by_hand() };
  return <div className="deskback" onClick={e => e.target === e.currentTarget && close()}><div className="desk draft" role="dialog" aria-label="Email ready to send" data-draft="">
    <header><Mail size={22} /><div><b>Email ready to send</b><span>To {draft.to}</span></div><button type="button" aria-label="Close" onClick={close}><X size={16} /></button></header>
    <p><b>{draft.subject}</b></p>
    <textarea readOnly rows={10} value={draft.body} aria-label="Email text" />
    <div className="acts">
      <a className="mini solid" data-do="gmail" href={gmailUrl(draft)} target="_blank" rel="noreferrer"><Mail size={14} />Open in Gmail</a>
      <a className="mini" href={mailtoUrl(draft)} target="_blank" rel="noreferrer">Other mail app</a>
      <button type="button" className="mini" data-do="copy-email" onClick={copy}><Copy size={14} />Copy text</button>
      <button type="button" className="mini" onClick={close}>Done</button>
    </div>
    <p className="sub" role="status">{copied || "The message is not sent until you press Send in your mail app."}</p>
  </div></div>;
}

const day = 86400, PERIODS = [["all", "All time"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["custom", "Choose dates"]];
function Statement({c, ask}) {
  const [period, setPeriod] = useState("all"), [from, setFrom] = useState(""), [to, setTo] = useState(""), [only, setOnly] = useState(false), [note, setNote] = useState(""), [preview, setPreview] = useState(false);
  const range = period === "all" ? {} : period === "custom" ? {from: from ? Date.parse(from + "T00:00") / 1000 : 0, to: to ? Date.parse(to + "T23:59:59") / 1000 : 1e12}
    : {from: Math.floor(Date.now() / 1000 - period * day)};
  const inRange = c.history.filter(t => t.created >= (range.from || 0) && t.created <= (range.to || 1e12));
  const rows = only ? inRange.filter(t => t.status === "succeeded") : inRange;
  const label = period === "custom" ? `${from || "start"} to ${to || "today"}` : PERIODS.find(p => p[0] === period)[1];
  const sums = totals(rows), none = !rows.length;
  const save = async () => { try { await download(c, rows, label); setNote(window.self !== window.top ? "PDF sent to your downloads. If none appears, this preview blocks downloads: open the page directly in your browser." : "PDF saved to your downloads.") }
    catch { setNote("The PDF could not be saved here. Open the page in your browser and try again.") } };
  return <div className="card statement" data-statement="">
    <div className="stmthead"><div><h3>Account statement</h3><p className="sub">Choose a period, check it, then download or email it.</p></div>
      <div className="stmtchips" role="group" aria-label="Period">{PERIODS.map(([k, l]) => <button key={k} type="button" data-period={k} aria-pressed={period === k} onClick={() => { setPeriod(k); setNote("") }}>{l}</button>)}</div></div>
    {period === "custom" && <div className="stmtdates"><label>From<input type="date" name="from" value={from} onChange={e => setFrom(e.target.value)} /></label><label>To<input type="date" name="to" value={to} onChange={e => setTo(e.target.value)} /></label></div>}
    <div className="stmtstats">
      <div><span>Transactions</span><b data-count="">{rows.length}</b></div>
      <div><span>Successful volume</span><b>{sums.map(x => money(x.volume, x.c)).join(" · ") || "—"}</b></div>
      <div><span>Fees</span><b>{sums.map(x => money(x.fees, x.c)).join(" · ") || "—"}</b></div>
      <div><span>Not successful</span><b>{inRange.filter(t => t.status !== "succeeded").length}</b></div>
    </div>
    <label className="check"><input type="checkbox" name="only" checked={only} onChange={e => setOnly(e.target.checked)} /><span>Successful transactions only</span></label>
    <div className="acts">
      <button type="button" className="mini solid" data-do="statement-pdf" disabled={none} onClick={save}><Download size={14} />Download statement (PDF)</button>
      <button type="button" className="mini" data-do="statement-email" disabled={none || !c.email} onClick={() => ask("send_statement", range)}><Mail size={14} />Email statement</button>
      <button type="button" className="mini" data-do="statement-preview" disabled={none} aria-pressed={preview} onClick={() => setPreview(!preview)}><Eye size={14} />{preview ? "Hide preview" : "Preview"}</button>
      {canShare() && !none && <button type="button" className="mini" onClick={() => share(c, rows, label)}><Share2 size={14} />Share</button>}
    </div>
    {none && <p className="sub">No transactions in this period.</p>}
    {!c.email && <div className="stmtemail"><p className="sub">No email address on file. Add one to email the statement.</p>
      <Fields name="stmtemail" label="Save email" fields={[["email", "Email", "email"]]} onSubmit={v => ask("customer_update", {email: v.email, address: c.address || ""})} /></div>}
    <p className="sub" role="status" data-stmtnote="">{note}</p>
    {preview && !none && <div className="scroll paper"><table><thead><tr>{COLUMNS.map(x => <th key={x}>{x}</th>)}</tr></thead>
      <tbody>{rows.map(t => <tr key={t.ref}>{cells(t).map((v, i) => <td key={i}>{v}</td>)}</tr>)}</tbody></table></div>}
  </div>;
}

const CORRECTABLE = ["transfer", "merchant", "request", "bill", "airtime"];
const COLUMNS = ["Reference", "Date", "Type", "Party", "Amount", "Status"];
const cells = t => [t.ref, when(t.created), words(t.kind), t.party, money(t.amount, t.currency), t.status];

export function Customer({c, run, extra, back}) {
  const [checked, setChecked] = useState(false), [draft, setDraft] = useState(null), [photos, setPhotos] = useState(null);
  const ask = async (action, body) => { const out = await run.ask(action, {id: c.id, ...body}); if (out?.compose) setDraft(out.compose); if (out?.photos) setPhotos(out.photos); return Boolean(out) };
  const cases = extra.cases.filter(x => x.sender_phone === c.phone || x.recipient_phone === c.phone);
  const request = extra.requests.find(r => r.user_id === c.id);
  const external = t => !["merchant", "request"].includes(t.kind) && !(t.kind === "transfer" && t.provider === "lipa");
  return <div data-profile={c.phone}>
    <Head who={c} sub={`${c.client_id} · ${c.phone}`} back={back} />
    {draft && <Draft draft={draft} close={() => setDraft(null)} />}
    {request && <div className="card urgentcard" data-pinrequest=""><h3>Asked for help with their PIN</h3><p className="sub">{when(request.at)}. Check who they are, tick the box below, then send the code to their email.</p>
      <div className="acts"><Act data-do="dismiss-request" confirm run={() => ask("close_request")}>Dismiss request</Act></div></div>}
    <div className="settingsgrid">
      <Card title="Client information">
        <Info rows={[["Client ID", c.client_id], ["Mobile number", c.phone], ["Email", c.email || "—"], ["Address", c.address || "—"],
          ["Member since", when(c.since)], ["USD balance", usd(c.usd)], ["CDF balance", money(c.cdf, "CDF")], ["Linked numbers", c.linked.join(", ") || "—"]]} />
        <details><summary>Edit email and address</summary>
          <Fields key={c.email + c.address} name="contact" label="Save details" fields={[["email", "Email", "email", c.email || ""], ["address", "Address", "text", c.address || ""]]}
            onSubmit={v => ask("customer_update", v)} /></details>
      </Card>
      <Card title="Identity (ID and photo)">
        <Info rows={[["Verification", c.kyc], ["Document", c.doc || "Not sent"], ["Profile photo", c.photo ? "Added" : "Not added"]]} />
        {photos ? <div className="kycshots">{photos.map((p, i) => <figure key={i}><img src={p} alt="" /><figcaption>{["ID document", "Face", "Head turned"][i]}</figcaption></figure>)}</div>
          : c.has_photos ? <div className="acts"><Act data-do="photos" run={() => ask("customer_photos")}>Show ID and photos</Act></div>
          : <p className="sub">No ID photos have been sent by this customer.</p>}
      </Card>
      <Card title="Sign-in help">
        <Info rows={[["PIN", c.locked ? "Locked after wrong tries" : "Working"], ["Account password", c.password ? "Set" : "Not set"], ["Two-factor", c.twofa ? "On" : "Off"], ["Signed-in devices", c.devices], ["Last seen", seen(c.seen)]]} />
        <label className="check"><input type="checkbox" name="confirmed" checked={checked} onChange={e => setChecked(e.target.checked)} /><span>I checked this person’s identity</span></label>
        <div className="acts">
          <Act data-do="send-reset" confirm run={() => ask("send_reset", {confirmed: checked})}><Mail size={14} />Email a PIN reset code</Act>
          {(c.password || c.twofa) && <Act data-do="remove-password" danger run={() => ask("remove_password", {confirmed: checked})}>Remove password</Act>}
          {c.devices > 0 && <Act data-do="signout-customer" confirm run={() => ask("signout_customer")}>Sign out devices</Act>}
        </div>
      </Card>
    </div>
    <Card title="Account"><Accounts c={c} run={run} /><details><summary>Send this customer a message</summary><Message one={c.id} run={run} /></details></Card>

    {cases.length > 0 && <><h3>Blocked transactions</h3>{cases.map(x => extra.renderCase(x))}</>}

    <h3>Transactions</h3>
    <Statement c={c} ask={ask} />
    <Table name="history" id={t => t.ref} rows={c.history} columns={COLUMNS} cells={cells}
      filters={[["All", () => true], ["Succeeded", t => t.status === "succeeded"], ["Returned", t => ["refunded"].includes(t.status) || ["refund", "reversal"].includes(t.kind)], ["Pending or failed", t => ["pending", "failed"].includes(t.status)]]}
      detail={t => { const blocked = cases.find(x => x.ref === t.ref && ["open", "refunded"].includes(x.status));
        return <>
          <Info rows={[["Fee", money(t.fee, t.currency)], ["Provider", t.provider], ["Total", money(t.amount + t.fee, t.currency)]]} />
          <div className="acts">
            <button type="button" className="mini" data-do="receipt-pdf" onClick={() => download(c, [t])}><Download size={14} />Download transcript</button>
            <Act data-do="receipt-email" run={() => ask("send_statement", {ref: t.ref})}><Mail size={14} />Email transcript</Act>
          </div>
          {blocked?.status === "open" ? <p className="sub">This transfer is blocked. Decide it in “Blocked transactions” above.</p>
            : !blocked && t.status === "succeeded" && CORRECTABLE.includes(t.kind) && (extra.owner ? <Correct t={t} external={external(t)} run={run} /> : <p className="sub">Only the owner can return a payment.</p>)}
        </>;
      }} />
  </div>;
}

function Correct({t, external, run}) {
  const [returned, setReturned] = useState(false);
  return <details className="correct"><summary>Correct this payment: return the money to the sender</summary>
    {external && <label className="check"><input type="checkbox" name="operator_returned" checked={returned} onChange={e => setReturned(e.target.checked)} /><span>The operator or biller has returned this money to LIPAPay</span></label>}
    <Fields name="correct" label="Return the money" fields={[["reason", "Reason (both sides see it)"]]}
      onSubmit={v => run.ask("correct_tx", {ref: t.ref, reason: v.reason, operator_returned: returned})} />
  </details>;
}

const RULES = [["cash_in", "Cash in"], ["cash_out", "Cash out"], ["float", "Ask for float"]];
const Ticks = ({rules, set}) => <div className="perms">{RULES.map(([k, label]) => <label key={k}><input type="checkbox" name={k} checked={rules[k]} onChange={() => set({...rules, [k]: !rules[k]})} />{label}</label>)}</div>;
const limit = v => { try { return cents(v) } catch { return 0 } };

export function NewAgent({run}) {
  const [rules, set] = useState({cash_in: true, cash_out: true, float: true});
  return <details className="card newagent"><summary>Create a new agent</summary>
    <p className="sub">The new agent can sign in, but cannot handle cash until you validate them.</p>
    <Ticks rules={rules} set={set} />
    <Fields name="agent" label="Create agent" fields={[["name", "Outlet name"], ["phone", "Mobile number"], ["pin", "Temporary 4-digit PIN", "password"], ["address", "Address"], ["national_id", "National ID number"], ["max", "Limit per operation ($)", "text", "1000"]]}
      onSubmit={async ({max, ...v}) => Boolean(await run.ask("agent_create", {...v, rules: {...rules, max: limit(max)}}))} />
  </details>;
}

export function Agent({a, data, run, back}) {
  const [checked, setChecked] = useState(false), [rules, set] = useState(a.rules);
  const rows = data.txs.filter(t => t.phone === a.phone && t.kind.startsWith("cash"));
  const today = rows.filter(t => new Date(t.created * 1000).toDateString() === new Date().toDateString());
  const of = (list, kind) => sum(list.filter(t => t.kind === kind));
  return <div data-profile={a.phone}>
    <Head who={a} sub={`Agent outlet · ${a.phone}`} back={back} />
    {a.status === "pending" && <div className="card urgentcard"><h3>Waiting for validation</h3><p className="sub">Compare the ID number and address with the person’s documents before approving.</p>
      <label className="check"><input type="checkbox" name="confirmed" checked={checked} onChange={e => setChecked(e.target.checked)} /><span>I checked this agent’s identity and outlet</span></label>
      <div className="acts"><Act data-do="approve-agent" confirm run={() => run.ask("agent_approve", {id: a.id, confirmed: checked})}>Validate agent</Act></div></div>}
    <div className="settingsgrid">
      <Card title="Outlet information"><Info rows={[["National ID", a.national_id || "—"], ["Address", a.address || "—"], ["Created", when(a.since)], ["Signed-in devices", a.devices], ["Last seen", seen(a.seen)]]} /></Card>
      <Card title="Monitoring"><Info rows={[["Float", usd(a.usd)], ["Commission waiting", usd(a.commission)], ["Cash in today", of(today, "cash_in")], ["Cash out today", of(today, "cash_out")], ["Cash in, all", of(rows, "cash_in")], ["Cash out, all", of(rows, "cash_out")]]} /></Card>
      <Card title="Access and permissions">
        <Ticks rules={rules} set={set} />
        <Fields key={a.rules.max} name="rules" label="Save permissions" fields={[["max", "Limit per operation ($)", "text", String(a.rules.max / 100)]]}
          onSubmit={async v => { await run.ask("agent_rules", {id: a.id, rules: {...rules, max: limit(v.max)}}); return false }} />
      </Card>
    </div>
    <Card title="Float and account">
      <Fields name="float" label="Add float" fields={[["amount", "Amount in USD", "text"], ["reference", "Cash or bank reference"]]}
        onSubmit={v => { let amount; try { amount = cents(v.amount) } catch (e) { return run.fail(e.message) } return run("agent_float", {id: a.id, amount, reference: v.reference}, `${usd(amount)} added to ${a.name}.`) }} />
      <Accounts c={a} run={run} noun="outlet" />
    </Card>
    <h3>Cash operations</h3>
    <Table name="agent-transactions" id={t => t.ref} rows={rows} columns={["Reference", "Date", "Type", "Customer", "Amount", "Status"]} cells={t => [t.ref, when(t.created), words(t.kind), t.party, money(t.amount, t.currency), t.status]} />
    <Card title="Activity">{a.activity.length ? <Info rows={a.activity.map((x, i) => [when(x.at), <span key={i}>{x.action}</span>])} /> : <p className="sub">Nothing yet.</p>}</Card>
  </div>;
}
