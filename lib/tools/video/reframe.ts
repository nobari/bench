/**
 * The export frame and the window into the footage. A frame narrower than the recording — 9:16 cut from 16:9 — shows
 * a window of it: where the window sits in each clip and how far in it is can be set and moved over time (the
 * clip's reframe keys), and the layout says whether the window alone fills the frame, the whole picture sits in it
 * over a blurred copy, or the two share it. Pure maths on fractions and pixels; the engine draws from it.
 */

import { layoutSettings, MAX_REFRAME_ZOOM, type Clip, type ExportSettings, type Frame, type Layout, type Punch, type ReframeKey, type Transform, FRAME_ASPECT } from "./project";

/** Even pixel counts, as encoders want. */
export const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** The frame's width over its height: the recording's own for the source frame. */
export const frameAspect = (frame: Frame | undefined, srcW: number, srcH: number) => (frame && frame !== "source" ? FRAME_ASPECT[frame] : srcW / srcH);

/**
 * The export's size in pixels. The source frame scales the recording to the chosen height. The other frames name
 * their short side — 1080 is 1080×1920 at 9:16 — and "source" keeps the window's own pixels: the recording's full
 * height when the frame is narrower than it, its full width when wider. `maxHeight` caps the result (a preview).
 */
export function outputSize(srcW: number, srcH: number, s: Pick<ExportSettings, "resolution" | "frame">, maxHeight?: number): { width: number; height: number } {
  const frame = s.frame ?? "source";
  const srcAspect = srcW / srcH;
  const aspect = frameAspect(frame, srcW, srcH);
  let h: number;
  if (frame === "source") h = s.resolution === "source" ? srcH : s.resolution;
  else if (s.resolution === "source") h = aspect <= srcAspect ? srcH : srcW / aspect;
  else h = aspect < 1 ? s.resolution / aspect : s.resolution;
  if (maxHeight) h = Math.min(h, maxHeight);
  return { width: even(h * aspect), height: even(h) };
}

/** "1080×1920" for the summary lines. */
export const sizeText = (size: { width: number; height: number }) => `${size.width}×${size.height}`;

export const DEFAULT_KEY: ReframeKey = { t: 0, cx: 0.5, cy: 0.5, zoom: 1 };

/**
 * The window's centre and zoom at a source instant: a smooth curve through the keys (a cubic in time between each
 * pair, its slope at a key set by the keys either side, so the window glides through a key without stopping), at
 * rest at the first and the last key, held beyond them; a held key keeps its window up to the next, and on a key's
 * own instant the key itself. Zoom moves in log space, so zooming in and out feels even. Two keys ease as before.
 */
export function reframeAt(keys: ReframeKey[] | undefined, t: number): ReframeKey {
  if (!keys?.length) return DEFAULT_KEY;
  const sorted = keys.length > 1 ? [...keys].sort((a, b) => a.t - b.t) : keys;
  if (t <= sorted[0].t) return sorted[0];
  const last = sorted[sorted.length - 1];
  if (t >= last.t) return last;
  let i = 1;
  while (sorted[i].t < t) i++;
  const a = sorted[i - 1], b = sorted[i];
  if (b.t - t <= 1e-9) return b;
  if (a.hold) return { t, cx: a.cx, cy: a.cy, zoom: a.zoom };
  const dt = b.t - a.t;
  const u = dt > 0 ? (t - a.t) / dt : 1;
  const h00 = 2 * u * u * u - 3 * u * u + 1, h10 = u * u * u - 2 * u * u + u, h01 = -2 * u * u * u + 3 * u * u, h11 = u * u * u - u * u;
  const blend = (read: (k: ReframeKey) => number) => {
    const p1 = read(a), p2 = read(b);
    const m1 = tangentAt(sorted, i - 1, read), m2 = tangentAt(sorted, i, read);
    return h00 * p1 + h10 * dt * m1 + h01 * p2 + h11 * dt * m2;
  };
  const cx = Math.min(1, Math.max(0, blend((k) => k.cx)));
  const cy = Math.min(1, Math.max(0, blend((k) => k.cy)));
  const zoom = Math.min(MAX_REFRAME_ZOOM, Math.max(1, Math.exp(blend((k) => Math.log(Math.max(1, k.zoom || 1))))));
  return { t, cx, cy, zoom };
}

