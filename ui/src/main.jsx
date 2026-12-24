import {useEffect, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import {api, customerToken, go, offline, skipSignIn, signedOut, setSignedOut, useHash, setRate} from "./lib.js";
import {hasLang, t} from "./i18n.js";
import {notify} from "./notify.js";
import "./theme.js";
import {AlertsPage, DeletePage, DevicesPage, LanguagePage, LimitsPage, PasskeysPage, PasswordPage, PaymentsPage, PinPage, SettingsPage, ThemePage, TimezonePage, TwoFactorPage} from "./AccountPages.jsx";
import {Back, BackContext, Logo, Nav, Symbol} from "./ui.jsx";
import {Language, Login, NewPin, Otp, Ready, Reset, SignUp} from "./auth.jsx";
import {Account, Amount, Deposit, HistoryPage, HomePage, Make, PayPage, Receipt, Review, SendPage, startPayment} from "./wallet.jsx";
import Portal from "./Portal.jsx";
import "./base.css";
import "./app.css";

import {HelpPage, TermsPage} from "./legal.jsx";
import Scan from "./Scan.jsx";
import {AboutPage, RatingPage} from "./About.jsx";
import {InboxPage} from "./Inbox.jsx";
import VerifyPage from "./Verify.jsx";
import Offers from "./Offers.jsx";
import Tariffs from "./Tariffs.jsx";
import {CaseNews} from "./Disputes.jsx";
import Guide from "./Guide.jsx";
const OPEN = {login: Login, signup: SignUp, reset: Reset, otp: Otp, newpin: NewPin, language: Language};
const AUTH = [...Object.keys(OPEN), "ready"];
const PRIVATE = {home: [HomePage, "home"], send: [SendPage, "send"], amount: [Amount], review: [Review], receipt: [Receipt, "home"], pay: [PayPage, "home"], make: [Make, "home"],
  paycode: [null, "home"], airtime: [null, "home"], offers: [Offers, "profile"], tariffs: [Tariffs, "profile"], deposit: [Deposit, "home"], profile: [SettingsPage, "profile"], payments: [PaymentsPage, "profile"], devices: [DevicesPage, "profile"], limits: [LimitsPage, "profile"], alerts: [AlertsPage, "profile"], lang: [LanguagePage, "profile"], theme: [ThemePage, "profile"], timezone: [TimezonePage, "profile"], pin: [PinPage, "profile"], password: [PasswordPage, "profile"], twofa: [TwoFactorPage, "profile"], passkeys: [PasskeysPage, "profile"], delete: [DeletePage, "profile"], account: [Account, "profile"], history: [HistoryPage, "profile"], ready: [Ready], verify: [VerifyPage, "profile"], inbox: [InboxPage, "home"], about: [AboutPage, "profile"], rating: [RatingPage, "profile"], scan: [Scan, "home"],
  help: [HelpPage, "profile"], terms: [TermsPage, "profile"], guide: [Guide, "profile"]};
const AUTH_TITLES = {language: "Language", signup: "Sign up", reset: "Reset PIN", otp: "Verification", newpin: "Security PIN"};
const waiting = new Set();   // payments still pending, to announce them when they succeed
const flow = {draft: {}};   // data carried between the steps of a sign-up or payment
let trail = [];

function Splash() {
  const [stage, setStage] = useState(0);
  useEffect(() => { const a = setTimeout(() => setStage(1), 2200), b = setTimeout(() => setStage(2), 2700); return () => { clearTimeout(a); clearTimeout(b) } }, []);
  if (stage === 2) return null;
  return <div id="splash" className={stage ? "gone" : ""} onClick={() => setStage(2)} aria-hidden="true"><Symbol /><Logo /><div className="tag"><span>DIGITAL</span> <span>FINANCE</span></div><div className="bar"><i /></div></div>;
}

function Customer({hash}) {
  const [me, setMe] = useState(null), [error, setError] = useState(""), [tick, setTick] = useState(0), flash = useRef("");
  const view = useRef();
  let page = hash;
  if (page.startsWith("r=")) { flow.draft = {kind: "request", provider: "lipa", party: page.slice(2)}; page = "amount"; try { history.replaceState(null, "", "#amount") } catch {} }
  if (!page && !hasLang()) page = "language";
  if (!OPEN[page] && !PRIVATE[page]) page = "home";
  const isPrivate = Boolean(PRIVATE[page]);

  useEffect(() => { view.current.scrollTop = 0 }, [page]);
  useEffect(() => {
    let live = true;
    (async () => {
      if (!customerToken.get() && skipSignIn() && !signedOut() && (isPrivate || page === "login")) { try { customerToken.set((await api("demo", {role: "customer"})).token) } catch {} }
      if (page === "login" && skipSignIn() && customerToken.get()) return go("home");
      if (customerToken.get()) setSignedOut(false);      // signed in again
      if (!isPrivate) return;
      if (!customerToken.get()) return go("login");
      try {
        const fresh = await api("me");
        if (!live) return;
        let done = false;
        for (const x of fresh.transactions) {
          if (x.status === "pending") waiting.add(x.ref);
          else if (waiting.delete(x.ref) && x.status === "succeeded") done = true;
        }
        if (done) notify();
        setRate(fresh.cdf_rate); setMe(fresh); setError("");
        if (page === "airtime") return startPayment(flow, "airtime", "airtime", fresh.phone);
        if (page === "paycode") return startPayment(flow, "request", "lipa");
      } catch (e) {
        if (e.status === 401) { flash.current = e.message; go("login") } else if (live) setError(e.message);
      }
    })();
    return () => { live = false };
  }, [page, tick]);
  // keep pending payments up to date
  useEffect(() => {
    const pending = me?.transactions.some(x => x.status === "pending");
    if (!me || !(pending ? ["home", "receipt", "history"] : ["home", "inbox", "receipt", "history"]).includes(page)) return;
    const timer = setTimeout(() => setTick(n => n + 1), pending ? 3000 : 10000);   // also picks up news from an administrator
    return () => clearTimeout(timer);
  }, [me, page]);

  if (page === "home" || page === "login") trail = [page];
  else if (trail[trail.length - 2] === page) trail.pop();
  else if (trail[trail.length - 1] !== page) trail.push(page);
  const back = ["home", "login"].includes(page) || (page === "language" && !hash) ? null :
    <Back onClick={() => go(page === "receipt" ? "home" : trail[trail.length - 2] || (customerToken.get() ? "home" : "login"))} />;

  const [Screen, tab] = isPrivate ? PRIVATE[page] : [OPEN[page]];
  const ready = !isPrivate || Boolean(me);
  const auth = AUTH.includes(page);
  return (
    <div id="app">
      <Splash />
      <div id="demo">{offline() ? "Offline demo · PIN 1234 · nothing is real" : "Demo · simulated money, providers and SMS"}</div>
      <main id="view" ref={view} className={(auth ? "auth " : "") + (auth && back ? "hasback " : "") + (page === "login" ? "welcome " : "") + "enter"}>
        <div className="screen" key={page + (ready ? "" : "-wait")}>
          {back && auth && <div className="floatback">{back}<span>{t(AUTH_TITLES[page])}</span></div>}
          {!auth && !(ready && Screen) && back}
          {error && <p className="error">{error}</p>}
          {ready && Screen && <BackContext.Provider value={auth ? null : back}>
            <Screen me={me} flow={flow} flash={flash.current} refresh={() => { if (page === "language") go("language"); setTick(n => n + 1) /* redraws in the new language, same screen */ }} />
          </BackContext.Provider>}
        </div>
      </main>
      {isPrivate && me && ["home", "history", "inbox"].includes(page) && <CaseNews me={me} flow={flow} />}
      {isPrivate && !auth && <Nav tab={tab || {transfer: "send"}[flow.draft.kind] || "home"} />}
    </div>
  );
}

function App() {
  const hash = useHash();
  const portal = location.pathname.endsWith("portal.html") || (offline() && hash.split("/")[0] === "portal");
  useEffect(() => { document.title = portal ? "LIPAPay portals" : "LIPAPay" }, [portal]);
  return portal ? <Portal hash={hash} /> : <Customer hash={hash} />;
}

createRoot(document.getElementById("root")).render(<App />);
