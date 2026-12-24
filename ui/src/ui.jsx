import {createContext, useContext, useRef, useState} from "react";
import {ChevronRight, ArrowLeft, Home, Send, User} from "lucide-react";
import {go} from "./lib.js";
import {t} from "./i18n.js";
import {detectNetwork, NETWORKS} from "./network.js";
import {LOGOS} from "./logos.js";

export const Logo = () => <div className="logo">LIPA<b>Pay</b></div>;

export const Symbol = () => (
  <svg className="symbol" viewBox="0 0 196 242" aria-hidden="true">
    <path d="M20 42H54C62 42 66 46 66 54V161H124V138C124 134 126 133 130 136L188 181C193 185 193 189 188 193L130 238C126 241 124 240 124 236V213H25C8 213 0 205 0 188V62C0 49 7 42 20 42Z" fill="#d71920" />
    <rect x="20" y="177" width="40" height="12" rx="6" fill="#fff" />
  </svg>
);

export const Hero = ({children, className = "", tag = "YOUR MONEY. YOUR CONTROL.", back}) => (
  <div className={"hero " + className}>{back}<Logo /><div className="tag">{t(tag)}</div>{children}</div>
);

export const Back = ({onClick}) => (
  <button type="button" className="back" onClick={onClick} aria-label={t("← Back").replace("← ", "")}><ArrowLeft size={20} /></button>
);

export const BackContext = createContext(null);
// the Back arrow and the page title share one bar that stays at the top
export function Title({children, sub, end, extra, as: Heading = "h1"}) {
  const back = useContext(BackContext);
  return <><div className="topbar">{back}<Heading>{children}</Heading>{end}{extra}</div>{sub && <p className="sub">{sub}</p>}</>;
}

export function Row({icon: Icon, tone = "", title, note, noteClass = "", end, chevron = true, ...rest}) {
  return (
    <button type="button" className="card row" {...rest}>
      {Icon && <span className={"avatar " + tone}><Icon size={19} /></span>}
      <span className="grow">{title}{note && <small className={noteClass}>{note}</small>}</span>
      {end}{chevron && !end && <ChevronRight size={18} className="chev" />}
    </button>
  );
}

/* A form that works even where native submission is blocked (sandboxed previews). */
export function Form({onSubmit, label, children, retryNote, onChange}) {
  const ref = useRef(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const submit = async () => {
    if (busy) return;
    setBusy(true); setError("");
    try { await onSubmit(Object.fromEntries(new FormData(ref.current))) }
    catch (e) { setError(e.network && retryNote ? `${e.message} ${retryNote}` : e.message) }
    setBusy(false);
  };
  return (
    <form ref={ref} noValidate onSubmit={e => e.preventDefault()} onInput={onChange}
      onKeyDown={e => { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); submit() } }}>
      {children}
      <div className="error" role="alert">{error}</div>
      <button type="button" className="btn" disabled={busy} onClick={submit}>{busy && <span className="dotspin" />}{label}</button>
    </form>
  );
}

// the operator's logo sits at the left end of the number box, read from the prefix
export const NetworkIcon = ({number}) => {
  const id = detectNetwork(number);
  return id ? <img className="neticon" data-network={id} src={LOGOS[id]} alt={`${NETWORKS[id]} ${t("network")}`} title={NETWORKS[id]} /> : null;
};
export const NetworkInput = ({number, children}) => {
  const id = detectNetwork(number);   // data-net tints the box in the operator's colour
  return <div className={"netfield" + (id ? " has" : "")} data-net={id || undefined}><NetworkIcon key={id} number={number} />{children}</div>;
};

// detect: this is a phone number, so name its network while it is typed
export function Field({label, name, detect, onNetwork, onText, ...props}) {
  const [typed, setTyped] = useState(props.defaultValue || "");
  const input = <input id={name} name={name} {...props} onInput={detect ? e => { setTyped(e.target.value); if (onText) onText(e.target.value); if (onNetwork) onNetwork(detectNetwork(e.target.value)) } : undefined} />;
  return (
    <>
      <label htmlFor={name}>{t(label)}</label>
      {detect ? <NetworkInput number={typed}>{input}</NetworkInput> : input}
    </>
  );
}

export function Boxes({label, name, length, masked = true}) {
  const [value, setValue] = useState("");
  const active = Math.min(value.length, length - 1);
  return (
    <>
      <label htmlFor={name}>{label}</label>
      <div className="boxes">
        {Array.from({length}, (_, i) => <span key={i} className={i === active ? "on" : ""}>{value[i] ? (masked ? "•" : value[i]) : ""}</span>)}
        <input id={name} name={name} type={masked ? "password" : "text"} inputMode="numeric" maxLength={length}
          autoComplete={masked ? "off" : "one-time-code"} value={value} onChange={e => setValue(e.target.value)} />
      </div>
    </>
  );
}

const TABS = [["home", "Home", Home], ["send", "Send", Send], ["profile", "Profile", User]];
export const Nav = ({tab}) => (
  <nav id="nav">
    {TABS.map(([id, name, Icon]) => (
      <button key={id} data-go={id} aria-current={tab === id ? "page" : undefined} onClick={() => go(id)}>
        <Icon size={21} strokeWidth={tab === id ? 2.4 : 1.8} /><span>{t(name)}</span>
      </button>
    ))}
  </nav>
);
