import {CountryPicker} from "./CountryPicker.jsx";
import {Sheet} from "./wallet.jsx";
import {Faq, TermsText} from "./legal.jsx";
import {useEffect, useState} from "react";
import {Check, Download, Eye, EyeOff, ShieldCheck} from "lucide-react";
import {api, customerToken, go} from "./lib.js";
import {t, lang, setLang} from "./i18n.js";
import {Boxes, Field, Form, Hero, Logo, NetworkIcon} from "./ui.jsx";

const signIn = async result => { customerToken.set((await result).token); go("home") };
const phoneProps = {type: "tel", inputMode: "tel", autoComplete: "tel-national", placeholder: "+243 8XX XXX XXX"};
const withTimer = o => ({...o, until: Date.now() + 120000});

function Page({step, title, sub, back, children}) {
  return <><Hero back={back} /><div className="sheet">{step && <div className="step">{step}</div>}<h1>{title}</h1><p className="sub">{sub}</p>{children}</div></>;
}

export function Language({refresh}) {
  return (
    <>
      <div className="hero"><Logo /><h2>{t("Country and language")}</h2><p>{t("Choose your country and preferred language to get started.")}</p></div>
      <div className="sheet">
        <label>{t("Country")}</label>
        <CountryPicker onChosen={() => go("home")} />
        <label>{t("Language")}</label>
        <div className="langpick" role="radiogroup" aria-label={t("Language")}>
          {[["en", "English"], ["fr", "Français"]].map(([k, n]) =>
            <button type="button" key={k} role="radio" aria-checked={k === lang()} data-lang={k} onClick={() => { setLang(k); refresh() }}>{k === lang() && <Check size={14} />}{n}</button>)}
        </div>
        <button className="btn" id="continue" onClick={() => { setLang(lang()); go("home") }}>{t("Continue")}</button>
      </div>
    </>
  );
}

const Docs = ({doc, close}) => doc ? <Sheet title={t(doc === "terms" ? "Terms and conditions" : "Help and support")} onClose={close}>
  <div className="docscroll">{doc === "terms" ? <TermsText /> : <><Faq /><p className="hint">{t("Sign in to send us a message.")}</p></>}</div>
</Sheet> : null;

