import {Hero, L} from "./Hero.jsx";

// A headset between a question and its answer.
export const HelpArt = () => (
  <Hero kind="help" head="We are here to help" sub="Read an answer or send us a message." label="A support headset with a question and an answer">
    <L d="M128 72V60a32 32 0 0 1 64 0v12" /><L className="draw red" d="M120 66h14v30h-14a6 6 0 0 1-6-6V72a6 6 0 0 1 6-6zM200 66h-14v30h14a6 6 0 0 0 6-6V72a6 6 0 0 0-6-6z" />
    <L d="M193 96c0 14-12 18-26 18" /><circle className="mic" cx="161" cy="114" r="6" />
    <path className="wave" d="M104 70a20 20 0 0 0 0 22M216 70a20 20 0 0 1 0 22" /><path className="wave late" d="M94 62a34 34 0 0 0 0 38M226 62a34 34 0 0 1 0 38" />
    <g className="bubble ask"><path d="M22 18h56a10 10 0 0 1 10 10v18a10 10 0 0 1-10 10H52l-14 12V56H22a10 10 0 0 1-10-10V28a10 10 0 0 1 10-10z" /><text x="50" y="45">?</text></g>
    <g className="bubble answer"><path d="M242 14h56a10 10 0 0 1 10 10v18a10 10 0 0 1-10 10h-16v12l-14-12h-26a10 10 0 0 1-10-10V24a10 10 0 0 1 10-10z" />
      {[252, 270, 288].map((x, i) => <circle key={x} className="dot" style={{"--i": i}} cx={x} cy="33" r="4" />)}</g>
  </Hero>
);

// A document being written, then approved with a shield.
export const TermsArt = () => (
  <Hero kind="terms" head="Clear rules" sub="Your rights and duties, in plain words." label="A document being written and approved">
    <L d="M112 10h66l24 24v86h-90z" /><L d="M178 10v24h24" />
    {[[50, 58], [66, 70], [82, 62], [98, 40]].map(([y, w], i) => <path key={y} pathLength="1" className="write" style={{"--i": i}} d={`M126 ${y}h${w}`} />)}
    <g className="seal"><path d="M208 66l26 9v18c0 17-12 27-26 33-14-6-26-16-26-33V75z" /><path pathLength="1" className="tick" d="M196 94l9 9 16-18" /></g>
    <g className="side s1"><circle cx="62" cy="48" r="18" /><path d="M55 45v-5a7 7 0 0 1 14 0v5M53 45h18v13H53z" /></g>
    <g className="side s2"><circle cx="268" cy="36" r="18" /><text x="268" y="44">$</text></g>
  </Hero>
);
