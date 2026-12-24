import {RatingArt} from "./PageArt.jsx";
import AboutArt from "./AboutArt.jsx";
import {useState} from "react";
import {ArrowLeftRight, Globe, ShieldCheck, Star} from "lucide-react";
import {api} from "./lib.js";
import {t} from "./i18n.js";
import {Form, Title} from "./ui.jsx";


const VALUES = [[ArrowLeftRight, "Send and receive", "Money between LIPAPay wallets and to mobile money, in US dollars or Congolese francs."],
  [ShieldCheck, "Your control", "A PIN on every payment, fees shown before you confirm, and a block button for wrong transfers."],
  [Globe, "Made for the DRC", "Works with M-Pesa, Airtel Money, Orange Money and Afrimoney numbers, in English and French."]];

export function AboutPage() {
  return (
    <>
      <Title>{t("About us")}</Title>
      <AboutArt />
      <p>{t("LIPAPay is a digital wallet that aims to make moving money in the Democratic Republic of the Congo simpler and safer.")}</p>
      {VALUES.map(([Icon, head, text]) => <div className="card aboutrow" key={head}><i><Icon size={22} /></i><div><b>{t(head)}</b><p className="sub">{t(text)}</p></div></div>)}
      <p className="hint">{t("This is a demonstration version: money, providers and SMS are simulated.")}</p>
    </>
  );
}

const WORDS = ["", "Very poor", "Poor", "Okay", "Good", "Excellent"];

export function RatingPage({me}) {
  const [data, setData] = useState(me.ratings), [stars, setStars] = useState(me.ratings.mine?.stars || 0), [done, setDone] = useState(false);
  return (
    <>
      <Title>{t("Ratings")}</Title>
      <RatingArt />
      <div className="card center ratesum" key={data.average}>{data.count ? <><b>{data.average}</b><span aria-hidden="true">{"★".repeat(Math.round(data.average))}{"☆".repeat(5 - Math.round(data.average))}</span><small>{data.count} {t(data.count === 1 ? "rating" : "ratings")}</small></> : <small>{t("No ratings yet. Be the first.")}</small>}</div>
      <div className="stars" role="radiogroup" aria-label={t("Your rating")}>{[1, 2, 3, 4, 5].map(n =>
        <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} / 5`} data-star={n} className={n <= stars ? "on" : ""} onClick={() => { setStars(n); setDone(false) }}><Star size={36} /></button>)}</div>
      <p className="center sub">{t(WORDS[stars] || "Tap a star")}</p>
      <Form label={t(data.mine ? "Update my rating" : "Send my rating")} onSubmit={async f => { setData(await api("rating", {stars, comment: f.comment})); setDone(true) }}>
        <label htmlFor="comment">{t("Comment (optional)")}</label><textarea id="comment" name="comment" rows={3} maxLength={300} defaultValue={data.mine?.comment || ""} />
      </Form>
      {done && <div className="note" role="status">{t("Thank you for your rating.")}</div>}
    </>
  );
}
