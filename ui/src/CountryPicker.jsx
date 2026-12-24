import {useState} from "react";
import {ChevronDown, Check, Map as MapIcon} from "lucide-react";
import {Row} from "./ui.jsx";
import {COUNTRIES, OTHERS, SIZE} from "./africa.js";
import {Sheet} from "./wallet.jsx";
import {lang, setLang, t} from "./i18n.js";

const AVAILABLE = ["CD"];      // the only country the server accepts numbers from
const DEFAULT_LANG = {CD: "fr"};
const FR = {CM: "Cameroun", CF: "Centrafrique", TD: "Tchad", CG: "Congo", CD: "RD Congo", AO: "Angola", GQ: "Guinée équatoriale", GA: "Gabon", ST: "Sao Tomé-et-Principe", RW: "Rwanda", BI: "Burundi"};
const flag = iso => String.fromCodePoint(...[...iso].map(c => 127397 + c.charCodeAt(0)));
const nameOf = c => lang() === "fr" ? FR[c.iso] : c.name;
const SMALL = ["RW", "BI", "GQ", "ST"];   // too small to tap on the shape alone

function CountryMap({picked, onPick}) {
  return (
    <svg className="camap" viewBox={`0 0 ${SIZE[0]} ${SIZE[1]}`} role="group" aria-label={t("Map of Central Africa")}>
      <path className="other" d={OTHERS} />
      {COUNTRIES.map(c => {
        const cls = "land" + (AVAILABLE.includes(c.iso) ? " open" : "") + (picked === c.iso ? " picked" : "");
        return (
          <g key={c.iso} className={cls} data-country={c.iso} role="button" tabIndex={0} aria-label={nameOf(c)}
            onClick={() => onPick(c)} onKeyDown={e => { if (e.key === "Enter") onPick(c) }}>
            <path d={c.d} />
            {SMALL.includes(c.iso) && <circle cx={c.at[0]} cy={c.at[1]} r="8" />}
            <text x={c.at[0]} y={c.at[1] + 2.8}>{c.iso}</text>
          </g>
        );
      })}
    </svg>
  );
}

// A small button showing the country; tapping it opens the map.
export function CountryPicker({compact, row, onChosen}) {
  const home = COUNTRIES.find(c => c.iso === "CD");
  const [open, setOpen] = useState(false), [picked, setPicked] = useState("CD");
  const current = COUNTRIES.find(c => c.iso === picked), ready = AVAILABLE.includes(picked);
  const close = () => { setOpen(false); setPicked("CD") };
  // An available country opens straight away, in its own language. The others only show "Coming soon".
  const choose = c => {
    setPicked(c.iso);
    if (!AVAILABLE.includes(c.iso)) return;
    setLang(DEFAULT_LANG[c.iso]); setOpen(false); onChosen?.();
  };
  return (
    <>
      {row ? <Row icon={MapIcon} title={t("Country")} note={`${nameOf(home)} +${home.dial}`} data-item="country" data-open="countries" onClick={() => setOpen(true)} /> :
      <div className={compact ? "dialwrap" : "countryline"}>
        <button type="button" className={compact ? "dial" : "countrychip"} data-open="countries" aria-label={`${t("Country")}: ${nameOf(home)}`} onClick={() => setOpen(true)}>
          <span aria-hidden="true">{flag(home.iso)}</span>{!compact && <b>{nameOf(home)}</b>}<span>+{home.dial}</span><ChevronDown size={14} />
        </button>
        {!compact && <button type="button" className="countrychip mapbtn" data-open="map" onClick={() => setOpen(true)}><MapIcon size={15} />{t("Select on map")}</button>}
      </div>}
      {open && <Sheet title={t("Select your country")} onClose={close}>
        <CountryMap picked={picked} onPick={choose} />
        <div className={"countryinfo" + (ready ? " ready" : "")} role={ready ? "button" : "status"} tabIndex={ready ? 0 : undefined} onClick={() => choose(current)}>
          <span aria-hidden="true">{flag(current.iso)}</span>
          <p><b>{nameOf(current)}</b><small>+{current.dial} · {t(ready ? "Tap to open in French" : "Coming soon")}</small></p>
          {ready && <Check size={20} />}
        </div>
      </Sheet>}
    </>
  );
}
