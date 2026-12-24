// Which timezone dates and times are shown in. Empty means the device's own.
export const ZONES = [["", "Device time"], ["Africa/Kinshasa", "Kinshasa (UTC+1)"], ["Africa/Lubumbashi", "Lubumbashi (UTC+2)"], ["UTC", "UTC (UTC+0)"]];
let chosen = "";
try { chosen = localStorage.getItem("lipa-zone") || "" } catch {}
export const zoneName = () => chosen;
export const zone = () => chosen || undefined;
export const setZone = z => { chosen = z; try { localStorage.setItem("lipa-zone", z) } catch {} };
