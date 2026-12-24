import {Fragment, useEffect, useState, useRef} from "react";
import Dock from "./Dock.jsx";
import {Ban, BookOpen, ArrowDownLeft, ArrowUpRight, ArrowRight, Bell, Bitcoin, Check, Clock, Coffee, Droplets, FileText, GraduationCap, HandCoins, History as HistoryIcon, Info, Keyboard, Landmark,
  BellRing, Share2, Repeat, ShieldCheck, LayoutGrid, LifeBuoy, Link2, LogOut, Plus, ScanLine, ShoppingBasket, Signal, Smartphone, Laptop, Star, Tv, Tag, Percent, Search, Globe, Camera, Trash2, Coins, QrCode, Moon, Eye, EyeOff, User, Wallet, X, Zap} from "lucide-react";
import {api, currency, customerToken, setSignedOut, go, inAccount, inputValue, money, newKey, offline, setCurrency, skipSignIn, toUnits, useCountUp} from "./lib.js";
import {createPortal} from "react-dom";
import {t, lang, setLang} from "./i18n.js";
import {Field, Form, Logo, NetworkInput, Row, Title} from "./ui.jsx";
import {LOGOS} from "./logos.js";
import QrCard from "./QrCard.jsx";
import {HistoryArt} from "./PageArt.jsx";
import {KycBanner} from "./Verify.jsx";
import Limit from "./Limit.jsx";
import ShareReceipt from "./ShareReceipt.jsx";
import {BellButton, unread} from "./Inbox.jsx";
import {FrozenAlert, WrongTransfer, canFreeze, caseState, Left} from "./Disputes.jsx";
import {detectNetwork, NETWORKS} from "./network.js";
import {zone} from "./zone.js";
import {canShare, download, gmailUrl, share, transcript} from "./statement.js";
import {canVibrate, notify, notifyPrefs, setNotifyPrefs} from "./notify.js";

