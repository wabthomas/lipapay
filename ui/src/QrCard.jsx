import {useState} from "react";
import qrcode from "qrcode-generator";
import {Check, Copy, Download, Share2} from "lucide-react";
import {money, offline} from "./lib.js";
import {t} from "./i18n.js";

// The QR code holds the payment link, so any phone camera can open it. The offline demo has no address, only the code.
// a QR code as crisp SVG squares
export function QrSvg({text, label}) {
  const qr = qrcode(0, "M");
  qr.addData(text); qr.make();
  const n = qr.getModuleCount(), size = n + 6;
  let dots = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) dots += `M${x + 3} ${y + 3}h1v1h-1z`;
  return <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges"><rect width={size} height={size} fill="#fff" /><path d={dots} fill="#17171a" /></svg>;
}

export default function QrCard({made, heading}) {
  const [copied, setCopied] = useState(false);
  const link = offline() ? `LIPAPAY:${made.code}` : `${location.href.split("#")[0]}#r=${made.code}`;
  const qr = qrcode(0, "M");
  qr.addData(link); qr.make();
  const n = qr.getModuleCount(), quiet = 3, size = n + quiet * 2;
  let dots = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) dots += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  const amount = money(made.amount, made.currency);
  const save = () => {
    const scale = 16, canvas = document.createElement("canvas");
    canvas.width = canvas.height = size * scale;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale); ctx.fillStyle = "#17171a"; ctx.fill(new Path2D(dots));
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png"); a.download = `lipapay-${made.code}.png`; a.click();
  };
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true) } catch {} };
  return (
    <div className="card center made qrcard">
      <small>{heading}</small><div className="qramount">{amount}</div>
      <div className="qrframe"><svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t("QR code to pay this request")} shapeRendering="crispEdges"><rect width={size} height={size} fill="#fff" /><path d={dots} fill="#17171a" /></svg></div>
      <p className="sub">{t("The payer opens Scan & Pay in LIPAPay and points the camera here.")}</p>
      <h1 id="code">{made.code}</h1>
      <div className="qrbtns">
        {navigator.share && <button type="button" className="photobtn" onClick={() => navigator.share({title: "LIPAPay", text: `${heading} · ${amount}`, url: offline() ? undefined : link}).catch(() => {})}><Share2 size={16} />{t("Share")}</button>}
        <button type="button" className="photobtn" onClick={copy}>{copied ? <Check size={16} /> : <Copy size={16} />}{t(copied ? "Copied" : "Copy link")}</button>
        <button type="button" className="photobtn" onClick={save}><Download size={16} />{t("Save QR")}</button>
      </div>
    </div>
  );
}
