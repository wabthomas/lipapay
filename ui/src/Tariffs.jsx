import {useEffect, useRef, useState} from "react";
import {currency, inAccount, money, setCurrency} from "./lib.js";
import {t} from "./i18n.js";
import {Title} from "./ui.jsx";
import "./tariffs.css";

// The same sums as fee_for() in server.py, so what is shown here is what gets charged.
const feesOf = f => [
  ["lipa", "LIPA transfer", "Wallet to wallet", () => 0, () => "Free", "green"],
  ["mobile", "Mobile money payout", "To M-Pesa, Airtel or Orange", a => Math.max(inAccount(f.mobile_min), Math.floor((a * f.mobile_bp + 5000) / 10000)), () => `${f.mobile_bp / 100}%`, "red"],
  ["bill", "Bill payment", "Electricity, water, TV, school", () => inAccount(f.bill_flat), () => money(inAccount(f.bill_flat)), "brown"],
  ["airtime", "Airtime & data", "Where supported", a => Math.floor((a * f.airtime_bp + 5000) / 10000), () => `${f.airtime_bp / 100}%`, "blue"],
  ["shop", "Merchant payment", "Customer fee", () => 0, () => "Free", "green"],
];

const L = props => <path pathLength="1" className="draw" {...props} />;
const ART = {
  lipa: <><L d="M4 18h18v22H4zM42 18h18v22H42z" /><L d="M22 29h20" strokeDasharray="3 4" className="" /><circle className="travel" cx="23" cy="29" r="4" /><path d="M9 25h8M47 25h8" /></>,
  mobile: <><L d="M8 14h20v36H8z" /><L d="M14 45h8" /><L d="M36 32h22M50 24l8 8-8 8" /><circle className="travel short" cx="30" cy="20" r="4" /></>,
  bill: <><L d="M14 8h30v48l-5-4-5 4-5-4-5 4-5-4-5 4z" /><L d="M21 20h16M21 29h16M21 38h9" /><g className="beat"><circle cx="47" cy="44" r="11" /><path d="M42 44l4 4 7-8" /></g></>,
  airtime: <><path className="wave w1" d="M12 54v-8" /><path className="wave w2" d="M23 54V37" /><path className="wave w3" d="M34 54V27" /><path className="wave w4" d="M45 54V16" /><L d="M6 58h50" /></>,
  shop: <><L d="M10 28v28h44V28M6 28l7-18h38l7 18z" /><L d="M25 56V40h14v16" /><path className="awning" d="M19 28v5M32 28v5M45 28v5" /></>,
};

// Numbers glide to their new value instead of jumping.
function Count({value, show}) {
  const [now, setNow] = useState(0), from = useRef(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { from.current = value; return setNow(value) }
    const start = performance.now(), a = from.current;
    let frame = requestAnimationFrame(function step(time) {
      const p = Math.min(1, Math.max(0, (time - start) / 450));
      from.current = Math.round(a + (value - a) * (1 - (1 - p) ** 3));
      setNow(from.current);
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return show(now);
}

const AMOUNTS = [5, 20, 100, 500];   // in US dollars; converted when the CDF account is in use

export default function Tariffs({me}) {
  const [dollars, setDollars] = useState(20), [, redraw] = useState(0);
  const amount = inAccount(dollars * 100);
  const FEES = feesOf(me.fees || {mobile_bp: 150, mobile_min: 50, bill_flat: 25, airtime_bp: 100});
  return (
    <>
      <Title sub={t("Transparent costs before every transaction.")}>{t("Fees & tariffs")}</Title>
      <div className="dark fxcard"><small>{t("REFERENCE EXCHANGE RATE")}</small>
        <div className="rate">1 USD = <Count value={me.cdf_rate} show={v => v.toLocaleString("en-US")} /> CDF</div>
        <small>{me.rate_mode === "manual" ? t("Set by LIPAPay") : me.rate_updated ? `${t("Updated automatically")} · ${new Date(me.rate_updated * 1000).toLocaleString("en-GB", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"})}` : t("Default rate")}</small>
        {me.rate_mode === "auto" && me.rate_updated && <a className="credit" href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">Rates By Exchange Rate API</a>}
        <svg className="fxart" viewBox="0 0 64 64" aria-hidden="true"><g><path d="M14 26a19 19 0 0 1 34-6M48 10v11H37" /><path d="M50 38a19 19 0 0 1-34 6M16 54V43h11" /></g><text x="32" y="38">$</text></svg>
      </div>

      <div className="calc">
        <div className="calchead"><span>{t("If you send")}</span>
          <div className="curr">{["USD", "CDF"].map(c => <button key={c} type="button" data-currency={c} aria-pressed={currency() === c} onClick={() => { setCurrency(c); redraw(n => n + 1) }}>{c}</button>)}</div></div>
        <output><Count value={amount} show={money} /></output>
        <input type="range" min="1" max="1000" value={dollars} aria-label={t("Amount")} style={{"--f": `${(dollars - 1) / 9.99}%`}} onChange={e => setDollars(Number(e.target.value))} />
        <div className="quickamt">{AMOUNTS.map(n => <button key={n} type="button" data-amount={n} aria-pressed={dollars === n} onClick={() => setDollars(n)}>{money(inAccount(n * 100))}</button>)}</div>
      </div>

      <h3>{t("Service fees")}</h3>
      {FEES.map(([k, name, note, fee, rule, tone], i) => {
        const cost = fee(amount);
        return (
          <div className={"feecard t-" + tone} key={k} data-fee={k} style={{"--i": i}}>
            <svg className="feeart" viewBox="0 0 64 64" aria-hidden="true">{ART[k]}</svg>
            <div className="feetext"><b>{t(name)}</b><small>{t(note)}</small><span className="feepill">{t(rule())}</span></div>
            <div className="feecost"><small>{t("Fee")}</small><b>{cost ? <Count value={cost} show={money} /> : t("Free")}</b><small>{t("Total")} <Count value={amount + cost} show={money} /></small></div>
          </div>
        );
      })}
    </>
  );
}
