/**
 * Small previews of stored pictures, so a page of tiles loads a few kilobytes per picture instead of the
 * originals. Made once per file and kept in storage beside the original (`thumbKey`); at most a few are made at
 * the same time on one server, and two requests for the same file share one making.
 */
import { THUMB } from "@/core/files";

/** Where a file's preview is kept: beside its original, so it starts with the workspace id like every key. */
export const thumbKey = (storageKey: string) => `${storageKey}.thumb.webp`;

let running = 0;
const queue: (() => void)[] = [];
const inFlight = new Map<string, Promise<Uint8Array | null>>();

async function slot<T>(f: () => Promise<T>): Promise<T> {
  if (running >= THUMB.concurrent) await new Promise<void>((go) => queue.push(go));
  running += 1;
  try {
    return await f();
  } finally {
    running -= 1;
    queue.shift()?.();
  }
}

/** A picture shrunk to fit `THUMB.px`, as WebP; null when the bytes are no picture sharp can read. */
export async function makeThumb(bytes: Uint8Array): Promise<Uint8Array | null> {
  const { default: sharp } = await import("sharp");
  try {
    const out = await sharp(bytes, { animated: false, limitInputPixels: THUMB.maxPixels })
      .rotate()
      .resize(THUMB.px, THUMB.px, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: THUMB.quality })
      .toBuffer();
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

/** The preview for one key, made by `make` once however many ask for it at the same time, within the slots. */
export function thumbOnce(key: string, make: () => Promise<Uint8Array | null>) {
  const known = inFlight.get(key);
  if (known) return known;
  const p = slot(make).finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}
