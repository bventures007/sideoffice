/**
 * Pictures for the demo company, drawn in code so the repository carries no image files and every rebuild
 * has them: a product shot of each article (the house blend, the grinder), the gift sets and the banner of the Christmas campaign, and the
 * photo of a damaged grinder. Flat shapes on a plain ground, no text (so they need no language), as PNG.
 */
import { deflateSync } from "node:zlib";

type RGB = [number, number, number];

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Uint8Array) => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** A canvas of RGB pixels with the few shapes the pictures need. */
class Canvas {
  readonly px: Uint8Array;
  constructor(readonly w: number, readonly h: number, ground: RGB | ((y: number) => RGB)) {
    this.px = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      const c = typeof ground === "function" ? ground(y) : ground;
      for (let x = 0; x < w; x++) this.px.set(c, (y * w + x) * 3);
    }
  }
  private set(x: number, y: number, c: RGB) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.px.set(c, (Math.floor(y) * this.w + Math.floor(x)) * 3);
  }
  /** Any shape given as a test per pixel, within its bounding box. */
  fill(x0: number, y0: number, x1: number, y1: number, c: RGB, inside: (x: number, y: number) => boolean = () => true) {
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(this.h, Math.ceil(y1)); y++)
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(this.w, Math.ceil(x1)); x++) if (inside(x + 0.5, y + 0.5)) this.set(x, y, c);
    return this;
  }
  rect(x: number, y: number, w: number, h: number, c: RGB) {
    return this.fill(x, y, x + w, y + h, c);
  }
  circle(cx: number, cy: number, r: number, c: RGB) {
    return this.fill(cx - r, cy - r, cx + r, cy + r, c, (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r);
  }
  /** A shape narrowing from `topW` at `y` to `bottomW` at `y + h`, centred on `cx`. */
  trapezoid(cx: number, y: number, topW: number, bottomW: number, h: number, c: RGB) {
    return this.fill(cx - Math.max(topW, bottomW) / 2, y, cx + Math.max(topW, bottomW) / 2, y + h, c, (px, py) => Math.abs(px - cx) <= (topW + (bottomW - topW) * ((py - y) / h)) / 2);
  }
  line(x0: number, y0: number, x1: number, y1: number, width: number, c: RGB) {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
    for (let i = 0; i <= steps; i++) this.circle(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, width / 2, c);
    return this;
  }
  png() {
    const raw = new Uint8Array((this.w * 3 + 1) * this.h);
    for (let y = 0; y < this.h; y++) raw.set(this.px.subarray(y * this.w * 3, (y + 1) * this.w * 3), y * (this.w * 3 + 1) + 1);
    const head = new Uint8Array(13);
    const view = new DataView(head.buffer);
    view.setUint32(0, this.w);
    view.setUint32(4, this.h);
    head.set([8, 2, 0, 0, 0], 8);
    const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array())];
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }
}

const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;
const fade = (top: RGB, bottom: RGB, h: number) => (y: number) => mix(top, bottom, y / h);

const STUDIO: [RGB, RGB] = [[246, 242, 236], [226, 218, 206]];
const SHADOW: RGB = [205, 196, 182];

/** A gift box with ribbon and bow. */
function gift(c: Canvas, cx: number, base: number, w: number, h: number, box: RGB, ribbon: RGB) {
  c.fill(cx - w / 2 - 6, base - 6, cx + w / 2 + 6, base + 10, SHADOW, (x, y) => ((x - cx) / (w / 2 + 6)) ** 2 + ((y - base - 2) / 8) ** 2 <= 1);
  c.rect(cx - w / 2, base - h, w, h, box);
  c.rect(cx - w / 2 - 6, base - h - 18, w + 12, 22, mix(box, [255, 255, 255], 0.15));
  c.rect(cx - 8, base - h - 18, 16, h + 18, ribbon);
  c.rect(cx - w / 2, base - h * 0.55, w, 14, ribbon);
  c.circle(cx - 16, base - h - 28, 15, ribbon).circle(cx + 16, base - h - 28, 15, ribbon).circle(cx, base - h - 22, 9, mix(ribbon, [0, 0, 0], 0.2));
}

/** The coffee grinder: wooden body, metal top, crank; `cracked` draws the damage. */
function grinder(c: Canvas, cx: number, base: number, cracked = false) {
  c.fill(cx - 110, base - 8, cx + 110, base + 14, SHADOW, (x, y) => ((x - cx) / 110) ** 2 + ((y - base - 3) / 11) ** 2 <= 1);
  c.rect(cx - 80, base - 150, 160, 150, [139, 94, 60]);
  c.rect(cx - 80, base - 150, 160, 12, [116, 76, 47]);
  c.rect(cx - 30, base - 70, 60, 44, [104, 68, 42]).circle(cx, base - 48, 6, [205, 170, 90]);
  c.trapezoid(cx, base - 205, 70, 120, 55, [176, 180, 186]);
  c.circle(cx, base - 212, 16, [150, 154, 160]);
  c.line(cx, base - 214, cx + 95, base - 240, 9, [120, 124, 130]).circle(cx + 95, base - 240, 14, [60, 40, 28]);
  if (cracked) c.line(cx - 50, base - 150, cx - 25, base - 105, 5, [40, 26, 18]).line(cx - 25, base - 105, cx - 45, base - 70, 5, [40, 26, 18]).line(cx - 45, base - 70, cx - 18, base - 30, 5, [40, 26, 18]);
}

