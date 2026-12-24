import {useEffect, useRef, useState} from "react";
import jsQR from "jsqr";
import {Camera, ImagePlus, Keyboard} from "lucide-react";
import {api, go, setCurrency} from "./lib.js";
import {t} from "./i18n.js";
import {Title} from "./ui.jsx";

// What a scanned code asks us to pay. Only LIPAPay codes are accepted; a link in a QR code is never opened.
export function readCode(text) {
  const s = String(text).trim();
  let m = /(?:#r=|^LIPAPAY:)(R[0-9A-F]{8})$/i.exec(s);
  if (m) return {kind: "request", party: m[1].toUpperCase()};
  m = /^LIPAPAY-MERCHANT:([A-Z0-9]{4,12})$/i.exec(s);
  return m ? {kind: "merchant", party: m[1].toUpperCase()} : null;
}

// jsQR on a frame or a photo, scaled down so large pictures stay fast
function decode(source, width, height, canvas) {
  const k = Math.min(1, 800 / Math.max(width, height));
  canvas.width = Math.round(width * k); canvas.height = Math.round(height * k);
  const ctx = canvas.getContext("2d", {willReadFrequently: true});
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const found = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
  return found && found.data;
}

export default function Scan({flow}) {
  const video = useRef(), busy = useRef(false), last = useRef(""), alive = useRef(true);
  const [state, setState] = useState("starting"), [message, setMessage] = useState(""), [attempt, setAttempt] = useState(0);

  const handle = async text => {
    if (busy.current) return;
    const code = readCode(text);
    if (!code) return setMessage(t("This is not a LIPAPay QR code."));
    busy.current = true; setMessage("");
    try {
      flow.draft = {...code, provider: "lipa"}; flow.quote = flow.key = null;
      if (navigator.vibrate) navigator.vibrate(60);
      if (code.kind === "merchant") return go("amount");     // the buyer types the amount
      const quote = await api("quote", flow.draft);         // a request already has its amount
      if (!alive.current) return;
      flow.draft.currency = quote.currency; setCurrency(quote.currency); flow.quote = quote; go("review");
    } catch (e) { flow.draft = {}; setMessage(e.message); busy.current = false }
  };

  useEffect(() => {
    alive.current = true;
    let stream, timer;
    const canvas = document.createElement("canvas");
    const look = () => {
      const v = video.current;
      if (v && v.videoWidth) {
        const text = decode(v, v.videoWidth, v.videoHeight, canvas);
        if (text && text !== last.current) { last.current = text; handle(text) }
      }
      timer = setTimeout(look, 200);
    };
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: "environment"}}, audio: false});
        if (!alive.current) return stream.getTracks().forEach(x => x.stop());
        video.current.srcObject = stream; await video.current.play(); setState("on"); look();
      } catch { if (alive.current) setState("blocked") }
    })();
    return () => { alive.current = false; clearTimeout(timer); if (stream) stream.getTracks().forEach(x => x.stop()) };
  }, [attempt]);

  const photo = async e => {
    const file = e.target.files[0]; e.target.value = "";
    if (!file) return;
    const url = URL.createObjectURL(file), img = new Image();
    img.src = url;
    try {
      await img.decode();
      const text = decode(img, img.naturalWidth, img.naturalHeight, document.createElement("canvas"));
      if (text) await handle(text); else setMessage(t("No QR code found in that picture."));
    } catch { setMessage(t("That picture could not be read.")) }
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <Title sub={t("Point the camera at a LIPAPay QR code.")}>{t("Scan & Pay")}</Title>
      <div className={"viewfinder " + state}>
        <video ref={video} muted playsInline />
        <div className="aim"><i /></div>
        {state !== "on" && <div className="camnote"><Camera size={30} />
          <p>{t(state === "starting" ? "Allow the camera to start scanning." : "The camera is not available. Allow camera access, or take a photo of the code below.")}</p>
          {state === "blocked" && <button type="button" className="btn" onClick={() => { setState("starting"); setAttempt(n => n + 1) }}>{t("Open camera")}</button>}</div>}
      </div>
      {message && <p className="error" role="alert">{message}</p>}
      <div className="scanbtns">
        <label className="btn alt filebtn"><Camera size={16} />{t("Take photo")}<input type="file" accept="image/*" capture="environment" onChange={photo} /></label>
        <label className="btn alt filebtn" data-pick="gallery"><ImagePlus size={16} />{t("Saved picture")}<input type="file" accept="image/*" onChange={photo} /></label>
        <button type="button" className="btn alt" data-go="pay" onClick={() => go("pay")}><Keyboard size={16} />{t("Enter code")}</button>
      </div>
    </>
  );
}
