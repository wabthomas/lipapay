import {useMemo, useState} from "react";
import {Download, MessageCircle, Share2} from "lucide-react";
import {Sheet} from "./wallet.jsx";
import {t} from "./i18n.js";

const FONT = '"Inter Variable", Inter, system-ui, sans-serif';

// draws the receipt as a picture; everything on it comes from what the receipt screen shows
function draw({head, amount, status, color, rows}) {
  const W = 1080, H = 560 + rows.length * 84 + 150;
  const canvas = Object.assign(document.createElement("canvas"), {width: W, height: H});
  const c = canvas.getContext("2d");
  const write = (text, x, y, size, {weight = 400, fill = "#1b1b1f", align = "left", max = W - 140} = {}) => {
    do { c.font = `${weight} ${size}px ${FONT}` } while (c.measureText(text).width > max && --size > 16);
    c.fillStyle = fill; c.textAlign = align; c.fillText(text, x, y);
  };
  c.fillStyle = "#fff"; c.fillRect(0, 0, W, H);
  c.fillStyle = "#1c1b20"; c.fillRect(0, 0, W, 170);
  write("LIPA", 70, 108, 68, {weight: 800, fill: "#fff"});
  write("Pay", 70 + c.measureText("LIPA").width, 108, 68, {weight: 800, fill: "#e8323a"});
  write(t("Receipt"), W - 70, 104, 36, {fill: "#c9c9d1", align: "right"});
  write(head, W / 2, 270, 48, {weight: 600, align: "center"});
  write(amount, W / 2, 385, 96, {weight: 800, align: "center"});
  write(status, W / 2, 455, 38, {weight: 700, fill: color, align: "center"});
  rows.forEach(([k, v], i) => {
    const y = 560 + i * 84;
    c.fillStyle = "#e8e8ec"; c.fillRect(70, y - 56, W - 140, 2);
    write(k, 70, y, 34, {fill: "#6d6d76", max: 340});
    write(String(v), W - 70, y, 36, {weight: 600, align: "right", max: 580});
  });
  write(t("LIPAPay official transaction receipt"), W / 2, H - 55, 30, {fill: "#8a8a93", align: "center"});
  return canvas.toDataURL("image/png");
}

const toFile = (url, name) => new File([Uint8Array.from(atob(url.split(",")[1]), c => c.charCodeAt(0))], name, {type: "image/png"});

// inside the Android and iOS apps the web view cannot share or download files, so the phone does it
const native = () => window.Capacitor?.isNativePlatform?.();
async function shareNative(url, name) {
  const {uri} = await window.Capacitor.nativePromise("Filesystem", "writeFile", {path: name, data: url.split(",")[1], directory: "CACHE"});
  await window.Capacitor.nativePromise("Share", "share", {files: [uri]});
}

export default function ShareReceipt({receipt, onClose}) {
  const url = useMemo(() => draw(receipt), []), [note, setNote] = useState("");
  const name = `LIPAPay-${receipt.ref}.png`;
  const file = useMemo(() => toFile(url, name), [url]);
  const canShare = Boolean(native() || navigator.canShare && navigator.canShare({files: [file]}));
  const save = () => {
    const a = Object.assign(document.createElement("a"), {href: url, download: name});
    document.body.append(a); a.click(); a.remove();
  };
  // true once the phone's own share menu has handled it
  const share = async () => {
    if (!canShare) return false;
    try { await (native() ? shareNative(url, name) : navigator.share({files: [file]})); return true }
    catch (e) { return e.name === "AbortError" || /cancel/i.test(e.message) }
  };
  const whatsapp = async () => {
    if (await share()) return;
    if (native()) return setNote("The image could not be shared. Try again.");
    // WhatsApp links cannot carry a file, so the picture is saved for the person to attach
    save();
    setNote("Image saved. In WhatsApp, choose a chat and attach it.");
    window.open("https://wa.me/", "_blank", "noopener");
  };
  return (
    <Sheet title={t("Share receipt")} onClose={onClose}>
      <img className="receiptimg" src={url} alt={`${t("Receipt")} ${receipt.ref}`} />
      <button type="button" className="btn wa" data-whatsapp="" onClick={whatsapp}><MessageCircle size={18} />{t("Send on WhatsApp")}</button>
      <div className="receiptactions">
        {!native() && <button type="button" className="btn alt" data-save="" onClick={() => { save(); setNote("Image saved.") }}><Download size={17} />{t("Save image")}</button>}
        {canShare && <button type="button" className="btn alt" data-more="" onClick={async () => { if (!await share()) setNote("Press and hold the image to save or send it.") }}><Share2 size={17} />{t("Other apps")}</button>}
      </div>
      <p className="hint center" role="status">{t(note || "Press and hold the image to save or send it.")}</p>
    </Sheet>
  );
}
