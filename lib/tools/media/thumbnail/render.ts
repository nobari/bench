/**
 * Thumbnail Studio renderer: one cover onto one canvas at any scale. The photo stage (crop, grade, detail, blur,
 * glow, light, grain) is cached per cover so dragging a layer never regrades the picture; shading and the layers
 * are drawn in design pixels on top. The same code paints the editor, the cover strip and every export.
 * Browser only (it creates canvases), but nothing runs at module scope.
 */
import { FALLBACK, familyOf } from "./fonts";
import { defaultGrade, gradeIsNeutral, gradePixels, hexRgb, type Grade } from "./looks";
import type { BadgeLayer, Cover, Depth, ImageLayer, Layer, Shadow, ShapeLayer, TextLayer } from "./model";

/** A decoded picture: an ImageBitmap or a canvas. */
export type Pic = (ImageBitmap | HTMLCanvasElement) & { width: number; height: number };

export interface Env {
  images: Map<string, Pic>;
  stages: Map<string, { key: string; canvas: HTMLCanvasElement }>;
}
export const createEnv = (): Env => ({ images: new Map(), stages: new Map() });

/** Where a layer landed, in design pixels: what the editor lays its handles over. */
export interface Box {
  id: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotation: number;
}

/** full: everything. overlay: shading and layers on transparency. photo: the graded picture alone. original: the crop, untouched. */
export type RenderMode = "full" | "overlay" | "photo" | "original";

type Ctx = CanvasRenderingContext2D;

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w));
  cv.height = Math.max(1, Math.round(h));
  return cv;
}
const rgba = (hex: string, alpha: number) => `rgba(${hexRgb(hex).join(",")},${alpha})`;

/** How far the picture overflows the frame at the current zoom, in design pixels. */
export function photoOverflow(cover: Cover, env: Env): { dx: number; dy: number; width: number; height: number } | null {
  const pic = cover.photo.asset ? env.images.get(cover.photo.asset) : null;
  if (!pic) return null;
  const z = (Math.max(cover.w / pic.width, cover.h / pic.height) * cover.photo.zoom) / 100;
  return { dx: pic.width * z - cover.w, dy: pic.height * z - cover.h, width: pic.width, height: pic.height };
}

/** The crop alone: the picture at its zoom and position, or the gradient backdrop. */
export function drawBase(c: Ctx, cover: Cover, env: Env, w: number, h: number): void {
  const { photo } = cover;
  const pic = photo.asset ? env.images.get(photo.asset) : null;
  if (!pic) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, photo.backdrop.top);
    g.addColorStop(photo.backdrop.horizon / 100, photo.backdrop.mid);
    g.addColorStop(1, photo.backdrop.bottom);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    return;
  }
  const z = (Math.max(w / pic.width, h / pic.height) * photo.zoom) / 100;
  const dw = pic.width * z;
  const dh = pic.height * z;
  c.save();
  c.imageSmoothingQuality = "high";
  if (photo.flip) {
    c.translate(w, 0);
    c.scale(-1, 1);
  }
  c.drawImage(pic, -(dw - w) * (0.5 + (photo.flip ? -photo.x : photo.x) / 200), -(dh - h) * (0.5 + photo.y / 200), dw, dh);
  c.restore();
}

/** Local contrast: the difference from a soft copy, added back to the luma. */
function detailPass(c: Ctx, d: Depth, w: number, h: number): void {
  if (!d.detail) return;
  const tiny = makeCanvas(Math.ceil((w / Math.max(w, h)) * 336), Math.ceil((h / Math.max(w, h)) * 336));
  const z = tiny.getContext("2d")!;
  z.imageSmoothingQuality = "high";
  z.drawImage(c.canvas, 0, 0, tiny.width, tiny.height);
  const frame = c.getImageData(0, 0, w, h);
  const px = frame.data;
  c.save();
  c.imageSmoothingQuality = "medium";
  c.drawImage(tiny, 0, 0, w, h);
  c.restore();
  const soft = c.getImageData(0, 0, w, h).data;
  const amount = d.detail / 82;
  for (let i = 0; i < px.length; i += 4) {
    const diff = (px[i] - soft[i]) * 0.24 + (px[i + 1] - soft[i + 1]) * 0.65 + (px[i + 2] - soft[i + 2]) * 0.11;
    const add = Math.max(-27, Math.min(27, diff)) * amount;
    px[i] += add;
    px[i + 1] += add;
    px[i + 2] += add;
  }
  c.putImageData(frame, 0, 0);
}

