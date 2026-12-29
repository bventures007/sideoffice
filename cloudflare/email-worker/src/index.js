// Cloudflare Email Worker for SideOffice's address domain, both ways:
//  - email: hands every mail for *@<your domain> to SideOffice, unparsed. Unknown addresses are rejected so the
//    sender gets a bounce instead of silence.
//  - fetch: sends a mail SideOffice hands it (POST, with EMAIL_SEND_SECRET) through Cloudflare Email Service,
//    from an address of the same domain. SideOffice decides who may send what; this only delivers.
// No dependencies, so it can be pasted straight into the Cloudflare dashboard.
// SIDEOFFICE_URL, a variable of the worker, says where SideOffice runs, such as https://office.example.com.

const same = (a, b) => {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  return x.length === y.length && crypto.subtle.timingSafeEqual(x, y);
};

const worker = {
  async email(message, env) {
    if (!env.SIDEOFFICE_URL) throw new Error("SIDEOFFICE_URL is not set"); // Cloudflare retries, nothing is lost at once
    const res = await fetch(new URL("/api/email", env.SIDEOFFICE_URL), {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.EMAIL_INBOUND_SECRET}`,
        "content-type": "message/rfc822",
        "x-envelope-to": message.to,
        "x-envelope-from": message.from,
      },
      body: await new Response(message.raw).arrayBuffer(),
    });
    if (res.status === 404) message.setReject("Unknown address");
    else if (!res.ok) throw new Error(`SideOffice answered ${res.status}`); // Cloudflare retries
  },

  async fetch(request, env) {
    if (request.method !== "POST") return new Response("POST only", { status: 405 });
    if (!env.EMAIL_SEND_SECRET || !env.EMAIL || !same(request.headers.get("authorization") ?? "", `Bearer ${env.EMAIL_SEND_SECRET}`)) return new Response("no", { status: 401 });
    const m = await request.json().catch(() => null);
    if (!m?.from || !m.to || !m.subject) return Response.json({ error: "from, to and subject are needed" }, { status: 400 });
    try {
      const sent = await env.EMAIL.send({
        from: m.from,
        to: m.to,
        subject: m.subject,
        text: m.text ?? "",
        ...(m.replyTo ? { replyTo: m.replyTo } : {}),
        ...(m.headers && Object.keys(m.headers).length ? { headers: m.headers } : {}),
        ...(m.attachments?.length ? { attachments: m.attachments.map((a) => ({ content: a.content, filename: a.filename, type: a.type, disposition: "attachment" })) } : {}),
      });
      return Response.json({ messageId: sent?.messageId ?? null });
    } catch (e) {
      // Cloudflare's own code (E_RECIPIENT_SUPPRESSED, E_SENDER_NOT_ALLOWED, …) goes back as it is.
      return Response.json({ error: e?.message ?? String(e), code: e?.code ?? null }, { status: 502 });
    }
  },
};

export default worker;
