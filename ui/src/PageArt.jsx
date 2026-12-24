import {Hero, L} from "./Hero.jsx";
import "./pageart.css";

const STAR = "M0-17l5 11 12 1.500-9 8 2.5 12L0 9l-10.500 6.500 2.500-12-9-8 12-1.500z";

// Five stars light up one after another above a smiling face.
export const RatingArt = () => (
  <Hero kind="rating" head="Your opinion counts" sub="Stars and comments help us improve." label="Five stars lighting up above a smiling face">
    {[0, 1, 2, 3, 4].map(i => <g key={i} transform={`translate(${64 + i * 48} ${i === 2 ? 30 : i % 2 ? 36 : 48})`}><path className="pstar" style={{"--i": i}} d={STAR} /></g>)}
    <circle pathLength="1" className="draw" cx="160" cy="92" r="30" /><path className="eyes" d="M149 84v4M171 84v4" /><L className="draw red" d="M146 99q14 14 28 0" />
  </Hero>
);

// A clock turning back, with money arriving and leaving.
export const HistoryArt = () => (
  <Hero kind="history" head="Every payment, in order" sub="Tap a line to see its receipt." label="A clock between money coming in and going out">
    <L d="M115 65a45 45 0 1 0 13-32" /><L d="M126 14v21h21" />
    <g className="hand"><path d="M160 65V38" /></g><g className="hand slow"><path d="M160 65h17" /></g><circle className="pin" cx="160" cy="65" r="4" />
    <g className="flow in"><circle cx="46" cy="65" r="22" /><path d="M46 54v22M38 68l8 8 8-8" /></g>
    <g className="flow out"><circle cx="274" cy="65" r="22" /><path d="M274 76V54M266 62l8-8 8 8" /></g>
  </Hero>
);