const ribbonGold: RGB = [212, 175, 85];

export const demoPictures = {
  /** The house blend: a kraft bag with its label and valve, a few roasted beans in front. */
  beans() {
    const c = new Canvas(480, 360, fade(...STUDIO, 360));
    c.fill(120, 300, 360, 330, SHADOW, (x, y) => ((x - 240) / 120) ** 2 + ((y - 314) / 13) ** 2 <= 1);
    c.rect(160, 90, 160, 220, [196, 160, 112]).rect(160, 90, 160, 16, [172, 136, 92]);
    for (let k = 0; k < 5; k++) c.line(166 + k * 2, 106, 166 + k * 2, 306, 1, [184, 148, 102]);
    c.rect(180, 160, 120, 90, [248, 244, 236]).rect(180, 160, 120, 14, [60, 40, 28]);
    c.circle(240, 132, 9, [120, 90, 60]).circle(240, 132, 4, [90, 64, 40]);
    // Beans: dark ovals with the crease down the middle.
    for (const [x, y, a] of [[110, 300, 0.4], [140, 318, -0.3], [345, 305, 0.2], [372, 322, -0.5], [325, 326, 0.7]] as const) {
      c.fill(x - 16, y - 16, x + 16, y + 16, [74, 44, 26], (px, py) => {
        const dx = px - x, dy = py - y, u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a);
        return (u / 13) ** 2 + (v / 9) ** 2 <= 1;
      });
      c.line(x - 9 * Math.cos(a), y - 9 * Math.sin(a), x + 9 * Math.cos(a), y + 9 * Math.sin(a), 2, [44, 24, 14]);
    }
    return c.png();
  },
  /** Coffee grinder Classic, as a product shot. */
  grinder() {
    const c = new Canvas(480, 360, fade(...STUDIO, 360));
    grinder(c, 240, 320);
    return c.png();
  },
  /** The grinder as it arrived, with a crack down the side: the customer's photo. */
  damage() {
    const c = new Canvas(480, 360, fade([214, 207, 196], [180, 170, 158], 360));
    c.rect(0, 250, 480, 110, [196, 172, 132]).rect(0, 250, 480, 4, [170, 146, 108]);
    grinder(c, 220, 320, true);
    return c.png();
  },
  /** One of the three gift sets, each in its own colour. */
  giftSet(n: 1 | 2 | 3) {
    const colours: Record<number, [RGB, RGB]> = { 1: [[178, 34, 52], ribbonGold], 2: [[24, 88, 70], ribbonGold], 3: [[36, 52, 98], [226, 226, 230]] };
    const [box, ribbon] = colours[n];
    const c = new Canvas(480, 360, fade(...STUDIO, 360));
    gift(c, 190, 310, 190, 150, box, ribbon);
    gift(c, 350, 310, 110, 90, mix(box, [255, 255, 255], 0.25), ribbon);
    return c.png();
  },
  /** The campaign banner: wide, red, three gifts and a star. */
  banner() {
    const c = new Canvas(960, 320, fade([164, 24, 40], [110, 14, 28], 320));
    for (let i = 0; i < 40; i++) c.circle((i * 211) % 960, (i * 97) % 300 + 6, 2 + (i % 3), [235, 205, 140]);
    gift(c, 560, 290, 150, 120, [178, 34, 52], ribbonGold);
    gift(c, 720, 290, 120, 160, [24, 88, 70], ribbonGold);
    gift(c, 850, 290, 90, 80, [36, 52, 98], [226, 226, 230]);
    // Five points and the five notches between them, as a polygon; a pixel is inside when a ray from it crosses the edges an odd number of times.
    const star = (cx: number, cy: number, r: number) => {
      const pts = Array.from({ length: 10 }, (_, k) => {
        const a = -Math.PI / 2 + (k * Math.PI) / 5, d = k % 2 ? r * 0.4 : r;
        return [cx + d * Math.cos(a), cy + d * Math.sin(a)];
      });
      c.fill(cx - r, cy - r, cx + r, cy + r, ribbonGold, (x, y) => {
        let odd = false;
        for (let k = 0, l = 9; k < 10; l = k++) {
          const [xk, yk] = pts[k], [xl, yl] = pts[l];
          if (yk > y !== yl > y && x < ((xl - xk) * (y - yk)) / (yl - yk) + xk) odd = !odd;
        }
        return odd;
      });
    };
    star(170, 160, 90);
    return c.png();
  },
};
