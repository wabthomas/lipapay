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

export function pdf(lines) {
  const pages = [];
  for (let i = 0; i < lines.length || !i; i += 50) pages.push(lines.slice(i, i + 50));
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  pages.forEach((page, i) => {
    const text = `BT /F1 10 Tf 15 TL 50 790 Td ${page.map(l => `(${clean(l).slice(0, 110)}) Tj T*`).join(" ")} ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
  });
  let out = "%PDF-1.4\n";
  const offsets = objects.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([out], {type: "application/pdf"});
}

export function download(who, rows) {
  const url = URL.createObjectURL(pdf(transcript(who, rows)));
  Object.assign(document.createElement("a"), {href: url, download: `lipapay-${rows.length === 1 ? rows[0].ref : "statement"}.pdf`}).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The phone's share sheet with the PDF attached, where the browser has one. */
export const canShare = () => Boolean(navigator.canShare?.({files: [new File(["x"], "x.pdf", {type: "application/pdf"})]}));
export async function share(who, rows) {
  const file = new File([pdf(transcript(who, rows))], "lipapay-transcript.pdf", {type: "application/pdf"});
  try { await navigator.share({files: [file], title: "LIPAPay transcript"}) } catch {}
}

export const gmailUrl = ({to, subject, body}) => `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to || "")}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.slice(0, 1800))}`;
export const mailtoUrl = ({to, subject, body}) => `mailto:${encodeURIComponent(to || "")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.slice(0, 1800))}`;
