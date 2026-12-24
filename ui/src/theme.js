// Light, dark or the phone's own setting, remembered on this device. The attribute on <html> switches the colours in app.css.
const system = matchMedia("(prefers-color-scheme: dark)");
let mode = "light";
try { mode = localStorage.getItem("lipa-theme") || (localStorage.getItem("lipa-night") === "1" ? "dark" : "light") } catch {}
const apply = () => { document.documentElement.dataset.theme = mode === "dark" || (mode === "system" && system.matches) ? "dark" : "light" };
apply();
system.addEventListener?.("change", apply);

export const themeMode = () => mode;
export const setTheme = m => { mode = m; try { localStorage.setItem("lipa-theme", m) } catch {} apply() };