const PROVIDERS = {lipa: ["LIPA wallet", Wallet], afrimoney: ["Afrimoney", Smartphone], airtel: ["Airtel Money", Smartphone], orange: ["Orange Money", Smartphone], mpesa: ["Vodacom M-Pesa", Smartphone]};
const BILLERS = {snel: ["SNEL", Zap], regideso: ["REGIDESO", Droplets], canal: ["Canal+", Tv], school: ["School fees", GraduationCap]};
const MERCHANTS = [["CITY01", "City Market", ShoppingBasket, "Rewards on eligible purchases"], ["COFFEE", "Coffee House", Coffee, "10% off your next order"], ["TECHZN", "TechZone", Laptop, "Save $5 on accessories"]];
const RETRY = "Pressing confirm again is safe: you will not be charged twice.";
const when = s => new Date(s * 1000).toLocaleString("en-GB", {timeZone: zone(), day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"});

export const STATUS = {succeeded: "Completed", pending: "Pending", failed: "Failed"};
const isCredit = x => ["received", "topup", "cash_in", "deposit", "refund"].includes(x.kind);
const dayOf = s => {
  const d = new Date(s * 1000), today = new Date(), before = new Date(Date.now() - 864e5);
  return d.toDateString() === today.toDateString() ? t("Today") : d.toDateString() === before.toDateString() ? t("Yesterday")
    : d.toLocaleDateString(lang() === "fr" ? "fr-FR" : "en-GB", {weekday: "short", day: "numeric", month: "long"});
};

const Brand = ({children}) => <div className="brand"><div className="wordmark"><Logo /><div className="tag">DIGITAL FINANCE</div></div>{children}</div>;
export const startPayment = (flow, kind, provider, party = "") => { flow.draft = {kind, provider, party}; flow.quote = flow.key = null; go("amount") };

// services the administrator has switched off
export const isOff = (me, id) => Boolean(me.off && me.off.includes(id));
const Unavailable = () => <small className="unavailable">{t("Unavailable")}</small>;
const offRow = (me, id) => isOff(me, id) ? {disabled: true, note: t("Unavailable"), noteClass: "red"} : {};

// the history of the account in use
const inUse = me => me.transactions.filter(x => x.currency === currency());

function TxList({items, flow, me, byDay, empty = "No transactions yet."}) {
  if (!items.length) return <p className="sub">{t(empty)}</p>;
  return items.map((tx, i) => {
    const incoming = isCredit(tx);
    const head = byDay && (i === 0 || dayOf(items[i - 1].created) !== dayOf(tx.created));
    const cls = {pending: "amber", failed: "red", succeeded: ""}[tx.status];
    const blockable = me && canFreeze(tx) && !(me.disputes || []).some(c => c.ref === tx.ref);
    const state = me && caseState(me, tx);
    const row = <Row data-tx={tx.ref} title={tx.party_name} note={`${t(state ? state.label : STATUS[tx.status])} · ${when(tx.created)}`} noteClass={state ? state.tone : cls}
      icon={state ? Ban : tx.status === "pending" ? Clock : tx.status === "failed" ? X : incoming ? ArrowDownLeft : ArrowUpRight} tone={incoming && tx.status === "succeeded" ? "in" : ""}
      onClick={() => { flow.receipt = tx; go("receipt") }} chevron={false}
      end={<span className={"sum " + (incoming ? "green" : "")}>{tx.status === "failed" ? "" : incoming ? "+" : "−"}{money(tx.amount + tx.fee, tx.currency)}</span>} />;
    return <Fragment key={tx.ref}>{head && <h4 className="dayhead">{dayOf(tx.created)}</h4>}{row}{blockable &&
      <button type="button" className="blockbtn" data-block={tx.ref} onClick={() => { flow.receipt = tx; flow.freeze = true; go("receipt") }}><Ban size={14} />{t("Block the transaction")} · <Left until={tx.freeze_until} /></button>}</Fragment>;
  });
}

const CurrencySwitch = ({onChange}) => (
  <div className="curswitch" role="group" aria-label={t("Account")}>
    {["USD", "CDF"].map(c => <button key={c} type="button" data-currency={c} aria-pressed={currency() === c} onClick={() => { setCurrency(c); onChange() }}>{c}</button>)}
  </div>
);

// The balance starts hidden every time the app is opened; a reveal lasts only until it is closed or reloaded.
let revealed = false;
export const balanceShown = () => revealed;

// The welcome message shows once per app open: it waits for the intro, stays a moment, fades,
// and the rest of the screen moves up into its place.
let greeted = false;
function Welcome({greet, name}) {
  const [stage, setStage] = useState(greeted ? "gone" : "shown");
  useEffect(() => {
    if (greeted) return;
    let leave, remove;
    const wait = setInterval(() => {
      if (document.querySelector("#splash:not(.gone)")) return;
      clearInterval(wait);
      leave = setTimeout(() => { greeted = true; setStage("leaving"); remove = setTimeout(() => setStage("gone"), 900) }, 3000);
    }, 100);
    return () => { clearInterval(wait); clearTimeout(leave); clearTimeout(remove) };
  }, []);
  if (stage === "gone") return null;
  return (
    <div className={"greeting " + stage}><div>
      <h1 className="hello"><span>{greet},</span> <strong>{name}</strong></h1>
      <p className="sub">{t("Here is your money at a glance.")}</p>
    </div></div>
  );
}

export function HomePage({me, flow, refresh}) {
  const [, setShown] = useState(currency());   // redraw when the currency changes
  const [hidden, setHidden] = useState(!revealed);
  const toggle = () => { revealed = hidden; setHidden(!hidden); };
  const balance = useCountUp(currency() === "CDF" ? me.balance_cdf : me.balance), hour = new Date().getHours();
  const [bills, setBills] = useState(false);
  const quick = [
    ["bills", "Pay bills", FileText, Object.keys(BILLERS).every(id => isOff(me, id)), () => setBills(true)],
    ["airtime", "Airtime & data", Signal, isOff(me, "airtime"), () => go("airtime")],
    ["request", "Request with QR", QrCode, isOff(me, "request"), () => { flow.make = "request"; go("make") }],
    ["history", "History", HistoryIcon, false, () => go("history")]
  ];
  const greet = t(hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening");
  return (
    <>
      <Brand>
        <div className="tools">
          {!skipSignIn() ? <button className="link" id="out" onClick={async () => { await api("logout", {}).catch(() => {}); customerToken.set(null); go("login") }}><LogOut size={15} /> Sign out</button>
            : <a className="pill" href={offline() ? "#portal" : "portal.html"}><LayoutGrid size={14} />{t("Portals")}</a>}
          <BellButton me={me} />
          <button className="me" aria-label="Profile" onClick={() => go("profile")}>{me.photo ? <img src={me.photo} alt="" /> : <User size={19} />}</button>
        </div>
      </Brand>
      <Welcome greet={greet} name={me.name.split(" ")[0]} />
      <div className="dark wallet">
        <div className="walletop"><small>{t(currency() === "CDF" ? "CDF ACCOUNT BALANCE" : "USD ACCOUNT BALANCE")}</small>
          <CurrencySwitch onChange={() => setShown(currency())} />
          <button type="button" className="eye" aria-label={t(hidden ? "Show balance" : "Hide balance")} aria-pressed={hidden} onClick={toggle}>{hidden ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
        <div className="big" id="balance">{hidden ? "••••••" : money(balance)}</div>
        <small className="num">{me.phone}</small>
      </div>
      <KycBanner me={me} />
      <Limit me={me} />
      <div className="actions3">
        <button className="btn" onClick={() => go("send")}><ArrowUpRight size={18} />{t("↗ Send money").replace("↗ ", "")}</button>
        <button className="btn alt" onClick={() => go("scan")}><ScanLine size={18} />{t("▦ Scan & Pay").replace("▦ ", "")}</button>
        <button className="plus" aria-label="Add money" onClick={() => go("deposit")}><Plus size={26} /></button>
      </div>
      <h3>{t("Quick actions")}</h3>
      <div className="grid quickgrid">{quick.map(([id, name, Icon, off, run]) =>
        <button key={id} className="tile icon" data-quick={id} disabled={off} onClick={run}><i><Icon size={20} /></i>{t(name)}{off && <Unavailable />}</button>)}</div>
      {bills && <Sheet title={t("Pay bills")} onClose={() => setBills(false)}>
        <div className="grid">{Object.entries(BILLERS).map(([id, [n, Icon]]) => <button key={id} className="tile icon" data-bill={id} disabled={isOff(me, id)} onClick={() => startPayment(flow, "bill", id)}><i><Icon size={20} /></i>{t(n)}{isOff(me, id) && <Unavailable />}</button>)}</div>
      </Sheet>}
      <FrozenAlert me={me} flow={flow} />
      <h3>{t("Recent activity")}</h3><TxList items={inUse(me)} me={me} flow={flow} />
    </>
  );
}

// amount box with the account choice; switching account clears the typed amount
function AmountField({onCurrency, ...props}) {
  const box = useRef();
  const pick = c => {
    if (c === currency()) return;
    const input = box.current.querySelector("input");
    input.value = "";
    setCurrency(c); onCurrency();
  };
  return (
    <div ref={box}>
      <div className="amounthead"><label htmlFor="amount">{t("Amount")} · {t(currency() + " account")}</label>
        <div className="curswitch light" role="group" aria-label={t("Account")}>
          {["USD", "CDF"].map(c => <button key={c} type="button" data-currency={c} aria-pressed={currency() === c} onClick={() => pick(c)}>{c}</button>)}
        </div></div>
      <input id="amount" name="amount" inputMode="decimal" placeholder={currency() === "CDF" ? "0" : "0.00"} {...props} />
    </div>
  );
}

// slides up from the bottom of the app; the X, the dimmed area or Escape slides it back down
export function Sheet({title, onClose, children}) {
  const [closing, setClosing] = useState(false), box = useRef(), timer = useRef();
  const close = () => { setClosing(true); timer.current = setTimeout(onClose, 260) };
  useEffect(() => { box.current.focus({preventScroll: true}); return () => clearTimeout(timer.current) }, []);
  return createPortal(
    <div className={"sheetlayer" + (closing ? " closing" : "")}>
      <div className="backdrop" onClick={close} />
      <div className="drawer" ref={box} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={e => { if (e.key === "Escape") close() }}>
        <div className="grip" />
        <div className="sheethead"><h3>{title}</h3><button type="button" className="sheetclose" aria-label={t("Close")} onClick={close}><X size={18} /></button></div>
        {children}
      </div>
    </div>, document.getElementById("app"));
}

const sheetOf = method => method === "crypto" || method === "bank" ? method : "";

export function SendPage({me, flow}) {
  const [method, setMethod] = useState(sheetOf(flow.method));
  const mobileOff = Object.keys(PROVIDERS).filter(k => k !== "lipa").every(k => isOff(me, k));
  // LIPAPay and Mobile Money go straight to the number; the operator is read from its prefix
  const tiles = [["lipa", null, "LIPAPay", isOff(me, "lipa"), () => startPayment(flow, "transfer", "lipa")],
    ["mobile", Smartphone, "Mobile Money", mobileOff, () => startPayment(flow, "transfer", "")],
    ["crypto", Bitcoin, "Crypto Money"], ["bank", Landmark, "Bank Transfer"]];
  const soon = names => names.map(n => <button key={n} className="op logo-op" aria-label={`${n}: ${t("Coming soon")}`} title={n} disabled><img src={LOGOS[n.toLowerCase()]} alt="" /></button>);
  const sheets = {
    crypto: ["Select a crypto wallet", soon(["Bitcoin", "USDT", "USDC"]), true],
    bank: ["Select a bank or card", soon(["Equity", "Rawbank", "FBNBank", "Visa", "Mastercard", "PayPal"]), true]
  };
  // the last few people paid, each number once
  const recent = me.transactions.filter((x, i, all) => x.kind === "transfer" && x.status === "succeeded" && PROVIDERS[x.provider] && !caseState(me, x)
    && all.findIndex(y => y.kind === "transfer" && y.party === x.party && y.status === "succeeded") === i).slice(0, 3);
  return (
    <>
      <Title sub={t("Choose a destination and review the full cost before confirming.")}>{t("Select payment method")}</Title>
      <div className="methods four">{tiles.map(([id, Icon, n, off, open]) => <button key={id} type="button" className={"method " + (id === method ? "on" : "")} data-method={id} disabled={off} onClick={open || (() => { flow.method = id; setMethod(id) })}><i>{Icon ? <Icon size={26} /> : <img src={LOGOS.lipa} alt="" />}</i>{t(n)}{off && <Unavailable />}</button>)}</div>
      {recent.length > 0 && <>
        <h3>{t("Send again")}</h3>
        {recent.map(x => <Row key={x.party} data-again={x.party} title={x.party_name.split(" · ")[0]} note={`${x.party} · ${PROVIDERS[x.provider === "lipa" ? "lipa" : detectNetwork(x.party) || x.provider][0]}`} icon={User}
          {...offRow(me, x.provider)} onClick={() => startPayment(flow, "transfer", x.provider, x.party)} />)}
      </>}
      {method && <Sheet key={method} title={t(sheets[method][0])} onClose={() => { flow.method = ""; setMethod("") }}>
        <div className="ops">{sheets[method][1]}</div>{sheets[method][2] && <p className="hint">{t("Coming soon")}</p>}
      </Sheet>}
    </>
  );
}

// the name behind a complete number, if it belongs to a LIPAPay customer
function Recipient({number, lipaOnly}) {
  const phone = fullNumber(number), [found, setFound] = useState(null);
  useEffect(() => {
    setFound(null);
    if (!phone) return;
    let live = true;
    api("lookup", {phone}).then(r => { if (live) setFound(r) }, () => {});
    return () => { live = false };
  }, [phone]);
  let content = null;
  if (found && found.phone === phone) content = found.name
    ? <p className="recipient known"><span>{found.name.trim()[0].toUpperCase()}</span><b>{found.name}</b><small>{found.own ? t("Your number") : t("LIPAPay user")}</small><Check size={18} /></p>
    : <p className="recipient">{t(lipaOnly ? "No LIPA wallet uses this number." : "Not registered on LIPAPay. Check the number carefully.")}</p>;
  return <div aria-live="polite">{content}</div>;
}

export function Amount({flow, me}) {
  const d = flow.draft, mobile = d.kind === "transfer" && d.provider !== "lipa", hasNumber = d.kind === "transfer" || d.kind === "airtime";
  const [typed, setTyped] = useState(d.party || "");
  // mobile money has no operator to pick: it is whatever the number's prefix says
  if (mobile) d.provider = detectNetwork(typed) || "";
  const [, setUnit] = useState(currency()), redraw = () => setUnit(currency());
  useEffect(() => { if (!d.kind) go("home") }, []);
  if (!d.kind) return null;
  const heading = {transfer: () => d.provider ? PROVIDERS[d.provider][0] : t("Mobile Money"), bill: () => t(BILLERS[d.provider][0]), airtime: () => t("Airtime & data"), merchant: () => t("Pay merchant"), request: () => "Pay a request"}[d.kind]();
  const who = {transfer: "Recipient mobile number", airtime: "Mobile number", bill: "Account / reference number", merchant: "Merchant code", request: "Payment code"}[d.kind];
  return (
    <>
      <Title sub={t(currency() === "CDF" ? "Amounts are in Congolese francs. You will see the fee before paying." : "Amounts are in US dollars. You will see the fee before paying.")}>{heading}</Title>
      <Limit me={me} />
      <Form label={<>{t("Review →").replace(" →", "")} <ArrowRight size={17} /></>} onSubmit={async f => {
        d.party = f.party;
        if (mobile) {
          d.provider = detectNetwork(f.party) || "";
          if (!d.provider) throw new Error(t("Enter a Vodacom, Airtel, Orange or Africell number."));
          if (isOff(me, d.provider)) throw new Error(`${PROVIDERS[d.provider][0]}: ${t("Unavailable")}`);
        }
        if (d.kind !== "request") d.amount = toUnits(f.amount);
        d.currency = currency();
        flow.quote = await api("quote", d); flow.key = null; go("review");
      }}>
        <Field label={who} name="party" defaultValue={d.party} {...(hasNumber ? {type: "tel", inputMode: "tel", detect: true, onText: setTyped} : {})} />
        {hasNumber && <Recipient number={typed} lipaOnly={d.provider === "lipa"} />}
        {mobile && d.provider && isOff(me, d.provider) && <p className="error" role="status">{PROVIDERS[d.provider][0]}: {t("Unavailable")}</p>}
        {d.kind !== "request" && <AmountField defaultValue={d.amount && d.currency === currency() ? inputValue(d.amount) : ""} onCurrency={redraw} />}
      </Form>
      {d.kind === "transfer" && d.provider !== "lipa" && <p className="hint">Demo outcomes: a number ending 000 is declined; ending 999 stays pending for a few seconds.</p>}
      {d.provider === "lipa" && d.kind === "transfer" && <p className="hint">Demo recipient: 810 000 001</p>}
    </>
  );
}

export function Review({flow}) {
  const q = flow.quote;
  useEffect(() => { if (!q) go("home") }, []);
  if (!q) return null;
  flow.key = flow.key || newKey();
  const sum = v => money(v, q.currency);
  const rows = [["From account", t(q.currency + " account")], ["To", q.party_name], ["Reference", q.party], ["Amount", sum(q.amount)], ["Fee", q.fee ? sum(q.fee) : t("Free")], ["Total", sum(q.total)]];
  return (
    <>
      <Title sub={t("Check the details. Enter your PIN to authorize.")}>{t("Review and confirm")}</Title>
      <div className="card"><dl>{rows.map(([k, v]) => <Fragment key={k}><dt>{t(k)}</dt><dd className={k === "Total" ? "total" : ""}>{v}</dd></Fragment>)}</dl></div>
      <Form label={`${t("Confirm")} ${sum(q.total)}`} retryNote={RETRY} onSubmit={async f => {
        flow.receipt = await api("pay", {...flow.draft, total: q.total, pin: f.pin, idempotency_key: flow.key});
        if (flow.receipt.status === "succeeded") notify();
        flow.quote = flow.key = null; flow.draft = {}; go("receipt");
      }}>
        <Field label="Security PIN" name="pin" className="pin" type="password" inputMode="numeric" maxLength={4} autoComplete="off" />
      </Form>
      <div className="center"><button className="link" onClick={() => go("amount")}>{t("Edit details")}</button></div>
    </>
  );
}

export function Receipt({flow, me, refresh}) {
  const tx = me.transactions.find(x => x.ref === flow.receipt?.ref) || flow.receipt;
  const [sharing, setSharing] = useState(false);
  useEffect(() => { if (!tx) go("home"); flow.freeze = false }, []);
  if (!tx) return null;
  const [Icon, cls, head, sub] = {
    succeeded: [Check, "green", "Payment successful", "Confirmed by the server."],
    pending: [null, "amber", "Payment pending", "Your money is held while the provider confirms. Do not send it again."],
    failed: [X, "red", "Payment failed", "The provider declined it. You were not charged."]}[tx.status];
  const kindHead = {received: "Money received", topup: "Demo credit", cash_in: "Cash deposit", cash_out: "Cash withdrawal", refund: "Money refunded", reversal: "Returned to the sender", deposit: tx.status === "pending" ? "Confirm on your phone" : "Deposit received"}[tx.kind];
  const rows = [[["received", "refund"].includes(tx.kind) ? "From" : "To", tx.party_name], ["Account", t(tx.currency + " account")], ...(tx.kind === "deposit" ? [["Deposit from number", tx.party]] : []), ["Amount", money(tx.amount, tx.currency)], ["Fee", money(tx.fee, tx.currency)], ["Transaction", tx.ref], ["Date", when(tx.created)]];
  const state = caseState(me, tx);
  return (
    <>
      <Title as="h2">{t("Receipt")}</Title>
      <i data-receipt="" hidden />
      {state ? <div className={`badge ${state.tone} case`} key={state.label}><Ban size={50} strokeWidth={3} /></div> :
      tx.status !== "succeeded" && <div className={`badge ${cls} ${tx.status}`} key={tx.status}>{Icon ? <Icon size={50} strokeWidth={3} /> : <Clock size={50} />}</div>}
      <div className="center">{state ? <><h1 data-state="">{t(state.head)}</h1><p className="sub">{t(state.sub)}</p></> : <><h1>{t(kindHead || head)}</h1><p className="sub">{tx.kind === "deposit" ? "Simulated: no real money moved." : t(sub)}</p></>}</div>
      <div className="card"><dl>{rows.map(([k, v]) => <Fragment key={k}><dt>{t(k)}</dt><dd>{v}</dd></Fragment>)}</dl></div>
      <button className="btn" onClick={() => go("home")}>{t("Done")}</button>
      <div className="receiptactions">
        <button type="button" className="btn alt" data-share="" onClick={() => setSharing(true)}><Share2 size={17} />{t("Share receipt")}</button>
        {tx.kind === "transfer" && PROVIDERS[tx.provider] && !state && tx.status === "succeeded" &&
          <button type="button" className="btn alt" data-repeat="" disabled={isOff(me, tx.provider)} onClick={() => startPayment(flow, "transfer", tx.provider, tx.party)}><Repeat size={17} />{t("Send again")}</button>}
      </div>
      {sharing && <ShareReceipt onClose={() => setSharing(false)} receipt={{ref: tx.ref, head: t(state ? state.head : kindHead || head), amount: money(tx.amount, tx.currency),
        status: t(state ? state.label : STATUS[tx.status]), color: state || tx.status === "failed" ? "#d71920" : tx.status === "pending" ? "#b87700" : "#168a47",
        rows: rows.map(([k, v]) => [t(k), v])}} />}
      <WrongTransfer key={tx.ref} tx={tx} me={me} refresh={refresh} autoOpen={flow.freeze} />
    </>
  );
}

export function PayPage({me, flow}) {
  return (
    <>
      <Title sub={t("Choose a merchant or enter the code shown at the counter.")}>{t("Pay a merchant")}</Title>
      <button type="button" className="btn" data-go="scan" onClick={() => go("scan")}><ScanLine size={18} />{t("Scan a QR code")}</button>
      {isOff(me, "merchant") ? <p className="note">{t("Merchant payments are unavailable right now.")}</p> :
      <Form label={t("Pay merchant")} onSubmit={async f => startPayment(flow, "merchant", "lipa", f.code.trim().toUpperCase())}><Field label="Merchant code" name="code" placeholder="CITY01" autoCapitalize="characters" /></Form>}
      <h3>{t("Demo merchants")}</h3>
      {MERCHANTS.map(([c, n, Icon]) => <Row key={c} icon={Icon} title={n} note={`Code ${c}`} data-merchant={c} {...offRow(me, "merchant")} onClick={() => startPayment(flow, "merchant", "lipa", c)} />)}
      <h3>{t("More ways to pay")}</h3>
      <div className="grid two">
        {[["request", "Request with QR", "Ask someone to pay you", QrCode], ["invoice", "Create invoice", "Send a payment request", FileText], ["link", "Payment link", "Share a secure link", Link2]].map(([k, n, d, Icon]) =>
          <button key={k} className="tile icon" data-make={k} disabled={isOff(me, "request")} onClick={() => { flow.make = k; go("make") }}><i><Icon size={20} /></i>{t(n)}<small>{t(d)}</small>{isOff(me, "request") && <Unavailable />}</button>)}
        <button className="tile icon" data-go="paycode" disabled={isOff(me, "request")} onClick={() => go("paycode")}><i><Keyboard size={20} /></i>{t("Pay with a code")}<small>{t("Enter a payment code")}</small>{isOff(me, "request") && <Unavailable />}</button>
      </div>
    </>
  );
}

export function Make({flow}) {
  const [, setUnit] = useState(currency()), redraw = () => setUnit(currency());
  const type = flow.make || "request", [made, setMade] = useState(null), card = useRef();
  useEffect(() => { if (made) card.current.scrollIntoView({behavior: "smooth", block: "start"}) }, [made]);
  const heading = t({request: "Request with QR", invoice: "Create invoice", link: "Payment link"}[type]);
  return (
    <>
      <Title sub={t("Another LIPAPay customer pays it by scanning the QR code, or with the code or link.")}>{heading}</Title>
      <Form label={t("Create QR code")} onSubmit={async f => setMade(await api("request", {type, amount: toUnits(f.amount), note: f.note, currency: currency()}))}>
        <AmountField onCurrency={redraw} /><Field label={type === "invoice" ? "What is it for?" : "Note (optional)"} name="note" maxLength={80} />
      </Form>
      {made && <div ref={card}><QrCard key={made.code} made={made} heading={heading} /></div>}
    </>
  );
}



// numbers this device has deposited from, most recent first (your own is always offered)
const savedNumbers = () => { try { return JSON.parse(localStorage.getItem("lipa-deposit-numbers")) || [] } catch { return [] } };
const fullNumber = text => { const digits = String(text).replace(/[\s\-()]/g, "").replace(/^(\+243|0)/, ""); return /^[89]\d{8}$/.test(digits) ? "+243" + digits : null };

export function Deposit({me, flow}) {
  const [number, setNumber] = useState(me.phone);
  const [id, setId] = useState(detectNetwork(me.phone) || "airtel"), [key, setKey] = useState(null);
  const operators = Object.keys(PROVIDERS).filter(k => k !== "lipa"), detected = detectNetwork(number);
  const [, setUnit] = useState(currency()), redraw = () => { setUnit(currency()); setKey(null) };
  const allOff = operators.every(k => isOff(me, k));
  // typing a number picks its operator; tapping a logo afterwards overrides it (a number can change network)
  const use = text => {
    const network = detectNetwork(text);
    setNumber(text); setKey(null);
    if (network && network !== detected) setId(network);
  };
  const chips = [...new Set([me.phone, ...me.account.linked.map(x => x.phone), ...savedNumbers()])].slice(0, 5);
  return (
    <>
      <Title sub={t("Enter the amount, then approve the request on your phone. Demo only: no real money moves.")}>{t("Deposit using")} {!isOff(me, id) && <img className="titlelogo" src={LOGOS[id]} alt={PROVIDERS[id][0]} />}</Title>
      <div className="ops">{operators.map(k => { const n = PROVIDERS[k][0]; return <button key={k} className={`op logo-op ${k === id && !isOff(me, k) ? "on" : ""}`} data-operator={k} aria-label={isOff(me, k) ? `${n}: ${t("Unavailable")}` : n} aria-pressed={k === id} title={n} disabled={isOff(me, k)} onClick={() => { setId(k); setKey(null) }}><img src={LOGOS[k]} alt="" />{isOff(me, k) && <Unavailable />}</button> })}</div>
      {allOff ? <p className="note">{t("Deposits are unavailable right now.")}</p> : <Form label={t("Deposit")} onChange={() => setKey(null)} onSubmit={async f => {
        if (isOff(me, id)) throw new Error(`${PROVIDERS[id][0]}: ${t("Unavailable")}`);
        const k = key || newKey(); setKey(k);
        flow.receipt = await api("deposit", {provider: id, phone: number, amount: toUnits(f.amount), currency: currency(), idempotency_key: k});
        try { localStorage.setItem("lipa-deposit-numbers", JSON.stringify([fullNumber(number), ...savedNumbers().filter(n => n !== fullNumber(number))].filter(Boolean).slice(0, 4))) } catch {}
        go("receipt");
      }}>
        <label htmlFor="from">{t("Deposit from number")}</label>
        <NetworkInput number={number}><input id="from" name="from" type="tel" inputMode="tel" autoComplete="off" placeholder="0XX XXX XXXX" value={number} onChange={e => use(e.target.value)} /></NetworkInput>
        {detected && detected !== id && !isOff(me, detected) && <p className="switched">{t("Using")} {PROVIDERS[id][0]}.</p>}
        {detected && isOff(me, detected) && <p className="error">{PROVIDERS[detected][0]}: {t("Unavailable")}</p>}
        {chips.length > 1 && <div className="numbers">{chips.map(n => { const network = detectNetwork(n); return <button key={n} type="button" data-number={n} aria-pressed={fullNumber(number) === n} onClick={() => use(n)}>{network && <img src={LOGOS[network]} alt={NETWORKS[network]} />}{n}{n === me.phone && <small>{t("You")}</small>}</button> })}</div>}
        <AmountField onCurrency={redraw} /><p className="hint">{currency() === "CDF" ? `${t("No fee")} · Min. ${money(inAccount(100))} · Max. ${money(inAccount(100000))}` : t("No fee · Min. $1.00 · Max. $1,000.00")}</p>
      </Form>}
    </>
  );
}

const Picture = ({me}) => me.photo ? <img src={me.photo} alt="" /> : <User />;

const loadPicture = file => new Promise((resolve, reject) => {
  const bad = () => reject(new Error("Choose a JPG, PNG or WebP picture."));
  if (!file.type.startsWith("image/")) return bad();
  const reader = new FileReader();
  reader.onerror = bad;
  reader.onload = () => {
    const img = new Image();
    img.onerror = bad;
    img.onload = () => resolve(img);
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});

// drag to move and slide to zoom; what is inside the circle becomes the profile picture
const VIEW = 260;
function Cropper({img, onSave, onCancel}) {
  const [pos, setPos] = useState({zoom: 1, x: 0, y: 0});
  const drag = useRef(null);
  const scale = VIEW / Math.min(img.width, img.height) * pos.zoom, w = img.width * scale, h = img.height * scale;
  const clamp = (v, size) => Math.max((VIEW - size) / 2, Math.min((size - VIEW) / 2, v));   // never leave a gap
  const place = (zoom, x, y) => {
    const s = VIEW / Math.min(img.width, img.height) * zoom;
    setPos({zoom, x: clamp(x, img.width * s), y: clamp(y, img.height * s)});
  };
  const down = e => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId) } catch {} drag.current = {px: e.clientX, py: e.clientY, x: pos.x, y: pos.y} };
  const move = e => { const d = drag.current; if (d) place(pos.zoom, d.x + e.clientX - d.px, d.y + e.clientY - d.py) };
  const up = () => { drag.current = null };
  const key = e => {
    const step = {ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10]}[e.key];
    if (step) { e.preventDefault(); place(pos.zoom, pos.x + step[0], pos.y + step[1]) }
  };
  const save = () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 192;
    canvas.getContext("2d").drawImage(img, ((w - VIEW) / 2 - pos.x) / scale, ((h - VIEW) / 2 - pos.y) / scale, VIEW / scale, VIEW / scale, 0, 0, 192, 192);
    onSave(canvas.toDataURL("image/jpeg", 0.85));
  };
  return (
    <div className="cropper">
      <p className="hint">{t("Drag the picture to move it. Use the slider to zoom.")}</p>
      <div className="cropview" tabIndex={0} aria-label={t("Move picture")} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
        <img src={img.src} alt="" draggable={false} style={{width: w, height: h, left: (VIEW - w) / 2 + pos.x, top: (VIEW - h) / 2 + pos.y}} />
      </div>
      <label htmlFor="zoom">{t("Zoom")}</label>
      <input id="zoom" type="range" min="1" max="4" step="0.01" value={pos.zoom} onChange={e => place(+e.target.value, pos.x, pos.y)} />
      <div className="cropbtns">
        <button type="button" className="btn alt" onClick={onCancel}>{t("Cancel")}</button>
        <button type="button" className="btn" id="usephoto" onClick={save}>{t("Use picture")}</button>
      </div>
    </div>
  );
}

