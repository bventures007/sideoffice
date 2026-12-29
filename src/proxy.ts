import { BRAND } from "@/core/brand";
import { selfHost } from "@/core/self-host";
import { PUBLIC } from "@/lib/public-paths";
import { NextResponse, type NextRequest } from "next/server";

/**
 * The one address people and search engines should know (PUBLIC_HOST, e.g. cofounder.example). A page for
 * humans reached under another host, such as the hosting provider's own, is sent there. Interfaces (/api,
 * the well-known documents) answer under every host: webhooks, mail and agents keep the address they have.
 */
function elsewhere(request: NextRequest) {
  const host = process.env.PUBLIC_HOST;
  const seen = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host || !seen || seen === host || seen.startsWith("localhost")) return null;
  return NextResponse.redirect(`https://${host}${request.nextUrl.pathname}${request.nextUrl.search}`, 308);
}

/**
 * A curtain, not a lock: while SITE_PIN is set, pages for humans ask for that short code once and remember it
 * in a cookie. It keeps passers-by and search engines out before launch; what protects a company's data is
 * the sign-in behind it. Interfaces never see it (the matcher leaves out /api, the well-known documents and
 * files), and neither does the consent page an AI sends its human to, nor the link a coach sends. A link with ?pin=… lets someone in directly.
 */
function curtain(request: NextRequest) {
  const pin = process.env.SITE_PIN;
  const { pathname, searchParams } = request.nextUrl;
  if (!pin || pathname.startsWith("/oauth/") || pathname.startsWith("/join/")) return null;
  if (request.cookies.get("pin")?.value === pin) return null;
  const tried = searchParams.get("pin");
  if (tried === pin) {
    const url = request.nextUrl.clone();
    url.searchParams.delete("pin");
    const response = NextResponse.redirect(url);
    response.cookies.set("pin", pin, { path: "/", maxAge: 60 * 60 * 24 * 90, sameSite: "lax", httpOnly: true, secure: request.nextUrl.protocol === "https:" });
    return response;
  }
  const german = /^\/de(\/|$)/.test(pathname) || (!/^\/en(\/|$)/.test(pathname) && (request.headers.get("accept-language") ?? "").toLowerCase().startsWith("de"));
  const t = german
    ? { title: BRAND, lead: "Diese Seite ist noch nicht öffentlich. Gib den Code ein, den du bekommen hast.", label: "Code", go: "Weiter", wrong: "Der Code stimmt nicht." }
    : { title: BRAND, lead: "This site is not public yet. Enter the code you were given.", label: "Code", go: "Continue", wrong: "That code is not right." };
  const html = `<!doctype html><html lang="${german ? "de" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${t.title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f5f6;color:#111214;font:16px/1.5 system-ui,sans-serif}main{width:min(22rem,calc(100vw - 3rem))}h1{font-size:1.5rem;margin:0 0 .5rem}p{margin:0 0 1.5rem;color:#55555c}form{display:flex;gap:.5rem}input{flex:1;min-width:0;padding:.7rem .9rem;border:1px solid #e6e6e8;background:#fff;color:#111214;font:inherit;letter-spacing:.3em;text-align:center}button{padding:.7rem 1.1rem;border:0;background:#111214;color:#fff;border-radius:999px;font:inherit;font-weight:600;cursor:pointer}.no{color:#c0392b;margin:1rem 0 0}</style></head>
<body><main><h1>${t.title}</h1><p>${t.lead}</p><form method="get"><input name="pin" inputmode="numeric" autocomplete="off" autofocus required maxlength="12" aria-label="${t.label}"><button>${t.go}</button></form>${tried ? `<p class="no" role="alert">${t.wrong}</p>` : ""}</main></body></html>`;
  return new NextResponse(html, { status: 401, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } });
}

/**
 * Public pages have an address per language (/en/docs/rules, /de/docs/rules), so search engines and agents
 * that send no cookie and no language header can find each one. The prefix is taken off here and handed on
 * as a header that `getLocale` reads first; the pages themselves exist once. Everything else is untouched.
 */
export function proxy(request: NextRequest) {
  const moved = elsewhere(request);
  if (moved) return moved;
  const closed = curtain(request);
  if (closed) return closed;
  const { pathname } = request.nextUrl;
  // The product's own site (landing page, prices, legal texts) is the cloud's: a self-hosted server (rule 44) opens on the desk, and keeps only the help and the library.
  if (selfHost()) {
    const page = pathname.replace(/^\/(en|de)(?=\/|$)/, "") || "/";
    if (PUBLIC.test(page) && !/^\/(docs|library)(\/|$)/.test(page)) return NextResponse.redirect(new URL("/desk", request.url));
  }
  if (!/^\/(en|de)(\/|$)/.test(pathname)) {
    // The page asked for, for the few checks that depend on it (a coach sees only the pages of their areas, rule 41).
    const headers = new Headers(request.headers);
    headers.set("x-path", pathname);
    // And what stands behind it, so whoever has to agree to the terms first goes on with the request they came with.
    headers.set("x-search", request.nextUrl.search);
    return NextResponse.next({ request: { headers } });
  }
  const lang = pathname.slice(1, 3);
  const rest = pathname.slice(3) || "/";
  const url = request.nextUrl.clone();
  url.pathname = rest;
  // Only public pages have a language in their address; the app follows the person's own choice.
  if (!PUBLIC.test(rest)) return NextResponse.redirect(url);
  const headers = new Headers(request.headers);
  headers.set("x-lang", lang);
  const response = NextResponse.rewrite(url, { request: { headers } });
  response.cookies.set("lang", lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return response;
}

// Everything a human opens; never /api, the well-known documents or static files.
export const config = { matcher: ["/((?!api/|\\.well-known/|_next/|__/|llms\\.txt|robots\\.txt|sitemap\\.xml|.*\\.[a-z0-9]+$).*)"] };
