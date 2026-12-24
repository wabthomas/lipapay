import {useEffect, useState} from "react";
import {ShieldAlert} from "lucide-react";
import {acknowledge, acknowledged, push, siren} from "./alerts.js";

const TEST = {key: "test", caseId: "test", title: "Blocked transaction", text: "Practice alarm: a sender blocked $20.00. Tap Review now to practise solving it."};
const pushed = new Set();

/** A flashing warning over every admin screen while a blocked transaction has not been looked at. */
export default function Alarm({alerts, onReview}) {
  const [test, setTest] = useState(false), [, redraw] = useState(0);
  const urgent = alerts.filter(a => a.urgent && !acknowledged(a.key));
  if (test) urgent.unshift(TEST);
  const keys = urgent.map(a => a.key).join();

  useEffect(() => {
    const start = () => { pushed.delete("test"); setTest(true) };
    addEventListener("lipa-test-alarm", start);
    return () => removeEventListener("lipa-test-alarm", start);
  }, []);
  // system notifications: once for each new item, blocked transactions and ordinary requests alike
  useEffect(() => {
    for (const a of [...urgent.filter(a => a !== TEST), ...alerts.filter(a => !a.urgent && !acknowledged(a.key))]) if (!pushed.has(a.key)) {
      pushed.add(a.key);
      push(a.urgent ? "⚠ " + a.title : a.title, a.text, a.key);
    }
  }, [keys, alerts.length]);
  useEffect(() => {
    if (!keys) return;
    const title = document.title;
    let on = false;
    siren();
    const flash = setInterval(() => { on = !on; document.title = on ? "⚠ BLOCKED TRANSACTION" : title }, 1000);
    const sound = setInterval(siren, 3000);
    return () => { clearInterval(flash); clearInterval(sound); document.title = title };
  }, [keys]);

  if (!urgent.length) return null;
  const close = () => { acknowledge(urgent.filter(a => a !== TEST).map(a => a.key)); setTest(false); redraw(n => n + 1) };
  return (
    <div className="alarm" role="alertdialog" aria-live="assertive" aria-labelledby="alarmtitle">
      <ShieldAlert size={30} />
      <div><b id="alarmtitle">{urgent.length > 1 ? `${urgent.length} blocked transactions` : urgent[0].title}</b>
        {urgent.slice(0, 3).map(a => <p key={a.key}>{a.text}</p>)}</div>
      <div className="alarmbtns">
        <button type="button" data-alarm="review" onClick={() => { const first = urgent[0]; close(); onReview(first.caseId) }}>Review now</button>
        <button type="button" className="quiet" data-alarm="silence" onClick={close}>Silence</button>
      </div>
    </div>
  );
}
