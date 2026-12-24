import {useEffect, useRef, useState} from "react";
import {BadgeCheck, Camera, Clock, ShieldCheck, ChevronRight} from "lucide-react";
import {api, go} from "./lib.js";
import {t} from "./i18n.js";
import {Title} from "./ui.jsx";

const STEPS = [
  {key: "document", face: false, head: "Photo of your ID", tip: "Fit the whole document in the frame. All text must be readable."},
  {key: "selfie", face: true, head: "Look straight at the camera", tip: "Remove hats and glasses. Fit your face in the oval."},
  {key: "turned", face: true, head: "Now turn your head to the side", tip: "This shows a real person is in front of the camera."},
];
const DOCS = [["voter", "Voter card"], ["passport", "Passport"], ["licence", "Driving licence"]];

// a picture or video frame as a small JPEG
function shrink(source, width, height) {
  const k = Math.min(1, 720 / Math.max(width, height)), canvas = document.createElement("canvas");
  canvas.width = Math.round(width * k); canvas.height = Math.round(height * k);
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", .72);
}

function Capture({step, onPhoto}) {
  const video = useRef(), [state, setState] = useState("starting"), [error, setError] = useState("");
  useEffect(() => {
    let stream, live = true;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: step.face ? "user" : "environment"}}, audio: false});
        if (!live) return stream.getTracks().forEach(x => x.stop());
        video.current.srcObject = stream; await video.current.play(); setState("on");
      } catch { if (live) setState("blocked") }
    })();
    return () => { live = false; if (stream) stream.getTracks().forEach(x => x.stop()) };
  }, []);
  const file = async e => {
    const picked = e.target.files[0]; e.target.value = "";
    if (!picked) return;
    const url = URL.createObjectURL(picked), img = new Image();
    img.src = url;
    try { await img.decode(); onPhoto(shrink(img, img.naturalWidth, img.naturalHeight)) } catch { setError(t("That picture could not be read.")) }
    URL.revokeObjectURL(url);
  };
  return (
    <>
      <h3>{t(step.head)}</h3><p className="sub">{t(step.tip)}</p>
      <div className={"viewfinder capture " + (step.face ? "selfiecam " : "idcam ") + state}>
        <video ref={video} muted playsInline />
        <div className="guide" />
        {state !== "on" && <div className="camnote"><Camera size={30} /><p>{t(state === "starting" ? "Allow the camera to continue." : "The camera is not available. Take the photo with the button below.")}</p></div>}
      </div>
      {error && <p className="error">{error}</p>}
      {state === "on" && <button type="button" className="btn" data-shoot={step.key} onClick={() => onPhoto(shrink(video.current, video.current.videoWidth, video.current.videoHeight))}><Camera size={18} />{t("Take photo")}</button>}
      {state === "blocked" && <label className="btn filebtn camfile"><Camera size={18} />{t("Take photo")}<input type="file" accept="image/*" capture={step.face ? "user" : "environment"} data-file={step.key} onChange={file} /></label>}
    </>
  );
}

export default function VerifyPage({me, refresh}) {
  const status = me.kyc.status;
  const [docType, setDocType] = useState("voter"), [consent, setConsent] = useState(false), [step, setStep] = useState(-1);
  const [photos, setPhotos] = useState({}), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const send = async () => {
    setBusy(true); setError("");
    try { await api("kyc", {...photos, doc_type: docType, consent}); refresh() } catch (e) { setError(e.message) }
    setBusy(false);
  };
  const title = <Title>{t("Identity verification")}</Title>;
  if (status === "verified") return <>{title}<div className="card center kycstate ok" data-kyc="verified"><BadgeCheck size={54} /><h2>{t("Verified")}</h2><p className="sub">{t("Your identity is confirmed. You have full access.")}</p></div></>;
  if (status === "pending") return <>{title}<div className="card center kycstate" data-kyc="pending"><Clock size={54} /><h2>{t("Under review")}</h2><p className="sub">{t("Our team is comparing your selfies with your ID. We will notify you.")}</p></div></>;
  return (
    <>
      {title}
      {step < 0 && <>
        {status === "rejected" && <p className="error" role="alert">{t("Not approved")}: {me.kyc.reason}</p>}
        <div className="card center kycstate"><ShieldCheck size={46} /><h2>{t("Unlock full access")}</h2>
          <p className="sub">{t("Without verification you can pay up to $100 a day. Verified customers can pay up to $1,000 per transaction.")}</p></div>
        <label htmlFor="doctype">{t("Identity document")}</label>
        <select id="doctype" value={docType} onChange={e => setDocType(e.target.value)}>{DOCS.map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}</select>
        <label className="check"><input type="checkbox" id="consent" checked={consent} onChange={e => setConsent(e.target.checked)} /><span>{t("I agree that LIPAPay stores my ID photo and selfies to check my identity.")}</span></label>
        <button type="button" className="btn" data-start="" disabled={!consent} onClick={() => setStep(0)}>{t("Start verification")}</button>
      </>}
      {step >= 0 && <p className="kycdots" aria-label={`${Math.min(step + 1, 3)} / 3`}>{STEPS.map((s, i) => <i key={s.key} className={i <= step ? "on" : ""} />)}</p>}
      {step >= 0 && step < 3 && <Capture key={step} step={STEPS[step]} onPhoto={data => { setPhotos({...photos, [STEPS[step].key]: data}); setStep(step + 1) }} />}
      {step === 3 && <>
        <h3>{t("Check your photos")}</h3>
        <div className="kycshots">{STEPS.map(s => <img key={s.key} src={photos[s.key]} alt={t(s.head)} />)}</div>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="btn" data-send="" disabled={busy} onClick={send}>{t("Send for review")}</button>
        <button type="button" className="btn alt" onClick={() => setStep(0)}>{t("Take them again")}</button>
      </>}
    </>
  );
}

export const KycBanner = ({me}) => me.kyc && me.kyc.status !== "verified" && !(me.kyc.next > Date.now() / 1000) &&     // the limit card takes its place
  <button type="button" className="note kycbanner" data-go="verify" onClick={() => go("verify")}><ShieldCheck size={20} />
    <span><b>{t(me.kyc.status === "pending" ? "Identity under review" : "Verify your identity")}</b>
      <small>{t(me.kyc.status === "pending" ? "We will tell you when it is done." : "Pay more than $100 a day")}</small></span><ChevronRight size={18} className="chev" /></button>;