/** The slope through a key: the secant between its neighbours, zero at the ends, beside a hold, or where the key is a local extreme (so the curve never overshoots it). */
function tangentAt(sorted: ReframeKey[], i: number, read: (k: ReframeKey) => number): number {
  if (i <= 0 || i >= sorted.length - 1) return 0;
  const p = sorted[i - 1], k = sorted[i], n = sorted[i + 1];
  if (p.hold || k.hold || n.hold) return 0;
  const left = (read(k) - read(p)) / Math.max(1e-6, k.t - p.t), right = (read(n) - read(k)) / Math.max(1e-6, n.t - k.t);
  if (left * right <= 0) return 0;
  return (read(n) - read(p)) / Math.max(1e-6, n.t - p.t);
}

/**
 * The crop a frame of this shape shows: a window of the clip's cropped picture with the frame's aspect, centred where
 * the key says and `zoom` times smaller than the largest window that fits, kept inside the picture. A quarter turn
 * swaps the window's sides, since the crop is taken before the rotation. A punch (a zoom on the timeline) then takes
 * a window `punch.zoom` times smaller again inside that one, on the punch's centre, kept inside it. Fractions of the
 * source frame, as the grader takes them.
 */
export function windowCrop(base: Transform["crop"], key: ReframeKey, outAspect: number, srcW: number, srcH: number, quarter: boolean, punch?: Punch | null): Transform["crop"] {
  const want = quarter ? 1 / outAspect : outAspect;
  const baseAspect = (srcW * base.w) / (srcH * base.h);
  let w = 1, h = 1;
  if (want < baseAspect) w = want / baseAspect;
  else h = baseAspect / want;
  const z = Math.min(MAX_REFRAME_ZOOM, Math.max(1, key.zoom || 1));
  w /= z;
  h /= z;
  const cx = Math.min(1 - w / 2, Math.max(w / 2, key.cx)), cy = Math.min(1 - h / 2, Math.max(h / 2, key.cy));
  const c = { x: base.x + base.w * (cx - w / 2), y: base.y + base.h * (cy - h / 2), w: base.w * w, h: base.h * h };
  if (!punch || !(punch.zoom > 1)) return c;
  const pz = Math.min(MAX_REFRAME_ZOOM, punch.zoom);
  const pw = c.w / pz, ph = c.h / pz;
  const tx = base.x + base.w * punch.cx, ty = base.y + base.h * punch.cy;
  return { x: Math.min(c.x + c.w - pw, Math.max(c.x, tx - pw / 2)), y: Math.min(c.y + c.h - ph, Math.max(c.y, ty - ph / 2)), w: pw, h: ph };
}

/** Whether a frame of this shape shows a window of the clip rather than its whole (cropped) picture. */
export const framed = (frame: Frame | undefined) => !!frame && frame !== "source";

/**
 * The clip's transform at a source instant for a frame of this shape: its own when the frame is the recording's own
 * shape and nothing is pushed into it. The reframe window keys shape ONLY a non-source frame (a short, or a vertical,
 * square or portrait export), so a clip's window never crops the landscape ("source") export — there only a punch (a
 * timeline zoom) narrows the picture. For a non-source frame the window crop (with the punch's window inside it) replaces the crop.
 */
export function transformAt(clip: Pick<Clip, "transform" | "reframe">, sourceT: number, frame: Frame | undefined, outAspect: number, srcW: number, srcH: number, punch?: Punch | null): Transform {
  const useWindow = framed(frame);
  if (!useWindow && !punch) return clip.transform;
  const key = useWindow ? reframeAt(clip.reframe?.keys, sourceT) : DEFAULT_KEY;
  const quarter = clip.transform.rotate % 2 === 1;
  return { ...clip.transform, crop: windowCrop(clip.transform.crop, key, outAspect, srcW, srcH, quarter, punch) };
}