/** Edge blur away from the focus point, and a bloom on the bright parts. */
function softPass(c: Ctx, d: Depth, w: number, h: number): void {
  if (!d.blur && !d.glow) return;
  if (d.blur) {
    const long = Math.ceil(172 - d.blur * 1.1);
    const little = makeCanvas(w >= h ? long : (long * w) / h, w >= h ? (long * h) / w : long);
    const q = little.getContext("2d")!;
    q.imageSmoothingQuality = "high";
    q.drawImage(c.canvas, 0, 0, little.width, little.height);
    q.globalCompositeOperation = "destination-in";
    const x = (little.width * d.focusX) / 100;
    const y = (little.height * d.focusY) / 100;
    const k = d.radius / 100;
    const g = q.createRadialGradient(x, y, Math.min(little.width, little.height) * 0.17 * k, x, y, Math.max(little.width, little.height) * 0.66 * k);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.35, `rgba(0,0,0,${d.blur * 0.0025})`);
    g.addColorStop(1, `rgba(0,0,0,${d.blur * 0.01})`);
    q.fillStyle = g;
    q.fillRect(0, 0, little.width, little.height);
    c.save();
    c.imageSmoothingQuality = "high";
    c.drawImage(little, 0, 0, w, h);
    c.restore();
  }
  if (d.glow) {
    const l = makeCanvas(w >= h ? 74 : (74 * w) / h, w >= h ? (74 * h) / w : 74);
    const a = l.getContext("2d")!;
    a.imageSmoothingQuality = "high";
    a.drawImage(c.canvas, 0, 0, l.width, l.height);
    const m = a.getImageData(0, 0, l.width, l.height);
    const v = m.data;
    for (let i = 0; i < v.length; i += 4) {
      const scale = Math.max(0, (Math.max(v[i], v[i + 1], v[i + 2]) - 90) / 165);
      v[i] *= scale;
      v[i + 1] *= scale;
      v[i + 2] *= scale;
    }
    a.putImageData(m, 0, 0);
    c.save();
    c.globalAlpha = d.glow / 145;
    c.globalCompositeOperation = "screen";
    c.imageSmoothingQuality = "high";
    c.drawImage(l, 0, 0, w, h);
    c.restore();
  }
}

