// Sound and vibration for payment results. The choice is kept on this device.
const DEFAULTS = {mute: false, sound: true, volume: 70, vibrate: true};
let prefs = DEFAULTS, audio;
try { prefs = {...DEFAULTS, ...JSON.parse(localStorage.getItem("lipa-notify"))} } catch {}

export const notifyPrefs = () => prefs;
export const setNotifyPrefs = change => { prefs = {...prefs, ...change}; try { localStorage.setItem("lipa-notify", JSON.stringify(prefs)) } catch {} return prefs };
export const canVibrate = () => Boolean(navigator.vibrate);

// browsers only allow sound after a tap, so get the audio ready on the first one
function context() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return null;
  audio = audio || new Audio();
  if (audio.state === "suspended") audio.resume();
  return audio;
}
document.addEventListener("pointerdown", context, {once: true});

export function notify() {
  if (prefs.mute) return;
  try { if (prefs.vibrate && canVibrate()) navigator.vibrate([120, 60, 120]) } catch {}
  if (!prefs.sound || !prefs.volume) return;
  try {
    const ctx = context(), now = ctx.currentTime;
    [880, 1320].forEach((pitch, i) => {
      const tone = ctx.createOscillator(), gain = ctx.createGain(), at = now + i * 0.14;
      tone.frequency.value = pitch;
      gain.gain.setValueAtTime(0.5 * prefs.volume / 100, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.22);
      tone.connect(gain); gain.connect(ctx.destination);
      tone.start(at); tone.stop(at + 0.24);
    });
  } catch {}
}
