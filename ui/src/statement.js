// Transaction transcripts: a small text PDF made in the browser (no library), and ready-made email drafts.
const clean = s => String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[\u00a0\u202f]/g, " ")
  .replace(/[·–—]/g, "-").replace(/[^\x20-\x7e]/g, "?").replace(/([\\()])/g, "\\$1");
const date = s => new Date(s * 1000).toLocaleString("en-GB", {day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"});
const amount = (v, c) => c === "CDF" ? `${v.toLocaleString("en-US")} CDF` : `$${(v / 100).toFixed(2)}`;
export const line = t => `${date(t.created)}  ${t.ref}  ${String(t.kind).replace(/_/g, " ")}  ${t.party ?? t.party_name}  ${amount(t.amount, t.currency)}${t.fee ? ` + fee ${amount(t.fee, t.currency)}` : ""}  ${t.status}`;

export function transcript(who, rows) {
  const single = rows.length === 1;
  const head = [single ? "LIPAPay transaction transcript" : "LIPAPay account statement", `Customer: ${who.name}   ${who.phone}${who.client_id ? "   " + who.client_id : ""}`,
    `Printed: ${date(Date.now() / 1000)}`, "Demo record: no real money was moved.", ""];
  const body = single ? (([t]) => [`Reference: ${t.ref}`, `Date: ${date(t.created)}`, `Type: ${String(t.kind).replace(/_/g, " ")}`, `Other party: ${t.party ?? t.party_name}`,
    `Amount: ${amount(t.amount, t.currency)}`, `Fee: ${amount(t.fee || 0, t.currency)}`, `Status: ${t.status}`])(rows)
    : rows.flatMap(t => [`${date(t.created)}   ${t.ref}   ${t.status}`, `    ${String(t.kind).replace(/_/g, " ")} - ${t.party ?? t.party_name}   ${amount(t.amount, t.currency)}${t.fee ? ` (fee ${amount(t.fee, t.currency)})` : ""}`]);
  return [...head, ...body];
}

const KIND = t => String(t.kind).replace(/_/g, " ");
export const totals = rows => ["USD", "CDF"].map(c => { const ok = rows.filter(t => t.currency === c && t.status === "succeeded");
  return {c, count: ok.length, volume: ok.reduce((s, t) => s + t.amount, 0), fees: ok.reduce((s, t) => s + (t.fee || 0), 0)} }).filter(x => x.count);
const EM = {" ": .278, ".": .278, ",": .278, "-": .333, "$": .556, C: .722, D: .722, F: .611};
const width = (s, size) => [...s].reduce((n, ch) => n + (EM[ch] ?? .556), 0) * size;
const put = (x, y, s, size = 9, bold = false, color = "0.13 0.13 0.15") => `BT /F${bold ? 2 : 1} ${size} Tf ${color} rg ${x} ${y} Td (${clean(s)}) Tj ET`;
const right = (x, y, s, size, bold, color) => put((x - width(s, size)).toFixed(1), y, s, size, bold, color);
const box = (x, y, w, h, color) => `${color} rg ${x} ${y} ${w} ${h} re f`;
const GREY = "0.45 0.45 0.5", RED = "0.84 0.1 0.13", WHITE = "1 1 1";

export function pdf(who, rows, period = "All transactions") {
  const single = rows.length === 1, pages = [];
  for (let i = 0; i < rows.length || !i; i += 26) pages.push(rows.slice(i, i + 26));
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"];
  pages.forEach((page, i) => {
    const d = [box(0, 762, 595, 80, RED), put(40, 800, "LIPAPay", 22, true, WHITE), put(40, 782, single ? "Transaction transcript" : "Account statement", 11, false, WHITE),
      right(555, 800, `Page ${i + 1} of ${pages.length}`, 9, false, WHITE), right(555, 782, date(Date.now() / 1000), 9, false, WHITE)];
    let y = 736;
    if (!i) {
      d.push(put(40, y, who.name, 13, true), put(40, y - 15, [who.phone, who.client_id].filter(Boolean).join("   "), 9, false, GREY), put(40, y - 28, who.email || "", 9, false, GREY),
        right(555, y, period, 10, true), right(555, y - 15, `${rows.length} transaction${rows.length === 1 ? "" : "s"}`, 9, false, GREY));
      y -= 52;
      for (const x of totals(rows)) { d.push(box(40, y - 8, 515, 24, "0.97 0.95 0.95"), put(50, y, `${x.c}: ${x.count} successful`, 9, true), put(230, y, `Volume ${amount(x.volume, x.c)}`, 9), right(545, y, `Fees ${amount(x.fees, x.c)}`, 9)); y -= 28 }
      y -= 6;
    }
    d.push(box(40, y - 6, 515, 20, "0.13 0.13 0.15"), put(48, y, "Date", 8, true, WHITE), put(160, y, "Reference", 8, true, WHITE), put(262, y, "Details", 8, true, WHITE),
      right(476, y, "Amount", 8, true, WHITE), put(490, y, "Status", 8, true, WHITE));
    y -= 22;
    page.forEach((t, n) => {
      if (n % 2) d.push(box(40, y - 10, 515, 22, "0.965 0.965 0.975"));
      d.push(put(48, y, date(t.created), 8), put(160, y, t.ref, 8), put(262, y + 4, KIND(t), 8, true), put(262, y - 6, String(t.party ?? t.party_name ?? "").slice(0, 32), 7, false, GREY),
        right(476, y + 4, amount(t.amount, t.currency), 8, true), t.fee ? right(476, y - 6, `fee ${amount(t.fee, t.currency)}`, 7, false, GREY) : "",
        put(490, y, t.status, 8, false, t.status === "succeeded" ? "0.08 0.5 0.25" : RED));
      y -= 22;
    });
    d.push(put(40, 40, "Demo record: no real money was moved. LIPAPay support can confirm any reference on this document.", 8, false, GREY));
    const text = d.join("\n");
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`, `<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
  });
  let out = "%PDF-1.4\n";
  const offsets = objects.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([out], {type: "application/pdf"});
}

const nameOf = rows => `lipapay-${rows.length === 1 ? rows[0].ref : "statement"}.pdf`;
const native = () => window.Capacitor?.isNativePlatform?.();
/** Saves the PDF. Inside the phone apps the web view cannot save files, so the phone's share menu takes it. */
export async function download(who, rows, period) {
  const blob = pdf(who, rows, period), name = nameOf(rows);
  if (native()) {
    const data = btoa(await blob.text());
    const {uri} = await window.Capacitor.nativePromise("Filesystem", "writeFile", {path: name, data, directory: "CACHE"});
    return window.Capacitor.nativePromise("Share", "share", {files: [uri]});
  }
  const url = URL.createObjectURL(blob), a = Object.assign(document.createElement("a"), {href: url, download: name});
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** The phone's share sheet with the PDF attached, where the browser has one. */
export const canShare = () => Boolean(navigator.canShare?.({files: [new File(["x"], "x.pdf", {type: "application/pdf"})]}));
export async function share(who, rows, period) {
  const file = new File([pdf(who, rows, period)], nameOf(rows), {type: "application/pdf"});
  try { await navigator.share({files: [file], title: "LIPAPay transcript"}) } catch {}
}

export const gmailUrl = ({to, subject, body}) => `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to || "")}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.slice(0, 1800))}`;
export const mailtoUrl = ({to, subject, body}) => `mailto:${encodeURIComponent(to || "")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.slice(0, 1800))}`;