/** A pale band along the horizon and a warm light on the focus point. */
function lightPass(c: Ctx, d: Depth, w: number, h: number): void {
  if (!d.mist && !d.spot) return;
  const x = (w * d.focusX) / 100;
  const y = (h * d.focusY) / 100;
  const k = d.radius / 100;
  c.save();
  if (d.mist) {
    const range = h * 0.23 * k;
    const g = c.createLinearGradient(0, y - range, 0, y + range);
    g.addColorStop(0, "rgba(228,241,247,0)");
    g.addColorStop(0.52, `rgba(228,241,247,${d.mist * 0.006})`);
    g.addColorStop(1, "rgba(228,241,247,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  if (d.spot) {
    const g = c.createRadialGradient(x, y, 0, x, y, Math.min(w, h) * 0.65 * k);
    g.addColorStop(0, `rgba(255,241,212,${d.spot * 0.006})`);
    g.addColorStop(0.57, `rgba(255,246,230,${d.spot * 0.0021})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.globalCompositeOperation = "screen";
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  c.restore();
}

/** Film grain from a fixed seed, so a cover exports the same every time. */
function grainPass(c: Ctx, d: Depth, w: number, h: number): void {
  if (!d.grain) return;
  const im = c.getImageData(0, 0, w, h);
  const px = im.data;
  let seed = 1709;
  for (let i = 0; i < px.length; i += 4) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const val = (seed / 4294967296 - 0.5) * d.grain * 0.45;
    px[i] += val;
    px[i + 1] += val;
    px[i + 2] += val;
  }
  c.putImageData(im, 0, 0);
}

function gradePass(c: Ctx, g: Grade, w: number, h: number): void {
  if (gradeIsNeutral(g)) return;
  const im = c.getImageData(0, 0, w, h);
  gradePixels(im.data, g);
  c.putImageData(im, 0, 0);
}

function paintStage(cover: Cover, env: Env, w: number, h: number): HTMLCanvasElement {
  const cv = makeCanvas(w, h);
  const c = cv.getContext("2d", { willReadFrequently: true })!;
  drawBase(c, cover, env, w, h);
  gradePass(c, cover.grade, w, h);
  detailPass(c, cover.depth, w, h);
  softPass(c, cover.depth, w, h);
  lightPass(c, cover.depth, w, h);
  grainPass(c, cover.depth, w, h);
  return cv;
}

/** The graded picture for a cover at a pixel size, from the cache when nothing that shapes it has changed. */
export function photoStage(cover: Cover, env: Env, w: number, h: number, cache = true): HTMLCanvasElement {
  if (!cache) return paintStage(cover, env, w, h);
  const d = cover.depth;
  const pic = cover.photo.asset ? env.images.get(cover.photo.asset) : null;
  const key = JSON.stringify([cover.photo, !!pic, cover.grade, d.detail, d.blur, d.glow, d.mist, d.spot, d.grain, d.radius, d.focusX, d.focusY]);
  const slot = `${cover.id}@${w}x${h}`;
  const hit = env.stages.get(slot);
  if (hit && hit.key === key) return hit.canvas;
  const canvas = paintStage(cover, env, w, h);
  if (env.stages.size > 60) env.stages.clear();
  env.stages.set(slot, { key, canvas });
  return canvas;
}

/** Vignette, bottom shade and top shade, in design pixels. They carry the words, so they belong to the overlay too. */
function shade(c: Ctx, cover: Cover): void {
  const { w, h, depth: d } = cover;
  const wide = w >= h;
  const unit = Math.max(w, h) / 1280;
  const k = d.radius / 100;
  if (d.vignette) {
    c.save();
    c.translate((w * d.focusX) / 100, (h * d.focusY) / 100);
    c.scale(wide ? 1.45 : 1, wide ? 1 : 1.45);
    const v = c.createRadialGradient(0, 0, 95 * unit * k, 0, 0, 586 * unit * k);
    v.addColorStop(0, "rgba(4,10,18,0)");
    v.addColorStop(0.48, `rgba(4,10,18,${d.vignette * 0.0028})`);
    v.addColorStop(1, `rgba(4,10,18,${d.vignette * 0.01})`);
    c.fillStyle = v;
    c.fillRect(-w * 2, -h * 2, w * 4, h * 4);
    c.restore();
  }
  if (d.bottom) {
    const span = h * (wide ? 0.467 : 0.3);
    const g = c.createLinearGradient(0, h, 0, h - span);
    g.addColorStop(0, `rgba(0,10,22,${d.bottom / 100})`);
    g.addColorStop(1, "rgba(0,10,22,0)");
    c.fillStyle = g;
    c.fillRect(0, h - span, w, span);
  }
  if (d.top) {
    const span = h * (wide ? 0.45 : 0.41);
    const t = d.top / 100;
    const g = c.createLinearGradient(0, 0, 0, span);
    g.addColorStop(0, `rgba(3,12,26,${Math.min(1, 0.5 * t)})`);
    g.addColorStop(0.48, `rgba(4,14,26,${Math.min(1, 0.22 * t)})`);
    g.addColorStop(1, "rgba(0,12,24,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, w, span + 1);
  }
}

function setShadow(c: Ctx, s: Shadow | null, f: number): void {
  if (!s || !s.opacity) {
    c.shadowColor = "transparent";
    c.shadowBlur = 0;
    c.shadowOffsetX = 0;
    c.shadowOffsetY = 0;
    return;
  }
  // Canvas shadows ignore the transform, so the export scale goes in by hand.
  c.shadowColor = rgba(s.color, s.opacity / 100);
  c.shadowBlur = s.blur * f;
  c.shadowOffsetX = s.dx * f;
  c.shadowOffsetY = s.dy * f;
}

function place(c: Ctx, l: Layer, cx: number, cy: number): void {
  c.translate(cx, cy);
  c.rotate((l.rotation * Math.PI) / 180);
  c.globalAlpha = l.opacity / 100;
  c.globalCompositeOperation = l.blend;
}

function drawText(c: Ctx, l: TextLayer, f: number): Box {
  c.font = `${l.size}px ${familyOf(l.font)}${FALLBACK}`;
  c.letterSpacing = `${l.tracking}px`;
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  const lines = (l.upper ? l.text.toUpperCase() : l.text).split("\n");
  // Letter spacing trails the last glyph; leave it out of the width so centred text is centred.
  const widths = lines.map((t) => (t ? Math.max(0, c.measureText(t).width - l.tracking) : 0));
  const m = c.measureText(lines.join("") || "M");
  const asc = Math.max(m.actualBoundingBoxAscent, c.measureText("H").actualBoundingBoxAscent);
  const desc = Math.max(0, m.actualBoundingBoxDescent);
  const lead = (l.size * l.leading) / 100;
  const bw = Math.max(1, ...widths);
  const bh = (lines.length - 1) * lead + asc + desc;
  const fit = l.maxWidth > 0 ? Math.min(1, l.maxWidth / bw) : 1;
  const w = bw * fit;
  const h = bh * fit;
  const cx = l.align === "left" ? l.x + w / 2 : l.align === "right" ? l.x - w / 2 : l.x;
  const box: Box = { id: l.id, cx, cy: l.y, w, h, rotation: l.rotation };
  if (!l.text.trim()) return box;
  place(c, l, cx, l.y);
  if (l.backdrop.opacity) {
    const p = l.backdrop.pad;
    c.save();
    c.globalAlpha *= l.backdrop.opacity / 100;
    c.fillStyle = l.backdrop.color;
    c.beginPath();
    c.roundRect(-w / 2 - p, -h / 2 - p * 0.6, w + p * 2, h + p * 1.2, l.backdrop.radius);
    c.fill();
    c.restore();
  }
  if (l.slant) c.transform(1, 0, -Math.tan((l.slant * Math.PI) / 180), 1, 0, 0);
  c.scale(fit, fit);
  const factor = l.align === "center" ? 0.5 : l.align === "left" ? 0 : 1;
  const at = lines.map((_, i) => [-bw / 2 + (bw - widths[i]) * factor, -bh / 2 + asc + i * lead] as const);
  const each = (fn: (text: string, x: number, y: number) => void) => lines.forEach((t, i) => t && fn(t, at[i][0], at[i][1]));
  if (l.extrude.depth) {
    c.fillStyle = l.extrude.color;
    const depth = Math.min(l.extrude.depth, l.size * 0.18);
    for (let d = Math.ceil(depth); d >= 1; d--) {
      const dz = Math.min(depth, d) / fit;
      each((t, x, y) => c.fillText(t, x - dz * 0.38, y + dz));
    }
  }
  let ink: string | CanvasGradient = l.fill;
  if (l.gradient.on) {
    const g = l.gradient.dir;
    ink = c.createLinearGradient(g === "vertical" ? 0 : -bw / 2, g === "horizontal" ? 0 : -bh / 2, g === "vertical" ? 0 : bw / 2, g === "horizontal" ? 0 : bh / 2);
    ink.addColorStop(0, l.fill);
    ink.addColorStop(1, l.gradient.to);
  }
  setShadow(c, l.shadow, f);
  if (l.stroke.width) {
    c.strokeStyle = l.stroke.color;
    c.lineWidth = (l.stroke.width * 2) / fit;
    c.lineJoin = "round";
    each((t, x, y) => c.strokeText(t, x, y));
    setShadow(c, null, f);
  }
  c.fillStyle = ink;
  each((t, x, y) => c.fillText(t, x, y));
  return box;
}

function drawBadge(c: Ctx, l: BadgeLayer, f: number): Box {
  const h = l.size;
  // Fit the glyphs themselves to 62 % of the plate, so every face sits the same.
  c.font = `100px ${familyOf(l.font)}${FALLBACK}`;
  c.letterSpacing = "4px";
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  const text = l.text.trim() || " ";
  const m = c.measureText(text);
  const gh = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent || 70;
  const k = (h * 0.62) / gh;
  const tw = Math.max(0, m.width - 4) * k;
  const w = Math.max(h * 1.15, tw + h * 0.62);
  const box: Box = { id: l.id, cx: l.x, cy: l.y, w, h, rotation: l.rotation };
  place(c, l, l.x, l.y);
  if (!l.clear) {
    setShadow(c, l.shadow, f);
    c.fillStyle = l.paper;
    c.beginPath();
    c.roundRect(-w / 2, -h / 2, w, h, ((h / 2) * l.radius) / 100);
    c.fill();
    setShadow(c, null, f);
    if (l.outline.width) {
      c.strokeStyle = l.outline.color;
      c.lineWidth = l.outline.width;
      c.stroke();
    }
  }
  c.translate(-tw / 2, ((m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2) * k);
  c.scale(k, k);
  if (l.clear) {
    setShadow(c, l.shadow, f);
    if (l.outline.width) {
      c.strokeStyle = l.outline.color;
      c.lineWidth = (l.outline.width * 2) / k;
      c.lineJoin = "round";
      c.strokeText(text, 0, 0);
      setShadow(c, null, f);
    }
  }
  c.fillStyle = l.ink;
  c.fillText(text, 0, 0);
  return box;
}

function drawImage(c: Ctx, l: ImageLayer, f: number, env: Env): Box {
  const im = env.images.get(l.asset);
  const w = l.size;
  const h = im ? (w * im.height) / im.width : w * 0.6;
  const box: Box = { id: l.id, cx: l.x, cy: l.y, w, h, rotation: l.rotation };
  if (!im) return box;
  place(c, l, l.x, l.y);
  const r = (Math.min(w, h) * l.radius) / 100;
  const path = new Path2D();
  path.roundRect(-w / 2, -h / 2, w, h, r);
  setShadow(c, l.shadow, f);
  c.imageSmoothingQuality = "high";
  if (r || l.flipH || l.flipV) {
    // Clip on a canvas of its own so the shadow follows the rounded shape.
    const m = makeCanvas(Math.min(5000, Math.ceil(w * f)), Math.min(5000, Math.ceil(h * f)));
    const z = m.getContext("2d")!;
    z.imageSmoothingQuality = "high";
    z.scale(m.width / w, m.height / h);
    z.translate(w / 2, h / 2);
    z.clip(path);
    z.scale(l.flipH ? -1 : 1, l.flipV ? -1 : 1);
    z.drawImage(im, -w / 2, -h / 2, w, h);
    c.drawImage(m, -w / 2, -h / 2, w, h);
  } else c.drawImage(im, -w / 2, -h / 2, w, h);
  if (l.border.width) {
    setShadow(c, null, f);
    c.lineWidth = l.border.width;
    c.strokeStyle = l.border.color;
    c.stroke(path);
  }
  return box;
}

function drawShape(c: Ctx, l: ShapeLayer, f: number): Box {
  const { w, h } = l;
  const line = l.shape === "line" || l.shape === "arrow";
  const sw = Math.max(line ? 1 : 0, l.stroke.width);
  const box: Box = { id: l.id, cx: l.x, cy: l.y, w, h: line ? Math.max(sw * (l.shape === "arrow" ? 3.4 : 1), 18) : h, rotation: l.rotation };
  place(c, l, l.x, l.y);
  setShadow(c, l.shadow, f);
  if (line) {
    const head = l.shape === "arrow" ? sw * 3.4 : 0;
    c.strokeStyle = l.stroke.color;
    c.fillStyle = l.stroke.color;
    c.lineWidth = sw;
    c.lineCap = l.shape === "arrow" ? "butt" : "round";
    c.beginPath();
    c.moveTo(-w / 2, 0);
    c.lineTo(w / 2 - head * 0.8, 0);
    c.stroke();
    if (head) {
      c.beginPath();
      c.moveTo(w / 2, 0);
      c.lineTo(w / 2 - head, -head / 2);
      c.lineTo(w / 2 - head, head / 2);
      c.closePath();
      c.fill();
    }
    return box;
  }
  c.beginPath();
  if (l.shape === "rect") c.roundRect(-w / 2, -h / 2, w, h, (Math.min(w, h) * l.radius) / 100);
  else if (l.shape === "ellipse") c.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (l.shape === "triangle") {
    c.moveTo(0, -h / 2);
    c.lineTo(w / 2, h / 2);
    c.lineTo(-w / 2, h / 2);
    c.closePath();
  } else {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 0.42 : 1;
      const x = (Math.cos(a) * r * w) / 2;
      const y = (Math.sin(a) * r * h) / 2;
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.closePath();
  }
  if (l.fillOpacity) {
    c.save();
    c.globalAlpha *= l.fillOpacity / 100;
    c.fillStyle = l.fill;
    c.fill();
    c.restore();
    if (sw) setShadow(c, null, f);
  }
  if (sw) {
    c.strokeStyle = l.stroke.color;
    c.lineWidth = sw;
    c.lineJoin = "round";
    c.stroke();
  }
  return box;
}

function drawLayer(c: Ctx, l: Layer, f: number, env: Env): Box {
  c.save();
  try {
    if (l.kind === "text") return drawText(c, l, f);
    if (l.kind === "badge") return drawBadge(c, l, f);
    if (l.kind === "image") return drawImage(c, l, f, env);
    return drawShape(c, l, f);
  } finally {
    c.restore();
  }
}

/**
 * Paint a cover. `scale` multiplies the design size (1 = the editor, 3 = 4K from a 1280×720 cover, 0.25 = a strip
 * tile). Returns the boxes of the visible layers, bottom first.
 */
export function renderCover(canvas: HTMLCanvasElement, cover: Cover, env: Env, opts: { scale?: number; mode?: RenderMode; cache?: boolean } = {}): Box[] {
  const f = opts.scale ?? 1;
  const mode = opts.mode ?? "full";
  const W = Math.round(cover.w * f);
  const H = Math.round(cover.h * f);
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const c = canvas.getContext("2d")!;
  c.clearRect(0, 0, W, H);
  if (mode === "original") {
    drawBase(c, cover, env, W, H);
    return [];
  }
  if (mode !== "overlay") c.drawImage(photoStage(cover, env, W, H, opts.cache ?? f <= 1), 0, 0);
  const boxes: Box[] = [];
  c.save();
  c.scale(W / cover.w, H / cover.h);
  shade(c, cover);
  if (mode !== "photo")
    for (const l of cover.layers) {
      if (!l.visible) continue;
      boxes.push(drawLayer(c, l, f, env));
    }
  c.restore();
  return boxes;
}

/** A small tile of the cover's crop under one look at full strength, for the look browser. */
export function lookTile(canvas: HTMLCanvasElement, cover: Cover, env: Env, look: string, long = 168): void {
  const k = long / Math.max(cover.w, cover.h);
  const w = Math.round(cover.w * k);
  const h = Math.round(cover.h * k);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const c = canvas.getContext("2d", { willReadFrequently: true })!;
  drawBase(c, cover, env, w, h);
  gradePass(c, { ...defaultGrade(), look }, w, h);
}
