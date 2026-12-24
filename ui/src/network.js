// DRC mobile network from the number's first two digits. Numbers can be moved between networks,
// so this is a strong hint rather than proof. Ids match the mobile money providers.
const PREFIXES = {mpesa: ["81", "82", "83", "86"], airtel: ["96", "97", "98", "99"], orange: ["80", "84", "85", "89"], afrimoney: ["90", "91"]};
export const NETWORKS = {mpesa: "Vodacom", airtel: "Airtel", orange: "Orange", afrimoney: "Africell"};

export function detectNetwork(text) {
  const digits = String(text || "").replace(/\D/g, "").replace(/^(00243|243|0)/, "");
  const start = digits.slice(0, 2);
  return Object.keys(PREFIXES).find(id => PREFIXES[id].includes(start)) || null;
}
