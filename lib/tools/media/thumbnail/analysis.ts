/**
 * Thumbnail Studio checks: colours picked from the picture, and a short list of things that hurt a cover in a
 * feed (words that vanish into the photo, lettering too small for a phone, layers under the platform's own
 * buttons). Pure: it reads RGBA pixels and layer boxes, never the DOM.
 */
import { contrastRatio, luminance } from "./looks";
import type { Cover } from "./model";
import type { Box } from "./render";

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const hex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

/** Up to `count` distinct colours that carry the picture, the most common first, each pulled toward its vivid side. */
export function palette(px: Pixels, count = 6): string[] {
  const bins = new Map<number, { n: number; r: number; g: number; b: number; sat: number }>();
  for (let i = 0; i < px.data.length; i += 4) {
    const r = px.data[i];
    const g = px.data[i + 1];
    const b = px.data[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0, sat: 0 };
    bin.n++;
    bin.r += r;
    bin.g += g;
    bin.b += b;
    bin.sat += Math.max(r, g, b) - Math.min(r, g, b);
    bins.set(key, bin);
  }
  // Colour counts more than area: a small bright sign matters more than a wall of grey.
  const ranked = [...bins.values()].map((b) => ({ r: b.r / b.n, g: b.g / b.n, b: b.b / b.n, score: b.n * (0.35 + b.sat / b.n / 255) })).sort((a, b) => b.score - a.score);
  const out: { r: number; g: number; b: number }[] = [];
  for (const c of ranked) {
    if (out.length >= count) break;
    if (out.every((o) => Math.abs(o.r - c.r) + Math.abs(o.g - c.g) + Math.abs(o.b - c.b) > 96)) out.push(c);
  }
  return out.map((c) => hex(c.r, c.g, c.b));
}

/** Mean relative luminance of the pixels under a box given in fractions of the frame. */
function luminanceUnder(px: Pixels, x0: number, y0: number, x1: number, y1: number): number | null {
  const ax = Math.max(0, Math.floor(x0 * px.width));
  const bx = Math.min(px.width, Math.ceil(x1 * px.width));
  const ay = Math.max(0, Math.floor(y0 * px.height));
  const by = Math.min(px.height, Math.ceil(y1 * px.height));
  let sum = 0;
  let n = 0;
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  for (let y = ay; y < by; y++)
    for (let x = ax; x < bx; x++) {
      const i = (y * px.width + x) * 4;
      sum += 0.2126 * lin(px.data[i]) + 0.7152 * lin(px.data[i + 1]) + 0.0722 * lin(px.data[i + 2]);
      n++;
    }
  return n ? sum / n : null;
}

export interface Check {
  level: "warn" | "note";
  text: string;
  /** The layer it is about, to select on click. */
  layer?: string;
}

/** The axis-aligned frame a (possibly rotated) box covers. */
function bounds(b: Box): [number, number, number, number] {
  const a = (b.rotation * Math.PI) / 180;
  const w = Math.abs(b.w * Math.cos(a)) + Math.abs(b.h * Math.sin(a));
  const h = Math.abs(b.w * Math.sin(a)) + Math.abs(b.h * Math.cos(a));
  return [b.cx - w / 2, b.cy - h / 2, b.cx + w / 2, b.cy + h / 2];
}
const overlaps = (a: [number, number, number, number], x0: number, y0: number, x1: number, y1: number) => a[0] < x1 && a[2] > x0 && a[1] < y1 && a[3] > y0;

/** The platform furniture a cover of this shape sits under, as fractions of the frame. */
export function safeZones(cover: Pick<Cover, "w" | "h">): { name: string; x0: number; y0: number; x1: number; y1: number }[] {
  const ratio = cover.w / cover.h;
  if (ratio > 1.6 && ratio < 1.95) return [{ name: "Video duration", x0: 0.82, y0: 0.8, x1: 1, y1: 1 }];
  if (ratio < 0.62)
    return [
      { name: "Buttons", x0: 0.83, y0: 0.3, x1: 1, y1: 0.79 },
      { name: "Caption and channel", x0: 0, y0: 0.79, x1: 1, y1: 1 },
      { name: "Status bar", x0: 0, y0: 0, x1: 1, y1: 0.06 },
    ];
  return [];
}

