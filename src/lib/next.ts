/** Where a person goes on after signing in or agreeing to the terms: the consent page or an invitation they came from, and nowhere else an address could name. */
export const safeNext = (next: unknown) => (typeof next === "string" && (next.startsWith("/oauth/authorize?") || /^\/join\/[A-Za-z0-9_-]{16,64}$/.test(next)) ? next : null);
