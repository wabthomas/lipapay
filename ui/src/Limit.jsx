import {useEffect, useState} from "react";
import {zone} from "./zone.js";
import {ChevronRight, Hourglass, ShieldCheck} from "lucide-react";
import {go, money} from "./lib.js";
import {lang, t} from "./i18n.js";

const two = n => String(n).padStart(2, "0");

// The daily limit of an unverified account: what is left, or when paying opens again.
export default function Limit({me}) {
  const k = me.kyc, [now, setNow] = useState(Date.now() / 1000);
  const waiting = Boolean(k && k.status !== "verified" && k.next && k.next > now);
  useEffect(() => { if (!waiting) return; const timer = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(timer) }, [waiting]);
  if (!k || k.status === "verified" || !k.spent) return null;
  const left = Math.max(0, k.limit - k.spent);
  if (!waiting) return left >= 100 ? <p className="limitleft" data-limit="left">{t("Left to pay today:")} <b>{money(left, "USD")}</b></p> : null;
  const s = Math.ceil(k.next - now);
  const when = new Date(k.next * 1000).toLocaleString(lang() === "fr" ? "fr-FR" : "en-GB", {timeZone: zone(), weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"});
  const passed = Math.min(1, Math.max(0, 1 - s / 86400));
  return (
    <div className="limitcard" data-limit="reached" role="status">
      <div className="limitrow">
        <span className="limitring" style={{"--p": passed}} aria-hidden="true"><Hourglass size={17} /></span>
        <span className="limitinfo"><b>{t("Daily limit reached")}</b><small>{money(k.next_amount, "USD")} {t("available")} {when}</small></span>
        <span className="limitclock" role="timer" aria-label={t("Time remaining")}><strong>{two(Math.floor(s / 3600))}:{two(Math.floor(s / 60) % 60)}:{two(s % 60)}</strong><small>{t("remaining")}</small></span>
      </div>
      {k.status !== "pending" && <button type="button" className="limitverify" onClick={() => go("verify")}><ShieldCheck size={14} />{t("Verify your identity to remove this limit")}<ChevronRight size={14} /></button>}
    </div>
  );
}
