/**
 * Pictures drawn by an image model (OpenAI's image API), for the stages of a customer journey. The operator's key
 * (`OPENAI_API_KEY`) pays for it, the account pays credits (`CREDITS.uses.journey_picture`). Every call goes
 * through `publicPost`: public https only, no redirects, a ceiling on size and time. Nothing here keeps state.
 * No reference picture is sent: tried, it pulled the model away from the scene (it drew strips of panels or the
 * reference's scene again), while the main character written word for word the same keeps a series together.
 */
import { publicPost, type JsonPost } from "./public-fetch";

/** What can be changed without code: the model and the quality the pictures are made in. */
export const IMAGES = {
  address: "https://api.openai.com/v1/images/generations",
  model: () => process.env.IMAGE_MODEL || "gpt-image-2",
  quality: () => process.env.IMAGE_QUALITY || "medium",
  /** Landscape, the 3:2 format the journey's tiles show. */
  size: "1536x1024",
};

export const imagesAvailable = () => Boolean(process.env.OPENAI_API_KEY);

export type Drawn = { bytes: Uint8Array; mime: string; model: string };
export type Draw = (prompt: string) => Promise<Drawn>;

export class ImageError extends Error {}

const post = publicPost({ maxBytes: 24 * 1048576, timeoutMs: 180_000 });

/** Draws one picture from a prompt. */
export const drawPicture = (send: JsonPost = post): Draw => async (prompt) => {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new ImageError("Pictures cannot be made on this server: no image service is set up.");
  const model = IMAGES.model();
  const res = await send(IMAGES.address, { authorization: `Bearer ${key}` }, { model, prompt, size: IMAGES.size, quality: IMAGES.quality(), n: 1, output_format: "webp", output_compression: 85 });
  const json = res.json as { data?: { b64_json?: string }[]; error?: { message?: string } };
  const b64 = json.data?.[0]?.b64_json;
  if (res.status !== 200 || !b64) throw new ImageError(`The image service did not draw the picture (${res.status}${json.error?.message ? `: ${json.error.message.slice(0, 300)}` : ""}).`);
  return { bytes: Uint8Array.from(Buffer.from(b64, "base64")), mime: "image/webp", model };
};
