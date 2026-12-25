import {useEffect, useRef, useState} from "react";

export const offline = () => Boolean(window.__OFFLINE__);
export const skipSignIn = () => !window.__LOCKED__ && !new URLSearchParams(location.search).has("signin");
export const usd = c => "$" + (c / 100).toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2});
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
export const go = page => { location.hash = page };

export function cents(text) {
  const m = String(text).trim().replace(",", ".").match(/^(\d{1,7})(?:\.(\d{1,2}))?$/);
  if (!m) throw new Error("Enter an amount such as 25 or 25.50.");
  return +m[1] * 100 + +(m[2] || "").padEnd(2, "0");
}

// sessionStorage is unavailable in some sandboxed viewers, so keep a memory copy.
function tokenStore(name) {
  let memory = null;
  return {
    get() { try { return sessionStorage.getItem(name) } catch { return memory } },
    set(v) { memory = v; try { v ? sessionStorage.setItem(name, v) : sessionStorage.removeItem(name) } catch {} }
  };
}
export const customerToken = tokenStore("lipa");
// after "Disconnect", the demo must not sign the customer back in by itself
export const signedOut = () => { try { return Boolean(localStorage.getItem("lipa-out")) } catch { return false } };
export const setSignedOut = out => { try { out ? localStorage.setItem("lipa-out", "1") : localStorage.removeItem("lipa-out") } catch {} };
export const portalKind = () => window.__PORTAL__ || "";
export const portalToken = tokenStore(window.__PORTAL__ ? "lipa-portal-" + window.__PORTAL__ : "lipa-portal");

export async function api(path, body, store = customerToken) {
  const headers = {"Content-Type": "application/json"};
  if (store.get()) headers.Authorization = "Bearer " + store.get();
  let res, data;
  try {
    res = await fetch("api/" + path, {method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body)});
    data = await res.json();
  } catch {
    throw Object.assign(new Error("Connection problem. Check your network and try again."), {network: true});
  }
  if (res.status === 401) store.set(null);
  if (!res.ok) throw Object.assign(new Error(data.error), {status: res.status});
  return data;
}

export function useHash() {
  const read = () => decodeURIComponent(location.hash.slice(1));
  const [hash, setHash] = useState(read);
  useEffect(() => {
    const on = () => setHash(read());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return hash;
}

let shown = 0;
export function useCountUp(to) {
  const [value, setValue] = useState(shown);
  const frame = useRef();
  useEffect(() => {
    const from = shown, start = performance.now();
    shown = to;
    if (from === to || matchMedia("(prefers-reduced-motion: reduce)").matches) return setValue(to);
    const step = now => {
      const p = Math.min(1, (now - start) / 900);
      setValue(Math.round(from + (to - from) * (1 - (1 - p) ** 3)));
      if (p < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [to]);
  return value;
}

// Each customer has a USD account (amounts in cents) and a separate CDF account (whole francs).
let chosenCurrency = "USD", rate = 2500;
try { chosenCurrency = localStorage.getItem("lipa-currency") || "USD" } catch {}
export const currency = () => chosenCurrency;          // the account in use
export const setCurrency = c => { chosenCurrency = c; try { localStorage.setItem("lipa-currency", c) } catch {} };
export const setRate = r => { rate = r };
export const cdf = francs => Math.round(francs).toLocaleString("en-US") + " CDF";
export const money = (value, c = chosenCurrency) => c === "CDF" ? cdf(value) : usd(value);
/* A US-dollar limit or fixed fee, in the units of the account in use (matches the server). */
export const inAccount = usdCents => chosenCurrency === "CDF" ? Math.floor(usdCents * rate / 100) : usdCents;
export const inputValue = value => chosenCurrency === "CDF" ? String(value) : (value / 100).toFixed(2);
/* What the user typed, in the units of the account in use. */
export function toUnits(text) {
  if (chosenCurrency !== "CDF") return cents(text);
  const digits = String(text).replace(/[\s,.\u00a0\u202f]/g, "");
  if (!/^\d{1,9}$/.test(digits)) throw new Error("Enter a whole amount in CDF, such as 25000.");
  const value = +digits;
  if (value < inAccount(100) || value > inAccount(100000)) throw new Error(`Enter an amount from ${cdf(inAccount(100))} to ${cdf(inAccount(100000))}.`);
  return value;
}
