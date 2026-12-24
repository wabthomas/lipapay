import {useEffect, useRef, useState} from "react";
import {Bell, Settings2} from "lucide-react";
import {balanceShown, STATUS} from "./wallet.jsx";
import {go, money} from "./lib.js";
import {t} from "./i18n.js";
import {zone} from "./zone.js";
import {Title} from "./ui.jsx";
import {canFreeze, caseState} from "./Disputes.jsx";
import "./inbox.css";

// Messages are made from what the server already knows (payments and wrong-transfer cases).
// Which ones have been read is kept on this device.
const CREDITS = ["received", "topup", "cash_in", "deposit", "refund"];

export function messages(me) {
  const list = me.transactions.map(x => {
    const credit = CREDITS.includes(x.kind), total = money(credit ? x.amount : x.amount + x.fee, x.currency);
    const account = t(x.currency + " account"), who = x.kind === "deposit" ? x.party : x.party_name;
    const moved = x.status !== "failed" && !(x.kind === "deposit" && x.status === "pending");
    const title = x.status === "failed" ? t("Payment failed") : x.status === "pending" ? t(x.kind === "deposit" ? "Confirm on your phone" : "Debit pending") :
      t(credit ? "Money received" : "Money sent");
    const amount = x.status === "failed" ? money(x.amount, x.currency) : `${credit ? "+" : "−"}${total}`;
    const balance = moved && x.balance_after != null && x.balance_after >= 0 ? money(x.balance_after, x.currency) : null;
    const facts = [[credit ? "From" : "To", who], ["Account", account], ...(x.fee && !credit && x.status !== "failed" ? [["Fee", money(x.fee, x.currency)]] : []),
      ...(balance ? [["New balance", balanceShown() ? balance : "••••••"]] : []), ["Transaction", x.ref],
      ...(x.status === "failed" ? [["Note", t("You were not charged.")]] : [])];
    const state = caseState(me, x);
    return {id: `${x.ref}:${x.status}`, at: x.created, group: "money", title: state ? t(state.head) : title, status: t(state ? state.label : STATUS[x.status]), who, amount, facts, ref: x.ref,
      tone: state ? state.tone : x.status === "pending" ? "amber" : x.status === "failed" ? "red" : credit ? "green" : "slate"};
  });
  for (const m of me.messages || []) list.push({id: `sys${m.id}`, at: m.created, title: t(m.title), who: t("System message"), text: t(m.body), status: t("Info"), tone: "blue"});
  for (const c of me.disputes || []) {
    const sum = money(c.status === "open" && c.held ? c.held : c.amount, c.currency), mine = c.role === "sender";
    const [title, text] =
      c.status === "open" ? (mine ? ["Transfer blocked", `${sum} · ${c.other}. ${t("An administrator will review it.")}`] : ["Money blocked in your account", `${sum}. ${c.other} ${t("reported a wrong transfer. Tap to answer.")}`]) :
      c.status === "refunded" ? ["Wrong transfer refunded", c.note || c.other] :
      c.status === "released" ? ["Blocked money released", c.note || c.other] : ["Block cancelled", c.other];
    list.push({id: `case${c.id}:${c.status}`, at: c.status === "open" ? c.created : c.closed, title: t(title), who: t("Wrong transfer"), text, amount: money(c.amount, c.currency),
      status: t({open: "Blocked", refunded: "Refunded", released: "Released"}[c.status] || "Cancelled"), tone: "blue", ref: c.ref});
  }
  const k = me.kyc;
  if (k && k.at) list.push({id: `kyc:${k.status}:${k.at}`, at: k.at, title: t({pending: "Under review", verified: "Identity verified", rejected: "Identity not approved"}[k.status]),
    who: t("Identity verification"), text: k.reason || t("Identity verification"), status: t({pending: "Pending", verified: "Approved", rejected: "Rejected"}[k.status]), tone: k.status === "rejected" ? "red" : k.status === "verified" ? "green" : "amber", page: "verify"});
  return list.sort((a, b) => b.at - a.at);
}

const key = me => "lipa-read-" + me.phone;
const seen = me => { try { return new Set(JSON.parse(localStorage.getItem(key(me))) || []) } catch { return new Set() } };
const markRead = (me, ids) => { try { localStorage.setItem(key(me), JSON.stringify(ids.slice(0, 200))) } catch {} };
export const unread = me => { const s = seen(me); return messages(me).filter(m => !s.has(m.id)).length };

