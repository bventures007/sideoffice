import { handoverLinkAnswer, handoverLinkOpen, HANDOVER, OpsError } from "@/core/ops";
import { overLimit, slowDown } from "@/lib/intake";

/**
 * A handover's link, for the AI the human carries it to. GET reads the handover and its material as plain text;
 * POST hands in the answer, as plain text or JSON { "answer": "..." }. A link that does not hold (wrong, run out,
 * revoked, the handover closed) answers 404, whatever the reason, so nothing can be learned from it.
 */
const headers = { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" };
const gone = () => new Response("This link does not hold (any more).", { status: 404, headers });

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const wait = overLimit(`link:${token}`);
  if (wait !== null) return slowDown(wait);
  const h = await handoverLinkOpen(token);
  if (!h) return gone();
  const text = [
    `# ${h.title}`,
    h.body,
    ...(h.material.length ? ["## Material", ...h.material.map((m) => `### ${m.title}\n${m.text || "(no text)"}${m.cut ? "\n[cut here]" : ""}`)] : []),
    "---",
    `To hand in your answer, send it to this same address with POST, as plain text or as JSON {"answer": "..."}. If you cannot send requests, give your answer in the chat; the person who gave you this will bring it back. This link holds until ${h.expiresAt.toISOString()}.`,
  ].join("\n\n");
  return new Response(text, { status: 200, headers });
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const wait = overLimit(`link:${token}`);
  if (wait !== null) return slowDown(wait);
  const body = await req.text();
  if (body.length > HANDOVER.maxAnswer * 2) return new Response("The answer is too long.", { status: 413, headers });
  let answer = body;
  try {
    const json = JSON.parse(body) as { answer?: unknown };
    if (typeof json?.answer === "string") answer = json.answer;
  } catch {
    // plain text
  }
  try {
    const done = await handoverLinkAnswer(token, answer);
    return done ? new Response("Thank you. Your answer was handed in and will be checked.", { status: 200, headers }) : gone();
  } catch (e) {
    if (e instanceof OpsError) return new Response(e.message, { status: 422, headers });
    throw e;
  }
}
