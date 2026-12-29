/** Files: what may be stored, and how text is read out of them. Storage itself is in lib/storage. */
export const MAX_FILE_BYTES = Number(process.env.FILE_MAX_MB ?? 100) * 1024 * 1024;
const MAX_TEXT = 500_000;

const TEXTUAL = /^(text\/|application\/(json|xml|csv|x-ndjson|yaml))/;

/** Best effort: the readable text of a file, or null when there is none (scans, images, unknown formats). */
export async function extractText(bytes: Uint8Array, mime: string, name: string): Promise<string | null> {
  try {
    if (mime === "application/pdf" || name.toLowerCase().endsWith(".pdf")) {
      const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
      const { text } = await pdfText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true });
      const clean = text.replace(/\s+\n/g, "\n").trim();
      return clean ? clean.slice(0, MAX_TEXT) : null;
    }
    if (TEXTUAL.test(mime) || /\.(txt|csv|json|xml|md|eml|log|yaml|yml)$/i.test(name)) {
      return new TextDecoder("utf-8", { fatal: false }).decode(bytes).slice(0, MAX_TEXT);
    }
  } catch (e) {
    console.warn(`text extraction failed for ${name}`, e);
  }
  return null;
}

export const safeName = (name: string) => (name.replace(/[\\/\u0000-\u001f]/g, "_").trim() || "file").slice(0, 200);

/**
 * Whether a file's name says nothing to a human: its stem is only a checksum, an id or a run of hex digits
 * (`45145c10…8d13.png`), as content-addressed stores name what they serve, or a UUID. An agent names a file by what it is.
 */
export const meaninglessName = (name: string) => /^[0-9a-f]{16,}$/i.test(name.replace(/\.[a-z0-9]{1,8}$/i, "").replace(/-/g, ""));

/** Pictures a browser may show as a preview. Never SVG: it can carry script. */
export const RASTER_MIMES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
export const isRaster = (mime: string) => RASTER_MIMES.includes(mime);

/**
 * Previews of pictures for tiles and attachments: the longest side in pixels (twice a tile's size for sharp
 * screens), WebP quality, how many are made at once on one server, and what is too large to make one of.
 */
export const THUMB = { px: 480, quality: 72, concurrent: 3, maxBytes: 30 * 1024 * 1024, maxPixels: 100_000_000 };

/** What an agent may hand over in one `file_save` call, by the way it comes. */
export const FILE_SAVE = { urlBytes: 25 * 1024 * 1024, urlTimeoutMs: 20_000, urlRedirects: 3, textChars: 1_000_000, base64Bytes: 5 * 1024 * 1024 };

const BY_EXTENSION: Record<string, string> = { txt: "text/plain", md: "text/markdown", csv: "text/csv", json: "application/json", xml: "application/xml", yaml: "application/yaml", yml: "application/yaml", html: "text/html", pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", mp4: "video/mp4", mov: "video/quicktime", zip: "application/zip" };
/** A file's type by its name, when nothing better says it. */
export const mimeOf = (name: string) => BY_EXTENSION[/\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? ""] ?? null;
