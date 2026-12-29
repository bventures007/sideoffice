/** The original (RFC 822) of a mail in a demo company's archive, so its archive is read, sealed and downloaded like a real one. */
type Person = { name: string; email: string };

const b64 = (v: string | Uint8Array) => Buffer.from(v).toString("base64").replace(/.{76}/g, "$&\r\n");
const word = (v: string) => (/^[\x20-\x7e]*$/.test(v) ? v : `=?utf-8?B?${Buffer.from(v).toString("base64")}?=`);
const person = (p: Person) => `${/^[\w .-]*$/.test(p.name) ? p.name : word(p.name)} <${p.email}>`;

/** One page with one line of text: the smallest PDF that opens. */
function pdf(line: string) {
  const text = `BT /F1 14 Tf 60 760 Td (${line.replace(/[\\()]/g, "\\$&")}) Tj ET`;
  const parts = [
    "<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${Buffer.byteLength(text, "latin1")}>>\nstream\n${text}\nendstream`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>",
  ];
  let out = "%PDF-1.4\n";
  const at = parts.map((p, i) => { const pos = Buffer.byteLength(out, "latin1"); out += `${i + 1} 0 obj\n${p}\nendobj\n`; return pos; });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size ${parts.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

export function demoMail(m: { id: string; from: Person; to: Person; date: Date; subject: string; text: string; newsletter?: boolean; file?: { name: string; text: string } }): Uint8Array {
  const head = [
    `From: ${person(m.from)}`, `To: ${person(m.to)}`, `Date: ${m.date.toUTCString().replace("GMT", "+0000")}`, `Subject: ${word(m.subject)}`,
    `Message-ID: <${m.id}@${m.from.email.split("@")[1]}>`, "MIME-Version: 1.0", ...(m.newsletter ? [`List-Unsubscribe: <mailto:${m.from.email}>`] : []),
  ];
  const body = ["Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "", b64(m.text)];
  if (!m.file) return Buffer.from([...head, ...body, ""].join("\r\n"));
  const edge = `edge-${m.id}`;
  return Buffer.from([
    ...head, `Content-Type: multipart/mixed; boundary="${edge}"`, "", `--${edge}`, ...body,
    `--${edge}`, `Content-Type: application/pdf; name="${m.file.name}"`, `Content-Disposition: attachment; filename="${m.file.name}"`, "Content-Transfer-Encoding: base64", "", b64(pdf(m.file.text)), `--${edge}--`, "",
  ].join("\r\n"));
}