export function BellButton({me}) {
  const n = unread(me);
  return <button type="button" className="me bell" data-go="inbox" aria-label={`${t("Notifications")}${n ? ` (${n})` : ""}`} onClick={() => go("inbox")}><Bell size={19} />{n > 0 && <b>{n > 9 ? "9+" : n}</b>}</button>;
}

const FILTERS = [["all", "All"], ["money", "Credit & debit"], ["system", "System"]];

const time = at => new Date(at * 1000).toLocaleTimeString(undefined, {timeZone: zone(), hour: "2-digit", minute: "2-digit"});
const day = at => {
  const d = new Date(at * 1000).toDateString();
  return d === new Date().toDateString() ? t("Today") : d === new Date(Date.now() - 86400000).toDateString() ? t("Yesterday") :
    new Date(at * 1000).toLocaleDateString(undefined, {day: "numeric", month: "long"});
};

// plain text and numbers, with the status in words: nothing moves and there are no pictures
function Message({m, fresh, open, onToggle, onGo, onFreeze}) {
  return (
    <li className={"ntf tone-" + m.tone + (fresh ? " unread" : "") + (open ? " open" : "")}>
      <button type="button" className="ntfhead" aria-expanded={open} onClick={onToggle}>
        <span className="ntfmain"><b>{m.title}</b><small>{m.who} · <time>{time(m.at)}</time></small></span>
        <span className="ntfside">{m.amount && <strong>{m.amount}</strong>}<span className="ntfstatus">{m.status}</span></span>
      </button>
      {open && <div className="ntfmore">
        {m.facts ? <dl>{m.facts.map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}</dl> : <p>{m.text}</p>}
        {(m.page || m.ref) && <button type="button" className="ntfgo" onClick={onGo}>{t(m.page ? "Open" : "View receipt")}</button>}
        {onFreeze && <button type="button" className="ntfgo freezego" onClick={onFreeze}>{t("Block the transaction")}</button>}
      </div>}
    </li>
  );
}

export function InboxPage({me, flow}) {
  const all = messages(me);
  const [tab, setTab] = useState("all"), [openId, setOpenId] = useState(""), [read, setRead] = useState(() => seen(me));
  const inTab = k => all.filter(m => k === "all" || (k === "money") === (m.group === "money"));
  const list = inTab(tab);

  const mark = ids => {
    const next = new Set([...ids, ...read]);
    setRead(next); markRead(me, [...next]);
  };
  // leaving the page counts as having seen everything on it, so the bell's badge clears
  const latest = useRef();
  latest.current = all.map(m => m.id);
  useEffect(() => () => markRead(me, latest.current), []);

  const toggle = m => { mark([m.id]); setOpenId(openId === m.id ? "" : m.id) };
  const follow = m => { if (m.page) return go(m.page); flow.receipt = me.transactions.find(x => x.ref === m.ref); if (flow.receipt) go("receipt") };

  // a completed LIPA transfer that has not been reported yet can be frozen straight from its message
  const freezer = m => {
    const x = m.group === "money" && me.transactions.find(x => x.ref === m.ref);
    if (!x || !canFreeze(x) || (me.disputes || []).some(c => c.ref === x.ref)) return null;
    return () => { flow.receipt = x; flow.freeze = true; go("receipt") };
  };

  const groups = [];               // the list is newest first, so each day is one run
  for (const m of list) {
    const label = day(m.at);
    if (groups.at(-1)?.label !== label) groups.push({label, items: []});
    groups.at(-1).items.push(m);
  }
  return (
    <>
      <Title end={<button type="button" className="searchbtn inboxgear" aria-label={t("Notification settings")} onClick={() => go("alerts")}><Settings2 size={19} /></button>}>{t("Notifications")}</Title>
      <div className="ntftabs" role="tablist">
        {FILTERS.map(([k, name]) => {
          const n = inTab(k).filter(m => !read.has(m.id)).length;
          return <button type="button" role="tab" key={k} data-tab={k} aria-selected={tab === k} onClick={() => setTab(k)}>{t(name)}{n > 0 && <span>{n}</span>}</button>;
        })}
      </div>
      {!list.length && <div className="ntfempty"><p>{t("No notifications yet.")}</p></div>}
      <div key={tab}>{groups.map(g => <section key={g.label} className="ntfgroup">
        <h4 className="ntfday">{g.label}</h4>
        <ul className="ntflist">{g.items.map(m => <Message key={m.id} m={m} fresh={!read.has(m.id)} open={openId === m.id} onToggle={() => toggle(m)} onGo={() => follow(m)} onFreeze={freezer(m)} />)}</ul>
      </section>)}</div>
    </>
  );
}
