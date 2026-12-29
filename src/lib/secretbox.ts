import { createCipheriv, createDecipheriv, createHmac, randomBytes, scrypt, scryptSync } from "node:crypto";

let boxKey: { secret: string; key: Buffer } | null = null;
/**
 * Encrypts secrets we must keep (OAuth refresh tokens) with AES-256-GCM. Key: SECRETS_KEY, else derived from SESSION_SECRET.
 * Derived once per secret and kept: scrypt is slow on purpose and blocks the process, and every journal entry with
 * sealed text opens a key of its own through here, so deriving it per call cost seconds on a page.
 */
function key() {
  const secret = process.env.SECRETS_KEY ?? process.env.SESSION_SECRET;
  if (!secret && process.env.NODE_ENV === "production") throw new Error("SECRETS_KEY or SESSION_SECRET is missing");
  const given = secret ?? "dev-only-secret";
  // The salt never follows a rename of the product (`core/brand.ts`): every sealed secret would become unreadable.
  if (boxKey?.secret !== given) boxKey = { secret: given, key: scryptSync(given, "cofounder-secretbox", 32) };
  return boxKey.key;
}

export function seal(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

export function open(sealed: string) {
  const [iv, tag, body] = sealed.split(".").map((p) => Buffer.from(p, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}

let digestKey: { secret: string; key: Buffer } | null = null;
/**
 * A keyed one-way digest (HMAC-SHA256) for looking something up without keeping it readable: an email or a phone
 * that stands as a key in the journal's index (`ref_tokens`). Same secret as `seal`, its own salt.
 */
export function digest(text: string) {
  const secret = process.env.SECRETS_KEY ?? process.env.SESSION_SECRET ?? "dev-only-secret";
  if (digestKey?.secret !== secret) digestKey = { secret, key: scryptSync(secret, "refs-digest", 32) };
  return createHmac("sha256", digestKey.key).update(text, "utf8").digest("base64url");
}

/**
 * The key a person's password makes, for what leaves the server under it (a backup's keys). Slow on purpose: whoever
 * holds the file can guess as long as they like. The cost is fixed here, never read from the file.
 */
export const passwordKey = (password: string, salt: Buffer) =>
  new Promise<Buffer>((done, fail) => scrypt(password.normalize("NFKC"), salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 }, (e, key) => (e ? fail(e) : done(key))));

/** A fresh data key (AES-256), kept sealed with `seal` and destroyed to erase what it locked. */
export const dataKey = () => randomBytes(32);

/** Encrypts with a data key of its own (a person's, an entry's), AES-256-GCM. */
export function sealWith(key: Buffer, plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

export function openWith(key: Buffer, sealed: string) {
  const [iv, tag, body] = sealed.split(".").map((p) => Buffer.from(p, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}