/** The clip's whole (cropped) picture's width over its height in pixels, after its quarter turns. */
export function pictureAspect(transform: Transform, srcW: number, srcH: number): number {
  const a = (srcW * transform.crop.w) / (srcH * transform.crop.h);
  return transform.rotate % 2 === 1 ? 1 / a : a;
}

/** One region of the frame and what goes in it: the reframed window, the whole picture fitted, or a bar drawn from the whole picture's edge. */
export interface Pane {
  x: number;
  y: number;
  w: number;
  h: number;
  source: "window" | "whole" | "bar";
  /** Blur radius in pixels and how dark it goes, for a blurred backdrop. */
  blur?: number;
  dim?: number;
  /** A "bar": the strip of the fitted whole picture it draws from (fractions of the picture's height), and how it fills. */
  from?: { y: number; h: number };
  mode?: "stretch" | "mirror";
}

/**
 * How a frame of this size is filled for a layout, as panes in drawing order. Fill: the window. Fit: the whole
 * picture fitted to the frame's width (or height, when it is the taller), over the window blurred and dimmed when the
 * background is blur. Stack: the whole picture along the top or bottom edge and the window in the rest; when nothing
 * is left over it falls back to fit.
 */
export function framePanes(layout: Layout | null | undefined, outW: number, outH: number, picAspect: number): Pane[] {
  const l = layoutSettings(layout);
  const full: Pane = { x: 0, y: 0, w: outW, h: outH, source: "window" };
  if (l.kind === "fill") return [full];
  const baseW = picAspect >= outW / outH ? outW : outH * picAspect, baseH = baseW / picAspect;
  if (l.kind === "stack") {
    const rest0 = outH - baseH;
    if (rest0 >= 2) {
      const wideTop = l.wideAt === "top";
      return [
        { x: 0, y: wideTop ? baseH : 0, w: outW, h: rest0, source: "window" },
        { x: (outW - baseW) / 2, y: wideTop ? 0 : rest0, w: baseW, h: baseH, source: "whole" },
      ];
    }
  }
  // Fit (and stack with nothing left over): the whole picture, zoomed by `scale` from the whole-of-it (biggest bars)
  // up to the scale that fills the frame (no bars). When no bars are left, the plain window fills — cheaper and, with
  // no reframe keys, the same centred crop the zoom was heading towards.
  const fillScale = outH / baseH;
  const scale = Math.min(fillScale, Math.max(1, l.scale ?? 1));
  const fitW = baseW * scale, fitH = baseH * scale;
  const rest = Math.max(0, outH - fitH);
  if (rest < 2) return [full];
  const picX = (outW - fitW) / 2;
  const topH = rest * Math.min(1, Math.max(0, l.position));
  const botH = rest - topH;
  const panes: Pane[] = [];
  if (l.background === "blur") panes.push({ ...full, blur: l.blur * outW, dim: l.dim });
  panes.push({ x: picX, y: topH, w: fitW, h: fitH, source: "whole" });
  if (l.background === "edge" || l.background === "mirror") {
    const mode = l.background === "mirror" ? "mirror" : "stretch";
    const depth = (barH: number) => (mode === "mirror" ? Math.min(1, barH / fitH) : Math.min(0.18, Math.max(0.04, barH / fitH)));
    if (topH >= 1) panes.push({ x: picX, y: 0, w: fitW, h: topH, source: "bar", mode, from: { y: 0, h: depth(topH) } });
    if (botH >= 1) panes.push({ x: picX, y: topH + fitH, w: fitW, h: botH, source: "bar", mode, from: { y: 1 - depth(botH), h: depth(botH) } });
  }
  return panes;
}

/** The plain colour behind the panes: nothing when the window fills the frame or the backdrop is the blurred window. */
export function layoutBackdrop(layout: Layout | null | undefined): string | null {
  const l = layoutSettings(layout);
  if (l.kind === "fill" || (l.kind === "fit" && l.background === "blur")) return null;
  return l.background === "colour" ? l.colour : "#000000";
}