/**
 * What to look at before exporting. `backdrop` is the cover without its layers (the graded picture plus shading)
 * at any size; `boxes` are where the layers landed in design pixels.
 */
export function coverChecks(cover: Cover, boxes: Box[], backdrop: Pixels | null): Check[] {
  const out: Check[] = [];
  const zones = safeZones(cover);
  const byId = new Map(boxes.map((b) => [b.id, b]));
  for (const l of cover.layers) {
    const box = byId.get(l.id);
    if (!l.visible || !box) continue;
    const frame = bounds(box);
    const name = l.kind === "text" ? `"${(l.text.trim().split("\n")[0] || "Text").slice(0, 24)}"` : l.kind === "badge" ? "The badge" : l.kind === "image" ? "An image" : "A shape";
    const inside = Math.max(0, Math.min(frame[2], cover.w) - Math.max(frame[0], 0)) * Math.max(0, Math.min(frame[3], cover.h) - Math.max(frame[1], 0));
    const area = Math.max(1, (frame[2] - frame[0]) * (frame[3] - frame[1]));
    if (inside / area < 0.6) out.push({ level: "warn", text: `${name} is mostly outside the frame.`, layer: l.id });
    if (l.kind === "text" || l.kind === "badge") {
      const zone = zones.find((z) => overlaps(frame, z.x0 * cover.w, z.y0 * cover.h, z.x1 * cover.w, z.y1 * cover.h));
      if (zone) out.push({ level: "warn", text: `${name} sits where the platform draws the ${zone.name.toLowerCase()}.`, layer: l.id });
    }
    if (l.kind === "text" && l.text.trim()) {
      const lines = l.text.split("\n").length;
      // A phone list shows a wide thumbnail about 168 px across and a tall cover about 180; the letters are ~70 % of a line.
      const feed = ((box.h / lines) * 0.7 * (cover.w >= cover.h ? 168 : 180)) / cover.w;
      // A subtitle is small by design; flag only what is meant to be read first.
      if (l.role !== "subtitle" && feed < 5.5) out.push({ level: "note", text: `${name} will be about ${feed.toFixed(0)} px tall in a phone's list. Fewer words or a larger size reads better.`, layer: l.id });
      if (l.role === "headline" && l.text.trim().split(/\s+/).length > 6) out.push({ level: "note", text: "Headlines of two to four words are read at a glance; this one has more than six.", layer: l.id });
      const under = backdrop ? luminanceUnder(backdrop, frame[0] / cover.w, frame[1] / cover.h, frame[2] / cover.w, frame[3] / cover.h) : null;
      const helped = l.stroke.width >= 2 || l.backdrop.opacity >= 45 || l.extrude.depth >= 4;
      if (under !== null && !helped) {
        const ink = l.gradient.on ? (luminance(l.fill) + luminance(l.gradient.to)) / 2 : luminance(l.fill);
        const ratio = contrastRatio(ink, under);
        if (ratio < 2.4) out.push({ level: "warn", text: `${name} is close in brightness to the picture behind it (contrast ${ratio.toFixed(1)}:1). Add an outline, a backdrop or more shade.`, layer: l.id });
      }
    }
    if (l.kind === "badge" && !l.clear && contrastRatio(luminance(l.ink), luminance(l.paper)) < 3) out.push({ level: "warn", text: "The badge lettering is close to its plate. Try more contrast.", layer: l.id });
  }
  if (!cover.layers.some((l) => l.visible && l.kind === "text" && l.text.trim())) out.push({ level: "note", text: "No words on this cover yet." });
  return out;
}
