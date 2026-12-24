import {useEffect, useRef, useState} from "react";
import Tick from "./Tick.jsx";
import {notify} from "./notify.js";
import {Clock, Snowflake} from "lucide-react";
import {api, go, money} from "./lib.js";
import {t} from "./i18n.js";
import {Field, Form} from "./ui.jsx";

export const canFreeze = tx => tx.kind === "transfer" && tx.status !== "failed" && Date.now() / 1000 < (tx.freeze_until || 0);

const STATUS = {open: "Blocked · under review", refunded: "Refunded to the sender", released: "Released to the recipient", cancelled: "Block cancelled by the sender"};

// counts down the minutes and seconds that are left
export function Left({until}) {
  const [now, setNow] = useState(Date.now() / 1000);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(timer) }, []);
  const s = Math.max(0, Math.floor(until - now));
  return <b>{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</b>;
}

// A payment with a blocking case no longer reads as successful. null = show it as usual.
export function caseState(me, tx) {
  const c = (me.disputes || []).find(x => x.ref === tx.ref), mine = c?.role === "sender";
  if (c?.status === "refunded") return {tone: "blue", head: mine ? "Payment refunded" : "Returned to the sender", label: "refunded",
    sub: mine ? "An administrator returned the money to you." : "An administrator returned this money to the sender."};
  if (c?.status !== "open") return null;
  if (c.mobile && !c.held) return {tone: "amber", head: "Block requested", label: "block requested",
    sub: "The money had already left. An administrator is working on it."};
  return {tone: "red", head: mine ? "Payment blocked" : "Money blocked", label: "blocked", sub: "Waiting for an administrator’s decision."};
}

