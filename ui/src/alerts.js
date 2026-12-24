// What an administrator has to hear about, and how: on screen, sound, vibration and system notification.
import {usd} from "./lib.js";

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch {} };
let prefs = {sound: true, vibrate: true, push: true, ...read("lipa-admin-alerts", {})};
export const alertPrefs = () => prefs;
export const setAlertPref = (key, value) => { prefs = {...prefs, [key]: value}; write("lipa-admin-alerts", prefs) };

let seen = new Set(read("lipa-admin-seen", []));
export const acknowledged = key => seen.has(key);
export const acknowledge = keys => { keys.forEach(k => seen.add(k)); seen = new Set([...seen].slice(-300)); write("lipa-admin-seen", [...seen]) };

/** Everything waiting for the administrator, the most urgent first. */
export function adminAlerts(data, pages) {
  const items = type => Object.values(pages).flat().find(b => b.type === type)?.items || [];
  const list = [];
  for (const c of items("disputes").filter(c => c.status === "open"))
    list.push({key: `blocked:${c.id}:${c.ref}`, caseId: c.id, urgent: true, title: "Blocked transaction", page: "Fraud & disputes",
      text: `${c.sender} blocked ${c.amount} sent to ${c.recipient} (${c.ref})`});
  for (const c of items("kyc").filter(c => c.status === "pending"))
    list.push({key: `kyc:${c.id}:${c.date}`, title: "Identity check waiting", page: "KYC verification", text: `${c.name} · ${c.doc}`});
  for (const r of data.pin_requests || [])
    list.push({key: `pin:${r.id}`, title: "PIN help request", page: "Customers", text: `${r.name} · ${r.phone}`});
  for (const a of data.asks || [])
    list.push({key: `ask:${a.id}`, title: a.kind === "float" ? "Float request" : "Payout request", page: a.kind === "float" ? "Agents" : "Settlements",
      text: a.kind === "float" ? `${a.name} asks for ${usd(a.amount)}` : `${a.name} asks to be paid out`});
  for (const s of (data.support || []).filter(s => s.status === "open"))
    list.push({key: `support:${s.id}`, title: "Support message", page: "Support messages", text: `${s.name}: ${s.message.slice(0, 80)}`});
  return list;
}

export const pushState = () => typeof Notification === "undefined" ? "unsupported" : Notification.permission;
export async function askPush() {
  if (pushState() === "unsupported") return "unsupported";
  try { return await Notification.requestPermission() } catch { return pushState() }
}
export async function push(title, body, tag) {
  if (!prefs.push || pushState() !== "granted") return;
  const options = {body, tag};
  try {
    if (location.protocol.startsWith("http") && navigator.serviceWorker) {
      await navigator.serviceWorker.register("./sw.js");
      return (await navigator.serviceWorker.ready).showNotification(title, options);
    }
  } catch {}
  try { new Notification(title, options) } catch {}
}

// browsers only allow sound after the person has touched the page once
let audio;
const unlock = () => { try { audio = audio || new AudioContext(); audio.resume() } catch {} };
if (typeof window !== "undefined") addEventListener("pointerdown", unlock);
export function siren() {
  if (prefs.vibrate) try { navigator.vibrate?.([250, 120, 250]) } catch {}
  if (!prefs.sound || !audio || audio.state !== "running") return;
  [880, 660, 880].forEach((pitch, i) => {
    const tone = audio.createOscillator(), volume = audio.createGain(), at = audio.currentTime + i * 0.22;
    tone.type = "square"; tone.frequency.value = pitch; volume.gain.value = 0.08;
    tone.connect(volume).connect(audio.destination); tone.start(at); tone.stop(at + 0.18);
  });
}
