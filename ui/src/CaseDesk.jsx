// The case desk: everything needed to solve a blocked transaction and help both people, on one screen.
// The same desk runs the alarm test as a practice case, where nothing real changes.
import {useEffect, useState} from "react";
import {Check, MessageSquare, Phone, ShieldAlert, Snowflake, X} from "lucide-react";
import {api, portalToken} from "./lib.js";

const PRACTICE = {id: "test", ref: "LP-PRACTICE", status: "open", amount: "$20.00", held: "$20.00", date: "just now", sender: "Sample sender", sender_phone: "+243990000111",
  recipient: "Sample recipient", recipient_phone: "+243990000222", reason: "I sent the money to the wrong number.", reply: null, mobile: false, waiting: false, partial: false};
const TEMPLATES = {
  sender: c => `We received your report on ${c.ref} (${c.amount}). The money is held while we check. Please tell us who you meant to pay.`,
  recipient: c => `${c.sender} reports that ${c.amount} (${c.ref}) was sent to you by mistake. Please reply in the app with your side.`,
};

export default function CaseDesk({item, practice, customers, owner, canMessage, canFreeze, close, changed}) {
  const [sim, setSim] = useState(PRACTICE);
  const c = practice ? sim : item;
  const [done, setDone] = useState({}), [writing, setWriting] = useState(null), [text, setText] = useState("");
  const [heard, setHeard] = useState({}), [note, setNote] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { const key = e => e.key === "Escape" && close(); addEventListener("keydown", key); return () => removeEventListener("keydown", key) }, []);
  if (!c) return null;
  const person = which => customers.find(x => x.phone === c[which + "_phone"]);
  const open = c.status === "open";

  const work = async (key, real) => {
    setError(""); setBusy(true);
    try { if (!practice) { await real(); changed() } setDone(d => ({...d, [key]: true})); return true }
    catch (e) { setError(e.message); return false }
    finally { setBusy(false) }
  };
  const admin = (action, body) => api("admin/do", {action, ...body}, portalToken);
  const send = async () => {
    const who = person(writing);
    if (await work("msg-" + writing, () => admin("message", {id: who.id, title: `About ${c.ref}`, body: text}))) setWriting(null);
  };
  const decide = async action => {
    if (practice) {
      if (!heard.s || !heard.r) return setError("Consult both the sender and the recipient first.");
      if (note.trim().length < 5) return setError("Write a short note explaining the decision.");
      setError(""); return setSim({...sim, status: action === "refund" ? "refunded" : "released", note});
    }
    await work("decided", () => api("admin/dispute", {id: c.id, action, note, sender_heard: !!heard.s, recipient_heard: !!heard.r, operator_returned: !!heard.o}, portalToken));
  };

  const next = !open ? "Solved." : !done["msg-sender"] && !heard.s ? "Contact the sender and hear what happened."
    : !done["msg-recipient"] && !heard.r && !c.reply ? "Contact the recipient for their side." : !heard.s || !heard.r ? "Tick the two boxes once you have heard both sides."
    : "Refund the sender or release the money to the recipient.";

  const Person = ({which, label}) => { const who = practice ? {status: done["freeze"] ? "frozen" : "active"} : person(which), phone = c[which + "_phone"];
    return <div className="deskperson" data-person={which}>
      <small>{label}</small><b>{c[which]}</b><span>{phone}</span>
      <p>{which === "sender" ? `“${c.reason}”` : c.reply ? `“${c.reply}”` : "No answer in the app yet."}</p>
      <div className="deskbtns">
        {phone && <a className="deskbtn" href={"tel:" + phone} data-do={"call-" + which}><Phone size={14} />Call</a>}
        {canMessage && (practice || person(which)) && <button type="button" className="deskbtn" data-do={"message-" + which} onClick={() => { setWriting(which); setText(TEMPLATES[which](c)) }}>
          {done["msg-" + which] ? <Check size={14} /> : <MessageSquare size={14} />}{done["msg-" + which] ? "Message sent" : "Message"}</button>}
        {which === "recipient" && open && canFreeze && who && !c.mobile && <button type="button" className="deskbtn" data-do="freeze-recipient" disabled={busy || who.status !== "active"}
          onClick={() => work("freeze", () => admin("account_status", {id: who.id, status: "frozen"}))}><Snowflake size={14} />{who.status === "active" ? "Freeze their payments" : "Payments " + who.status}</button>}
      </div>
    </div>;
  };

  return <div className="deskback" onClick={e => e.target === e.currentTarget && close()}>
    <div className="desk" role="dialog" aria-modal="true" aria-label="Case desk" data-desk={c.ref}>
      <header>
        <ShieldAlert size={24} />
        <div><b>Blocked transaction · {c.amount}</b><span>{c.ref} · {c.date}</span></div>
        <button type="button" aria-label="Close" data-do="close-desk" onClick={close}><X size={18} /></button>
      </header>
      {practice && <p className="deskpractice">Practice run. Nothing real is changed and no message is sent.</p>}
      <p className="desknext" data-next=""><b>{open ? "Next step" : "Done"}:</b> {next}</p>
      <p className="deskfact">{c.mobile && !c.waiting && open ? "Mobile money, already sent. Ask the operator to return it before refunding." : <>{c.held} {c.status === "refunded" ? "returned to the sender" : c.status === "released" ? "released to the recipient" : "held safely"}{c.partial && open && !c.mobile ? " (the rest was already spent)" : ""}.</>}</p>

      <h4>1. Contact both people</h4>
      <div className="deskpeople"><Person which="sender" label="Sender (blocked it)" /><Person which="recipient" label="Recipient" /></div>
      {writing && <div className="deskwrite"><label htmlFor="desktext">Message to {c[writing]}</label>
        <textarea id="desktext" rows={3} maxLength={400} value={text} onChange={e => setText(e.target.value)} />
        <div className="deskbtns"><button type="button" className="deskbtn solid" data-do="send-message" disabled={busy} onClick={send}>Send in the app</button>
          <button type="button" className="deskbtn" onClick={() => setWriting(null)}>Cancel</button></div></div>}

      <h4>2. Decide</h4>
      {!open ? <p className="deskresult" data-result={c.status}><Check size={18} />{c.status === "refunded" ? `${c.sender} got the money back.` : c.status === "released" ? `The money went to ${c.recipient}.` : "The sender cancelled the block."}{c.note ? ` Note: ${c.note}` : ""}</p>
        : !owner ? <p className="deskfact">Only the owner can refund or release. Contact both people, then tell the owner.</p> : <>
          <label className="check"><input type="checkbox" name="heard-s" checked={!!heard.s} onChange={e => setHeard({...heard, s: e.target.checked})} /><span>I have consulted the sender</span></label>
          <label className="check"><input type="checkbox" name="heard-r" checked={!!heard.r} onChange={e => setHeard({...heard, r: e.target.checked})} /><span>I have consulted the recipient</span></label>
          {c.mobile && !c.waiting && <label className="check"><input type="checkbox" checked={!!heard.o} onChange={e => setHeard({...heard, o: e.target.checked})} /><span>The operator has returned the money</span></label>}
          <input className="desknote" aria-label="Decision note" placeholder="Decision note (both sides will see it)" maxLength={300} value={note} onChange={e => setNote(e.target.value)} />
          <div className="deskbtns"><button type="button" className="deskbtn solid" data-decide="refund" disabled={busy} onClick={() => decide("refund")}>Refund sender</button>
            <button type="button" className="deskbtn" data-decide="release" disabled={busy} onClick={() => decide("release")}>Release to recipient</button></div>
        </>}
      {error && <p className="deskerror" role="alert">{error}</p>}
    </div>
  </div>;
}