// Shown on a receipt: the button to freeze a wrong transfer, or the state of the case for either side.
export function WrongTransfer({tx, me, refresh, autoOpen}) {
  const c = (me.disputes || []).find(x => x.ref === tx.ref);
  const [open, setOpen] = useState(Boolean(autoOpen)), [error, setError] = useState("");
  const box = useRef();
  useEffect(() => { if (autoOpen) box.current?.scrollIntoView({block: "center"}) }, []);
  if (!c) {
    const mobile = tx.provider !== "lipa";
    if (!canFreeze(tx)) return tx.freeze_until ? <>
      <p className="hint" data-final="">{t("The 30 minutes to block have passed. This transfer is considered correct.")}</p>
      <button type="button" className="link" data-report="" onClick={() => go("help")}>{t("Report to request admin intervention")}</button>
    </> : null;
    if (!open) return <button type="button" className="btn alt" data-freeze="" onClick={() => setOpen(true)}><Snowflake size={18} />{t("Block the transaction")} · <Left until={tx.freeze_until} /></button>;
    return (
      <div className="card freezebox" ref={box}>
        <h3>{t("Block the transaction")}</h3>
        <p className="timeleft" role="timer"><Clock size={15} />{t("Time left to block")} <Left until={tx.freeze_until} /></p>
        <p className="sub">{t(!mobile ? "The money still in the recipient’s account is blocked. An administrator speaks to both of you before any refund." : tx.status === "pending" ? "The payment is stopped before it arrives, until an administrator decides." : "The money is already with the mobile money operator. An administrator will ask the operator to return it. This is not guaranteed.")}</p>
        <Form label={t("Block and report to the admin")} onSubmit={async f => { await api("dispute", {...f, ref: tx.ref}); refresh() }}>
          <label htmlFor="reason">{t("What happened?")}</label><textarea id="reason" name="reason" rows={3} maxLength={300} />
          <Field label={t("Security PIN")} name="pin" type="password" inputMode="numeric" maxLength={4} autoComplete="off" />
        </Form>
        <button type="button" className="link" onClick={() => setOpen(false)}>{t("Not now")}</button>
      </div>
    );
  }
  const mine = c.role === "sender";
  return (
    <div className={"card freezebox " + c.status} data-dispute={c.status}>
      <h3><Snowflake size={17} /> {t(STATUS[c.status])}</h3>
      {c.status === "open" && (c.held > 0 ? <p>{t(c.mobile ? "Payment stopped:" : mine ? "Blocked in the recipient’s account:" : "Blocked in your account:")} <b>{money(c.held, c.currency)}</b></p> :
        <p>{t("Reported to the administrator. Waiting for their intervention.")}</p>)}
      {c.status === "open" && !mine && <p className="sub">{c.other} {t("says this was sent by mistake. An administrator will speak to both of you.")}</p>}
      <p className="sub">{t("Sender’s explanation")}: “{c.reason}”</p>
      {c.reply && !c.mobile && <p className="sub">{t("Recipient’s answer")}: “{c.reply}”</p>}
      {c.status === "open" && <p className="sub"><b>{t("Only a LIPAPay administrator can refund this money.")}</b></p>}
      {c.note && <p className="sub">{t("Administrator’s note")}: {c.note}</p>}
      {c.status === "open" && !mine && <Form key={c.reply} label={t("Send my answer")} onSubmit={async f => { await api("dispute/reply", {...f, id: c.id}); refresh() }}>
        <label htmlFor="reply">{t("Your side")}</label><textarea id="reply" name="reply" rows={3} maxLength={300} defaultValue={c.reply || ""} />
      </Form>}
      {c.status === "open" && mine && <button type="button" className="link" onClick={async () => { try { await api("dispute/cancel", {id: c.id}); refresh() } catch (e) { setError(e.message) } }}>{t("It was not a mistake: cancel the block")}</button>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

// On Home: tells a recipient that some of their money is frozen
export const FrozenAlert = ({me, flow}) => (me.disputes || []).filter(c => c.status === "open" && c.role === "recipient").map(c =>
  <button type="button" key={c.id} className="note frozenalert" onClick={() => { flow.receipt = me.transactions.find(x => x.ref === c.ref); if (flow.receipt) go("receipt") }}>
    <Snowflake size={18} /><span>{money(c.held, c.currency)} {t("is blocked: reported as a wrong transfer. Tap to answer.")}</span>
  </button>);

// Pops up when something happened to a frozen transfer that this person has not seen yet.
const NEWS = {
  "recipient:open": ["Money blocked in your account", "Someone reported sending you money by mistake. Tap View to give your answer."],
  "recipient:refunded": ["Money returned to the sender", "An administrator refunded the sender."],
  "sender:refunded": ["Your money is back", "An administrator refunded you."],
  "recipient:released": ["Your money is released", "An administrator released the blocked money to you."],
  "sender:released": ["Refund not approved", "An administrator released the money to the recipient."],
  "recipient:cancelled": ["Block cancelled", "The sender cancelled the block. The money is yours again."],
};
const stored = key => { try { return JSON.parse(localStorage.getItem(key)) || [] } catch { return [] } };

export function CaseNews({me, flow}) {
  const key = "lipa-alerted-" + me.phone;
  const [, redraw] = useState(0);
  const c = (me.disputes || []).find(c => NEWS[`${c.role}:${c.status}`] && !stored(key).includes(`${c.id}:${c.status}`));
  const id = c && `${c.id}:${c.status}`;
  useEffect(() => { if (id) notify() }, [id]);
  if (!c) return null;
  const [title, text] = NEWS[`${c.role}:${c.status}`];
  const done = () => { try { localStorage.setItem(key, JSON.stringify([id, ...stored(key)].slice(0, 100))) } catch {} redraw(n => n + 1) };
  return (
    <div className="casepop" role="alertdialog" aria-label={t(title)} data-casenews={c.status}>
      <div key={id}>
        {c.status === "open" ? <Snowflake className="icy" /> : <Tick />}
        <h3>{t(title)}</h3>
        <p><b>{money(c.status === "open" ? c.held : c.amount, c.currency)}</b> · {c.other}<br />{t(text)}{c.note && <><br />“{c.note}”</>}</p>
        <button type="button" className="btn" data-ok="" onClick={done}>OK</button>
        {me.transactions.some(x => x.ref === c.ref) && <button type="button" className="link" onClick={() => { done(); flow.receipt = me.transactions.find(x => x.ref === c.ref); go("receipt") }}>{t("View")}</button>}
      </div>
    </div>
  );
}