export function Account({me, refresh}) {
  const face = useRef(null);
  const [error, setError] = useState(""), [saved, setSaved] = useState(""), [picked, setPicked] = useState(null);
  const save = async (change, message) => { await api("profile", change); setSaved(message); refresh() };
  const photo = async change => { setError(""); setSaved(""); try { await save(await change(), "Picture updated.") } catch (e) { setError(e.message) } };
  return (
    <>
      <Title extra={<Dock photo={face}><Picture me={me} /></Dock>}>{t("My account")}</Title>
      {picked && <Cropper img={picked} onCancel={() => setPicked(null)} onSave={data => { setPicked(null); photo(() => ({photo: data})) }} />}
      <div className="who" hidden={Boolean(picked)}>
        <div className="face big" ref={face}><Picture me={me} /></div>
        <label className="photobtn"><Camera size={16} />{t(me.photo ? "Change picture" : "Add picture")}
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { const file = e.target.files[0]; e.target.value = ""; if (file) { setError(""); setSaved(""); loadPicture(file).then(setPicked, err => setError(err.message)) } }} />
        </label>
        {me.photo && <button type="button" className="photobtn" onClick={() => photo(() => ({photo: ""}))}><Trash2 size={16} />{t("Remove")}</button>}
        <div className="error" role="alert">{error}</div>
      </div>
      {saved && <div className="note" role="status">{t(saved)}</div>}
      <h3>{t("Account information")}</h3>
      <div className="card"><dl>
        {[["Phone number", me.phone], ["Account type", t("Prepaid")], ["Country", "DR Congo"]].map(([k, v]) => <Fragment key={k}><dt>{t(k)}</dt><dd>{v}</dd></Fragment>)}
      </dl></div>
      <h3>{t("Edit details")}</h3>
      <Form label={t("Save changes")} onChange={() => setSaved("")} onSubmit={f => save({name: f.name, email: f.email, address: f.address}, "Changes saved.")}>
        <Field label="Full name" name="name" defaultValue={me.name} maxLength={60} autoComplete="name" />
        <Field label="Email address (optional)" name="email" type="email" defaultValue={me.email || ""} autoComplete="email" placeholder="name@example.com" />
        <Field label="Home address (optional)" name="address" defaultValue={me.address || ""} autoComplete="street-address" placeholder="Street, commune, city" />
      </Form>
      <p className="hint">{t("Your phone number is your verified identity and cannot be changed here.")}</p>
    </>
  );
}

