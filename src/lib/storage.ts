/**
 * Object storage for files (email attachments, uploads). S3-compatible in production (Cloudflare R2, Railway
 * buckets, AWS S3), the local disk during development and in tests. Keys are opaque; callers never build paths.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";
import { selfHost } from "@/core/self-host";

const env = () => ({
  endpoint: process.env.S3_ENDPOINT?.replace(/\/+$/, ""),
  bucket: process.env.S3_BUCKET,
  keyId: process.env.S3_ACCESS_KEY_ID,
  secret: process.env.S3_SECRET_ACCESS_KEY,
  region: process.env.S3_REGION ?? "auto",
  /** "path" puts the bucket in the path (R2, MinIO); "virtual" in the host name (AWS, Railway buckets). */
  virtual: /^virtual/i.test(process.env.S3_URL_STYLE ?? ""),
});

export const bucketConfigured = () => {
  const e = env();
  return Boolean(e.endpoint && e.bucket && e.keyId && e.secret);
};
/** Files are available with a bucket; outside production and on a self-hosted server (rule 44) also without one, on the local disk. */
export const storageAvailable = () => bucketConfigured() || selfHost() || process.env.NODE_ENV !== "production";

const localDir = () => process.env.FILES_DIR ?? path.join(process.cwd(), ".data/files");
const localPath = (key: string) => path.join(localDir(), key.replace(/[^A-Za-z0-9._/-]/g, "_"));

function s3(key: string) {
  const e = env();
  const client = new AwsClient({ accessKeyId: e.keyId!, secretAccessKey: e.secret!, region: e.region, service: "s3" });
  const object = key.split("/").map(encodeURIComponent).join("/");
  const base = e.virtual ? e.endpoint!.replace(/^(https?:\/\/)/, `$1${e.bucket}.`) : `${e.endpoint}/${e.bucket}`;
  return { client, url: `${base}/${object}` };
}

export async function putObject(key: string, body: Uint8Array, contentType: string) {
  if (!bucketConfigured()) {
    await mkdir(path.dirname(localPath(key)), { recursive: true });
    return writeFile(localPath(key), body);
  }
  const { client, url } = s3(key);
  // Sign without the body and send the bytes ourselves: handing the body to the signer turns it into a stream,
  // which goes out chunked without Content-Length, and S3 stores (Railway's among them) refuse that with 411.
  const signed = await client.sign(url, { method: "PUT", headers: { "content-type": contentType, "x-amz-content-sha256": "UNSIGNED-PAYLOAD" } });
  const res = await fetch(signed.url, { method: "PUT", headers: signed.headers, body: Buffer.from(body) });
  if (!res.ok) throw new Error(`storage put failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
}

export async function getObject(key: string): Promise<Uint8Array> {
  if (!bucketConfigured()) return readFile(localPath(key));
  const { client, url } = s3(key);
  const res = await client.fetch(url);
  if (!res.ok) throw new Error(`storage get failed: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

export async function deleteObject(key: string) {
  if (!bucketConfigured()) return rm(localPath(key), { force: true });
  const { client, url } = s3(key);
  const res = await client.fetch(url, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`storage delete failed: ${res.status}`);
}

const xmlText = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** Every key under a prefix, a page of the store's listing at a time (S3 ListObjectsV2). */
export async function listKeys(prefix: string): Promise<string[]> {
  if (!bucketConfigured()) {
    const { readdir } = await import("node:fs/promises");
    const dir = localPath(prefix);
    const files = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
    return files.filter((f) => f.isFile()).map((f) => path.relative(localDir(), path.join(f.parentPath, f.name)).split(path.sep).join("/"));
  }
  const e = env();
  const client = new AwsClient({ accessKeyId: e.keyId!, secretAccessKey: e.secret!, region: e.region, service: "s3" });
  const base = e.virtual ? e.endpoint!.replace(/^(https?:\/\/)/, `$1${e.bucket}.`) : `${e.endpoint}/${e.bucket}`;
  const keys: string[] = [];
  let token: string | null = null;
  do {
    const q = new URLSearchParams({ "list-type": "2", prefix, ...(token ? { "continuation-token": token } : {}) });
    const res = await client.fetch(`${base}/?${q}`);
    if (!res.ok) throw new Error(`storage list failed: ${res.status}`);
    const xml = await res.text();
    for (const m of xml.matchAll(/<Key>([\s\S]*?)<\/Key>/g)) keys.push(xmlText(m[1]));
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? xmlText(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1] ?? "") || null : null;
  } while (token);
  return keys;
}

/**
 * Deletes everything stored under a prefix, a workspace's folder (`<workspace id>/`), whatever row still names it or
 * not: what a failed delete or an interrupted upload left behind goes too. Refuses a prefix that is not one folder.
 */
export async function deletePrefix(prefix: string) {
  if (!/^[A-Za-z0-9_-]+\/$/.test(prefix)) throw new Error(`storage: refusing to delete under "${prefix}"`);
  if (!bucketConfigured()) return rm(localPath(prefix), { recursive: true, force: true });
  const keys = await listKeys(prefix);
  for (let i = 0; i < keys.length; i += 8) await Promise.all(keys.slice(i, i + 8).map((k) => deleteObject(k)));
  return keys.length;
}