export function Login({flash, refresh}) {
  const [doc, setDoc] = useState("");
  const [number, setNumber] = useState("");
  const [peek, setPeek] = useState(false), [step, setStep] = useState(null);
  return (
    <>
      <Hero tag="DIGITAL FINANCE"><h2><span>Your money.</span><span>Your control.</span></h2><i className="dot" /><p>A simpler, safer way to move money.</p></Hero>
      <div className="sheet">
        <h1>Welcome back</h1><p className="sub">Sign in to your <b>LIPAPay</b> account</p>
        {flash && <div className="note">{flash}</div>}
        <Form label="Sign in securely" onSubmit={async f => {
          const r = await api("login", f);
          if (r.code_needed) return setStep(r);       // two-factor sign-in: now ask for the code
          return signIn(Promise.resolve(r));
        }}>
          <label htmlFor="phone">Phone number or email</label>
          <div className="joined">
            {!/[A-Za-z@]/.test(number) && <><NetworkIcon number={number} /><CountryPicker onChosen={refresh} compact /></>}
            <input id="phone" name="phone" type="text" inputMode="email" autoComplete="username" placeholder="Phone number or email address" onInput={e => setNumber(e.target.value)} />
          </div>
          <label htmlFor="pin">Security PIN</label>
          <div className="joined">
            <input id="pin" name="pin" type={peek ? "text" : "password"} inputMode="numeric" maxLength={4} autoComplete="off" placeholder="Enter your 4-digit PIN" />
            <button type="button" aria-label={peek ? "Hide PIN" : "Show PIN"} onClick={() => setPeek(!peek)}>{peek ? <EyeOff size={18} /> : <Eye size={18} />}</button>
          </div>
          {step && <><label htmlFor="code">Sign-in code</label><input id="code" name="code" inputMode="numeric" maxLength={6} autoComplete="one-time-code" />
            {step.sent_to && <p className="note">We sent a 6-digit code to <b>{step.sent_to}</b>.</p>}</>}
          <div className="right"><button type="button" className="link" onClick={() => go("reset")}>Forgot PIN?</button></div>
        </Form>
        <div className="center"><button className="link" onClick={() => go("signup")}>New here? Create an account</button></div>
        {!window.Capacitor?.isNativePlatform?.() && <div className="center"><a className="link" href="/LIPAPay.apk" download="LIPAPay.apk" style={{display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none"}}><Download size={15} />Download Android app (APK)</a></div>}
        <p className="legal">By continuing, you agree to our <button type="button" className="link" data-open="terms" onClick={() => setDoc("terms")}>Terms &amp; Privacy Policy</button>. <button type="button" className="link" data-open="help" onClick={() => setDoc("help")}>Need help?</button></p>
        <Docs doc={doc} close={() => setDoc("")} />
      </div>
    </>
  );
}

export function SignUp({back, flow}) {
  const [doc, setDoc] = useState("");
  return (
    <Page back={back} step="STEP 1 OF 3 · CREATE YOUR ACCOUNT" title="Create your account" sub="Enter your mobile number and email. We’ll send a 6-digit verification code to your email.">
      <Form label="Continue" onSubmit={async f => { flow.otp = withTimer(await api("signup", {...f, terms: f.terms === "on"})); go("otp") }}>
        <Field label="Full name" name="name" autoComplete="name" placeholder="Your full name" />
        <Field label="Mobile number" name="phone" detect {...phoneProps} />
        <Field label="Email address" name="email" type="email" autoComplete="email" placeholder="name@example.com" required />
        <label className="check"><input type="checkbox" name="terms" /><span>I agree to the <button type="button" className="link" data-open="terms" onClick={() => setDoc("terms")}>Terms and Conditions</button>, including how my information is used.</span></label>
      </Form>
      <div className="center"><button className="link" onClick={() => go("login")}>Already have an account? Sign in</button></div>
      <Docs doc={doc} close={() => setDoc("")} />
    </Page>
  );
}

export function Reset({back, flow}) {
  const [mode, setMode] = useState("code"), [sent, setSent] = useState("");
  const change = m => { setMode(m); setSent("") };
  const phone = <Field label="Phone number or email" name="phone" type="text" inputMode="email" autoComplete="username" placeholder="Phone number or email address" />;
  return (
    <Page back={back} title="Reset your PIN" sub={mode === "help" ? "Ask support for help. After checking who you are, they email a reset code to the address on your account."
      : mode === "have" ? "Type your phone number or email, then the code sent to your email." : "We’ll send a 6-digit code to your registered email. Your old PIN is never shown or sent."}>
      {mode === "code" && <Form key="code" label="Send code" onSubmit={async f => { flow.otp = withTimer(await api("reset", f)); go("otp") }}>{phone}</Form>}
      {mode === "help" && <Form key="help" label="Ask support" onSubmit={async f => setSent((await api("reset/help", f)).message)}>{phone}</Form>}
      {mode === "have" && <Form key="have" label="Continue" onSubmit={async f => { flow.ticket = (await api("otp/verify", f)).ticket; flow.otp = {purpose: "reset"}; go("newpin") }}>
        {phone}<label htmlFor="code">Code from your email</label><input id="code" name="code" inputMode="numeric" maxLength={6} autoComplete="one-time-code" /></Form>}
      {sent && <div className="note" role="status" data-help-sent="">{sent}</div>}
      <div className="center">
        {mode !== "help" && <p><button type="button" className="link" data-reset="help" onClick={() => change("help")}>Can’t receive the code? Ask support</button></p>}
        {mode !== "have" && <p><button type="button" className="link" data-reset="have" onClick={() => change("have")}>I have a code from support</button></p>}
        {mode !== "code" && <p><button type="button" className="link" onClick={() => change("code")}>Send me a new code instead</button></p>}
      </div>
    </Page>
  );
}

export function Otp({back, flow}) {
  const [otp, setOtp] = useState(flow.otp), [now, setNow] = useState(Date.now()), [error, setError] = useState("");
  useEffect(() => { if (!otp) go("login"); const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i) }, []);
  if (!otp) return null;
  const left = Math.max(0, Math.round((otp.until - now) / 1000));
  return (
    <Page back={back} step="STEP 2 OF 3 • VERIFY YOUR ACCOUNT" title="Verify your email" sub={otp.sent_to ? "We sent a 6-digit verification code by email to" : "If the account is eligible, we sent a 6-digit verification code to"}>
      <div className="split"><b>{otp.sent_to || otp.phone}</b><button className="link" onClick={() => go("login")}>Change account</button></div>
      <Form label="Verify & continue" onSubmit={async f => { flow.ticket = (await api("otp/verify", {phone: otp.phone, code: f.code})).ticket; go("newpin") }}>
        <Boxes label="Verification code" name="code" length={6} masked={false} />
        <p className="hint">{left ? `Code expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Code expired. Request a new one."}</p>
      </Form>
      <div className="center">
        <button className="link" onClick={async () => { try { flow.otp = withTimer(await api("otp/resend", {phone: otp.phone})); setOtp(flow.otp); setError("") } catch (e) { setError(e.message) } }}>Didn’t receive a code? Resend code</button>
        <div className="error">{error}</div>
        <p className="hint"><ShieldCheck size={14} /> Secure verification • Never share your code</p>
      </div>
    </Page>
  );
}

export function NewPin({back, flow}) {
  useEffect(() => { if (!flow.ticket) go("login") }, []);
  return (
    <Page back={back} step="STEP 3 OF 3 • SECURE YOUR ACCOUNT" title="Create your secure PIN" sub="Choose a 4-digit PIN to authorize payments and protect your wallet.">
      <Form label={flow.otp?.purpose === "reset" ? "Save new PIN" : "Create my account"} onSubmit={async f => {
        customerToken.set((await api("pin", {...f, ticket: flow.ticket})).token); flow.ticket = flow.otp = null; go("ready");
      }}>
        <Boxes label="New 4-digit PIN" name="pin" length={4} />
        <Boxes label="Confirm your PIN" name="confirm" length={4} />
        <div className="note">Never share your PIN. LIPAPay will never ask for it.</div>
      </Form>
    </Page>
  );
}

export function Ready({me}) {
  return (
    <>
      <Hero className="ok" />
      <div className="sheet center">
        <div className="badge green succeeded"><Check size={50} strokeWidth={3} /></div>
        <div className="verified">ACCOUNT VERIFIED</div><h1>You’re all set!</h1>
        <p className="sub">Your LIPAPay account is ready.</p>
        <div className="registered"><small>REGISTERED MOBILE NUMBER</small><b>{me.phone}</b></div>
        <button className="btn go" onClick={() => go("home")}>Go to my wallet</button>
        <p className="legal">Welcome to LIPAPay</p>
      </div>
    </>
  );
}
