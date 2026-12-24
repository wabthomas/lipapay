import {ArrowRight} from "lucide-react";
import {isOff, startPayment} from "./wallet.jsx";
import {t} from "./i18n.js";
import {Title} from "./ui.jsx";
import "./offers.css";

// Line drawings that explain each offer. Every stroke draws itself (pathLength=1), then the moving part loops.
const Art = ({children, label}) => <svg className="offart" viewBox="0 0 96 80" role="img" aria-label={label}>{children}</svg>;
const L = props => <path pathLength="1" className="draw" {...props} />;

const Basket = () => <Art label={t("Coins dropping into a shopping basket")}>
  <L d="M18 38h60l-7 30a5 5 0 0 1-5 4H30a5 5 0 0 1-5-4z" /><L d="M32 38l10-18M64 38l-10-18" /><L d="M38 48v14M48 48v14M58 48v14" />
  <g className="drop"><circle cx="48" cy="14" r="8" /><path d="M48 10v8M45 14h6" /></g>
  <g className="drop late"><circle cx="66" cy="20" r="5" /></g>
</Art>;

const Cup = () => <Art label={t("A cup of coffee with a ten percent tag")}>
  <L d="M20 34h42v22a16 16 0 0 1-16 16H36a16 16 0 0 1-16-16z" /><L d="M62 40h6a9 9 0 0 1 0 18h-7" /><L d="M14 76h56" />
  <path className="steam" d="M31 27c-5-6 5-9 0-16" /><path className="steam s2" d="M42 27c-5-6 5-9 0-16" /><path className="steam s3" d="M53 27c-5-6 5-9 0-16" />
  <g className="beat"><circle cx="78" cy="22" r="15" /><text x="78" y="26">-10%</text></g>
</Art>;

const Laptop = () => <Art label={t("A laptop with a five dollar saving tag")}>
  <L d="M22 24h46a3 3 0 0 1 3 3v31H19V27a3 3 0 0 1 3-3z" /><L d="M10 64h70a6 6 0 0 1-6 7H16a6 6 0 0 1-6-7z" /><L d="M30 36h18M30 45h28" />
  <g className="swing"><path d="M70 4v10" /><path d="M60 14h20l6 12-16 16-16-16z" /><text x="70" y="30">-$5</text></g>
</Art>;

const STEPS = [
  ["Choose an offer", <><L d="M8 14h15l17 17-13 13L10 27z" /><circle cx="17" cy="23" r="3" /></>],
  ["Pay with LIPAPay", <><L d="M14 5h20a3 3 0 0 1 3 3v32a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z" /><L d="M17 24l5 5 10-11" /><path d="M20 37h8" /></>],
  ["Enjoy the reward", <><L d="M9 20h30v22H9zM6 13h36v7H6zM24 13v29" /><L d="M24 13c-12 0-12-11-4-9 3 1 4 6 4 9 0-3 1-8 4-9 8-2 8 9-4 9" /></>],
];

const OFFERS = [
  ["CITY01", "City Market", "Rewards on eligible purchases", "Shop, pay at the counter and collect rewards.", Basket, "green"],
  ["COFFEE", "Coffee House", "10% off your next order", "Pay once, get 10% off the order after.", Cup, "brown"],
  ["TECHZN", "TechZone", "Save $5 on accessories", "Buy an accessory and save five dollars.", Laptop, "blue"],
];

const NAMES = {CITY01: "City Market", COFFEE: "Coffee House", TECHZN: "TechZone"};

export default function Offers({me, flow}) {
  const off = isOff(me, "merchant");
  // the offers the administrator has published; the drawing belongs to the merchant
  const shown = (me.offers || []).map(o => { const [code, , , , Drawing, tone] = OFFERS.find(x => x[0] === o.merchant) || OFFERS[0]; return [o.id, o.merchant, NAMES[o.merchant], o.title, o.detail, Drawing, tone] });
  return (
    <>
      <Title sub={t("Discover offers from participating local businesses.")}>{t("Offers for you")}</Title>
      <ol className="offsteps" aria-label={t("How offers work")}>
        {STEPS.map(([name, art], i) => <li key={name} style={{"--i": i}}><svg viewBox="0 0 48 48" aria-hidden="true">{art}</svg><span>{t(name)}</span></li>)}
      </ol>
      {!shown.length && <p className="sub center">{t("No offers right now.")}</p>}
      {shown.map(([id, code, name, offer, how, Drawing, tone], i) =>
        <button type="button" key={id} className={"offcard " + tone} style={{"--i": i}} data-merchant={code} disabled={off} onClick={() => startPayment(flow, "merchant", "lipa", code)}>
          <Drawing />
          <span><small>{name}</small><b>{t(offer)}</b><em>{t(how)}</em>
            <strong>{off ? t("Unavailable") : <>{t("Pay now")}<ArrowRight size={14} /></>}</strong></span>
        </button>)}
      <p className="hint">{t("Sample offers. Discounts are not applied to demo payments.")}</p>
    </>
  );
}