export function NotificationSettings() {
  const [p, setP] = useState(notifyPrefs());
  const change = c => setP(setNotifyPrefs(c));
  const toggle = (key, label, on, disabled, hint) => (
    <div className="service">
      <span>{t(label)}{hint && <small className="hint2">{t(hint)}</small>}</span>
      <button type="button" role="switch" className="switch" data-notify={key} aria-label={t(label)} aria-checked={on} disabled={disabled} onClick={() => change({[key]: !p[key]})} />
    </div>);
  return (
    <div className="notify">
      {toggle("mute", "Mute all", p.mute, false)}
      {toggle("sound", "Sound", !p.mute && p.sound, p.mute)}
      <label htmlFor="volume">{t("Volume")}: {p.mute || !p.sound ? 0 : p.volume}%</label>
      <input id="volume" type="range" min="0" max="100" step="5" value={p.volume} disabled={p.mute || !p.sound} onChange={e => change({volume: +e.target.value})} />
      {toggle("vibrate", "Vibration", !p.mute && p.vibrate && canVibrate(), p.mute || !canVibrate(), canVibrate() ? "" : "Not supported on this device")}
      <button type="button" className="btn alt" id="testnotify" disabled={p.mute} onClick={notify}>{t("Test notification")}</button>
      <p className="hint">{t("Used when a payment or deposit succeeds while the app is open.")}</p>
    </div>
  );
}

