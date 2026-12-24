import {COUNTRIES, OTHERS, SIZE} from "./africa.js";
import {t} from "./i18n.js";
import "./legalart.css";
import "./aboutart.css";

// Central Africa, with payments going out from DR Congo to each country and coming back.
const home = COUNTRIES.find(c => c.iso === "CD");
const abroad = COUNTRIES.filter(c => c !== home);
const arc = (a, b, lift) => `M${a[0]} ${a[1]}Q${(a[0] + b[0]) / 2 + lift} ${(a[1] + b[1]) / 2 - Math.abs(lift) - 8} ${b[0]} ${b[1]}`;

export default function AboutArt() {
  return (
    <div className="lghero about">
      <svg className="paymap" viewBox={`0 0 ${SIZE[0]} ${SIZE[1]}`} role="img" aria-label={t("Payments moving between DR Congo and other countries on a map of Central Africa")}>
        <path className="outside" d={OTHERS} />
        {abroad.map((c, i) => <path key={c.iso} className="nation" style={{"--i": i}} d={c.d} />)}
        <path className="nation home" d={home.d} />
        {abroad.map((c, i) => {
          const out = i % 2 === 0, path = out ? arc(home.at, c.at, 10) : arc(c.at, home.at, -10), begin = `${(i * .45).toFixed(2)}s`;
          return (
            <g key={c.iso} data-route={c.iso}>
              <path className="route" d={path} />
              <circle className="ping" cx={(out ? c : home).at[0]} cy={(out ? c : home).at[1]} r="6" style={{transformOrigin: `${(out ? c : home).at[0]}px ${(out ? c : home).at[1]}px`, animationDelay: `${(i * .45 + 2).toFixed(2)}s`}} />
              <circle className="place" cx={c.at[0]} cy={c.at[1]} r="2.6" />
              <g className={"money" + (out ? "" : " back")} opacity="0"><circle r="6.5" /><text y="2.8">$</text>
                <animateMotion dur="3.6s" begin={begin} repeatCount="indefinite" path={path} />
                <animate attributeName="opacity" dur="3.6s" begin={begin} repeatCount="indefinite" values="0;1;1;0" keyTimes="0;.1;.88;1" />
              </g>
              <text className="code" x={c.at[0]} y={c.at[1] + 11}>{c.iso}</text>
            </g>
          );
        })}
        <circle className="hub" cx={home.at[0]} cy={home.at[1]} r="6" /><text className="code big" x={home.at[0]} y={home.at[1] + 19}>{t("DR Congo")}</text>
      </svg>
      <b>LIPAPay</b><small>{t("Your money. Your control.")}</small>
      <small className="soon">{t("Payments between countries are coming soon.")}</small>
    </div>
  );
}