export function HistoryPage({me, flow, refresh}) {
  const [query, setQuery] = useState(""), [show, setShow] = useState("all");
  const who = {name: me.name, phone: me.phone, client_id: me.account?.client_id};
  const items = inUse(me), done = items.filter(x => x.status === "succeeded");
  const total = list => money(list.reduce((s, x) => s + x.amount + x.fee, 0), currency());
  const q = query.trim().toLowerCase();
  const found = items.filter(x => (show === "all" || (show === "in") === isCredit(x)) && `${x.party_name} ${x.party} ${x.ref}`.toLowerCase().includes(q));
  return (
    <>
      <Title>{t("History")}</Title>
      <HistoryArt />
      <CurrencySwitch onChange={refresh} />
      <div className="histsum"><div><small>{t("Money in")}</small><b>+{total(done.filter(isCredit))}</b></div>
        <div><small>{t("Money out")}</small><b>−{total(done.filter(x => !isCredit(x)))}</b></div></div>
      <div className="histtools">
        <label className="findbox"><Search size={17} /><input type="search" id="histsearch" aria-label={t("Search transactions")} placeholder={t("Name, number or reference")} value={query} onChange={e => setQuery(e.target.value)} /></label>
        <div className="chips" role="group" aria-label={t("Filter")}>
          {[["all", "All"], ["in", "Money in"], ["out", "Money out"]].map(([k, n]) => <button key={k} type="button" data-show={k} aria-pressed={show === k} onClick={() => setShow(k)}>{t(n)}</button>)}
        </div>
      </div>
      {found.length > 0 && <div className="transcripts">
        <button type="button" className="btn alt" data-do="statement" onClick={() => download(who, found)}>{t("Download statement (PDF)")}</button>
        {canShare() && <button type="button" className="btn alt" onClick={() => share(who, found)}>{t("Send statement")}</button>}
        {!canShare() && me.email && <a className="btn alt" target="_blank" rel="noreferrer" href={gmailUrl({to: me.email, subject: "LIPAPay statement", body: transcript(who, found).join("\n")})}>{t("Send by Gmail")}</a>}
      </div>}
      <TxList items={found} me={me} flow={flow} byDay empty={items.length ? "No transaction matches." : "No transactions yet."} />
    </>
  );
}
