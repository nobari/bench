/**
 * Thumbnail Studio model: a project is a list of covers; a cover is a photo (or a gradient backdrop), a colour
 * grade, depth and light, and a stack of layers (text, badge, image, shape). Everything is plain JSON so a project
 * saves to a file, autosaves, and undoes by keeping the previous object. Pure and framework-free.
 */
import { defaultGrade, lookById, LOOKS, TONE_CONTROLS, type Grade } from "./looks";

export interface Format {
  id: string;
  name: string;
  hint: string;
  w: number;
  h: number;
}

/** Design sizes. Exports multiply them (1280×720 × 3 = 4K). */
export const FORMATS: readonly Format[] = [
  { id: "youtube", name: "YouTube 16:9", hint: "Video thumbnail", w: 1280, h: 720 },
  { id: "shorts", name: "Shorts 9:16", hint: "Shorts, Reels, TikTok cover", w: 720, h: 1280 },
  { id: "square", name: "Square 1:1", hint: "Instagram post, podcast cover", w: 1080, h: 1080 },
  { id: "portrait", name: "Portrait 4:5", hint: "Instagram feed", w: 1080, h: 1350 },
  { id: "link", name: "Link card 1.91:1", hint: "Open Graph, X, LinkedIn", w: 1200, h: 630 },
];
export const MIN_SIDE = 200;
export const MAX_SIDE = 4000;
export const MAX_LAYERS = 48;
export const MAX_COVERS = 24;

export interface Shadow {
  color: string;
  /** 0–100. */
  opacity: number;
  blur: number;
  /** Offset in design pixels; a glow is a bright colour with no offset. */
  dx: number;
  dy: number;
}

export type Blend = "source-over" | "screen" | "multiply" | "overlay" | "soft-light" | "lighten" | "darken";
export const BLENDS: readonly (readonly [Blend, string])[] = [
  ["source-over", "Normal"],
  ["screen", "Screen"],
  ["multiply", "Multiply"],
  ["overlay", "Overlay"],
  ["soft-light", "Soft light"],
  ["lighten", "Lighten"],
  ["darken", "Darken"],
];

interface LayerBase {
  id: string;
  visible: boolean;
  locked: boolean;
  /** Text: the anchor the alignment hangs from. Everything else: the centre. Design pixels. */
  x: number;
  y: number;
  rotation: number;
  opacity: number;
  blend: Blend;
  shadow: Shadow;
}

export type Align = "left" | "center" | "right";

export interface TextLayer extends LayerBase {
  kind: "text";
  /** What a template or the headline ideas address. */
  role: "headline" | "subtitle" | "";
  text: string;
  /** A bundled font id, or `custom:<asset id>`. */
  font: string;
  size: number;
  tracking: number;
  /** Line height, percent of the size. */
  leading: number;
  align: Align;
  upper: boolean;
  /** Lines wider than this shrink to fit; 0 turns fitting off. */
  maxWidth: number;
  /** Forward lean in degrees. */
  slant: number;
  fill: string;
  gradient: { on: boolean; to: string; dir: "vertical" | "horizontal" | "diagonal" };
  stroke: { color: string; width: number };
  /** A solid 3D edge below and to the left of the letters. */
  extrude: { color: string; depth: number };
  backdrop: { color: string; opacity: number; pad: number; radius: number };
}

export interface BadgeLayer extends LayerBase {
  kind: "badge";
  text: string;
  font: string;
  /** The badge's height. */
  size: number;
  ink: string;
  paper: string;
  /** No plate behind the letters. */
  clear: boolean;
  /** Corner radius, percent of half the height. */
  radius: number;
  outline: { color: string; width: number };
}

export interface ImageLayer extends LayerBase {
  kind: "image";
  asset: string;
  /** Width in design pixels; the height follows the picture. */
  size: number;
  /** Corner radius, percent of the shorter side (50 = circle on a square). */
  radius: number;
  border: { color: string; width: number };
  flipH: boolean;
  flipV: boolean;
}

export type ShapeKind = "rect" | "ellipse" | "line" | "arrow" | "triangle" | "star";
export const SHAPES: readonly (readonly [ShapeKind, string])[] = [
  ["rect", "Rectangle"],
  ["ellipse", "Ellipse"],
  ["line", "Line"],
  ["arrow", "Arrow"],
  ["triangle", "Triangle"],
  ["star", "Star"],
];

export interface ShapeLayer extends LayerBase {
  kind: "shape";
  shape: ShapeKind;
  w: number;
  h: number;
  fill: string;
  /** 0 leaves only the outline. */
  fillOpacity: number;
  stroke: { color: string; width: number };
  radius: number;
}

export type Layer = TextLayer | BadgeLayer | ImageLayer | ShapeLayer;

export interface Backdrop {
  top: string;
  mid: string;
  bottom: string;
  /** Where the middle colour sits, 0–100 from the top. */
  horizon: number;
}

export interface Photo {
  /** An image asset id; null shows the gradient backdrop. */
  asset: string | null;
  backdrop: Backdrop;
  /** 100–400 percent of the size that just covers the frame. */
  zoom: number;
  /** −100…100: which part of the overflow shows. */
  x: number;
  y: number;
  flip: boolean;
}

export interface Depth {
  vignette: number;
  blur: number;
  glow: number;
  grain: number;
  /** Shade behind a headline at the top, and at the bottom. */
  top: number;
  bottom: number;
  spot: number;
  /** 30–170 percent: how wide the focus area is. */
  radius: number;
  detail: number;
  mist: number;
  focusX: number;
  focusY: number;
}

export interface Cover {
  id: string;
  name: string;
  w: number;
  h: number;
  photo: Photo;
  grade: Grade;
  depth: Depth;
  layers: Layer[];
}

export interface Project {
  covers: Cover[];
  /** The cover being edited. */
  current: string;
}

export const DEPTH_CONTROLS: readonly { key: keyof Depth; label: string; min: number; max: number }[] = [
  { key: "vignette", label: "Vignette", min: 0, max: 85 },
  { key: "blur", label: "Edge blur", min: 0, max: 100 },
  { key: "glow", label: "Glow", min: 0, max: 100 },
  { key: "grain", label: "Film grain", min: 0, max: 100 },
  { key: "top", label: "Top shade", min: 0, max: 160 },
  { key: "bottom", label: "Bottom shade", min: 0, max: 100 },
  { key: "spot", label: "Centre light", min: 0, max: 100 },
  { key: "radius", label: "Focus radius", min: 30, max: 170 },
  { key: "detail", label: "Detail", min: 0, max: 100 },
  { key: "mist", label: "Horizon mist", min: 0, max: 100 },
];

export function defaultDepth(): Depth {
  return { vignette: 0, blur: 0, glow: 0, grain: 0, top: 0, bottom: 0, spot: 0, radius: 100, detail: 0, mist: 0, focusX: 50, focusY: 53 };
}

/** Depth presets: a name, what it does, and the values it sets on top of a clean slate (the focus point stays). */
export const DEPTH_SETS: readonly (readonly [string, string, Partial<Depth>])[] = [
  ["Clean", "No added shading or lens effects.", {}],
  ["Headline shade", "A soft dark band behind a headline at the top.", { top: 100 }],
  ["Road focus", "Soft edges and a brighter centre lead the eye into the picture.", { vignette: 44, blur: 36, detail: 40, spot: 23, radius: 79, bottom: 16, top: 100 }],
  ["Deep frame", "A dark foreground and crisp midtones separate the subject from the skyline.", { vignette: 52, top: 126, bottom: 44, detail: 55, spot: 15, radius: 115 }],
  ["Morning mist", "Pale light along the horizon softens distant scenery.", { mist: 57, glow: 10, blur: 11, spot: 12, top: 74 }],
  ["Night glow", "Bright lights bloom against deeper edges.", { vignette: 48, glow: 54, top: 112, bottom: 23, spot: 12, detail: 20 }],
  ["Soft film", "A little grain and soft blur around the edges.", { vignette: 30, blur: 25, glow: 12, grain: 30, top: 92 }],
  ["Clear day", "Extra detail with gentle shading behind the headline.", { vignette: 16, detail: 60, top: 83, spot: 10, bottom: 8 }],
  ["Spotlight", "A small circle of light draws attention to one subject.", { vignette: 65, blur: 21, radius: 58, spot: 65, top: 115, bottom: 22 }],
  ["Wide open", "A broad light centre keeps the whole scene visible.", { radius: 145, blur: 12, spot: 18, vignette: 25, detail: 26, bottom: 18, top: 76 }],
  ["Lower third", "A deep shade along the bottom for a caption or a name.", { bottom: 78, vignette: 20 }],
];
export function depthPreset(i: number, keep: Depth): Depth {
  return { ...defaultDepth(), ...DEPTH_SETS[i][2], focusX: keep.focusX, focusY: keep.focusY };
}
export function depthPresetIndex(d: Depth): number {
  return DEPTH_SETS.findIndex((_, i) => {
    const p = depthPreset(i, d);
    return DEPTH_CONTROLS.every((c) => p[c.key] === d[c.key]);
  });
}

/** Gradient backdrops for a cover without a photo. */
export const BACKDROPS: readonly (readonly [string, Backdrop])[] = [
  ["Rain neon", { top: "#0b1030", mid: "#3a2a78", bottom: "#0a1a2c", horizon: 58 }],
  ["Sunset road", { top: "#24324f", mid: "#f0935a", bottom: "#2a2230", horizon: 56 }],
  ["Green fields", { top: "#9fd0e6", mid: "#dcefc0", bottom: "#3f7a45", horizon: 48 }],
  ["Open sky", { top: "#2f6fb5", mid: "#bfe0f2", bottom: "#56616b", horizon: 55 }],
  ["Night bridge", { top: "#050912", mid: "#1c2c4a", bottom: "#0a0d14", horizon: 52 }],
  ["Winter lights", { top: "#0f1424", mid: "#c58a3c", bottom: "#141018", horizon: 60 }],
  ["Studio grey", { top: "#3a3d44", mid: "#5a5e68", bottom: "#23252a", horizon: 50 }],
  ["Paper", { top: "#f4efe4", mid: "#ece4d2", bottom: "#d9cfba", horizon: 50 }],
  ["Coral", { top: "#ff8a6b", mid: "#ffc27a", bottom: "#c5475c", horizon: 50 }],
  ["Aurora", { top: "#07162b", mid: "#1fa88f", bottom: "#101a33", horizon: 45 }],
  ["Grape", { top: "#2b1055", mid: "#7b3fb8", bottom: "#170a2e", horizon: 50 }],
  ["Black", { top: "#000000", mid: "#0c0c0e", bottom: "#000000", horizon: 50 }],
];

export const noShadow = (): Shadow => ({ color: "#000c1a", opacity: 0, blur: 0, dx: 0, dy: 0 });
const softShadow = (opacity: number, blur: number, dy: number): Shadow => ({ color: "#000c1a", opacity, blur, dx: 0, dy });

const base = (id: string, x: number, y: number): LayerBase => ({ id, visible: true, locked: false, x, y, rotation: 0, opacity: 100, blend: "source-over", shadow: noShadow() });

export function textLayer(id: string, x: number, y: number, over: Partial<TextLayer> = {}): TextLayer {
  return {
    ...base(id, x, y),
    kind: "text",
    role: "",
    text: "YOUR TEXT",
    font: "dm-sans",
    size: 64,
    tracking: 2,
    leading: 108,
    align: "center",
    upper: false,
    maxWidth: 0,
    slant: 0,
    fill: "#fffdf5",
    gradient: { on: false, to: "#ffbf58", dir: "vertical" },
    stroke: { color: "#061721", width: 0 },
    extrude: { color: "#172b40", depth: 0 },
    backdrop: { color: "#071522", opacity: 0, pad: 14, radius: 8 },
    shadow: softShadow(57, 14, 5),
    ...over,
  };
}
export function badgeLayer(id: string, x: number, y: number, over: Partial<BadgeLayer> = {}): BadgeLayer {
  return { ...base(id, x, y), kind: "badge", text: "8K", font: "barlow-condensed", size: 82, ink: "#0a1622", paper: "#ffcd60", clear: false, radius: 18, outline: { color: "#0a1622", width: 0 }, shadow: softShadow(44, 8, 4), ...over };
}
export function imageLayer(id: string, x: number, y: number, asset: string, size: number): ImageLayer {
  return { ...base(id, x, y), kind: "image", asset, size, radius: 0, border: { color: "#fffdf5", width: 0 }, flipH: false, flipV: false };
}
export function shapeLayer(id: string, x: number, y: number, shape: ShapeKind, w: number, h: number): ShapeLayer {
  const line = shape === "line" || shape === "arrow";
  return { ...base(id, x, y), kind: "shape", shape, w, h: line ? 0 : h, fill: line ? "#fffdf5" : "#ffcd60", fillOpacity: 100, stroke: { color: "#fffdf5", width: line ? 10 : 0 }, radius: 0 };
}

/** Lettering finishes for a text layer: a name, a chip to show it, and what it sets. */
export interface Finish {
  name: string;
  chip: string;
  set: Pick<TextLayer, "fill" | "gradient" | "stroke" | "extrude" | "shadow">;
}
const finish = (name: string, fill: string, o: { to?: string; dir?: TextLayer["gradient"]["dir"]; edge?: string; stroke?: number; depthInk?: string; depth?: number; shadow?: Partial<Shadow> } = {}): Finish => ({
  name,
  chip: o.to ? `linear-gradient(${o.dir === "horizontal" ? "90deg" : o.dir === "diagonal" ? "135deg" : "180deg"},${fill},${o.to})` : fill,
  set: {
    fill,
    gradient: { on: !!o.to, to: o.to ?? "#ffbf58", dir: o.dir ?? "vertical" },
    stroke: { color: o.edge ?? "#061721", width: o.stroke ?? 0 },
    extrude: { color: o.depthInk ?? "#172b40", depth: o.depth ?? 0 },
    shadow: { ...softShadow(57, 14, 5), ...o.shadow },
  },
});
export const FINISHES: readonly Finish[] = [
  finish("Ivory", "#fffdf5"),
  finish("Road gold", "#ffcf57", { depth: 4, depthInk: "#693e0f", shadow: { opacity: 73 } }),
  finish("Vermilion", "#ff6439", { edge: "#461713", stroke: 2, depth: 5, depthInk: "#7b241b", shadow: { opacity: 82 } }),
  finish("Ocean", "#e2ffff", { to: "#52ccff", depth: 4, depthInk: "#104374", shadow: { opacity: 74 } }),
  finish("Sunset", "#ffed99", { to: "#ff7559", dir: "diagonal", depth: 6, depthInk: "#592632", shadow: { opacity: 74 } }),
  finish("Sakura", "#fff7f8", { to: "#ffaaca", shadow: { color: "#2e1020", opacity: 86, blur: 20, dy: 6 } }),
  finish("Chrome", "#fffef9", { to: "#8eacc6", depth: 6, depthInk: "#253b50", edge: "#061721", stroke: 1, shadow: { opacity: 90 } }),
  finish("Midnight", "#152f46", { edge: "#fff3dc", stroke: 3, depth: 2, depthInk: "#172737", shadow: { opacity: 54 } }),
  finish("Matcha", "#ebffbc", { to: "#a1db52", edge: "#203923", stroke: 2, shadow: { opacity: 79 } }),
  finish("Neon blue", "#e1ffff", { edge: "#17b4df", stroke: 2, shadow: { color: "#00cffe", opacity: 100, blur: 26, dy: 0 } }),
  finish("Neon pink", "#fff5fc", { edge: "#ee3694", stroke: 2, shadow: { color: "#ff1a94", opacity: 100, blur: 30, dy: 0 } }),
  finish("Deep white", "#fffdf5", { edge: "#142333", stroke: 2, depth: 8, depthInk: "#132130", shadow: { opacity: 84, blur: 16, dy: 8 } }),
  finish("Comic", "#ffe54a", { edge: "#111111", stroke: 5, depth: 7, depthInk: "#111111", shadow: { opacity: 0 } }),
  finish("Fire", "#fff1a8", { to: "#ff3d1f", edge: "#3a0b05", stroke: 2, shadow: { color: "#ff5a1f", opacity: 80, blur: 22, dy: 0 } }),
  finish("Ink", "#101418", { shadow: { opacity: 0 } }),
  finish("Sticker", "#ffffff", { edge: "#111111", stroke: 6, shadow: { opacity: 50, blur: 10, dy: 6 } }),
];

/** Badge colour pairs: name, lettering, plate. */
export const BADGE_PALETTE: readonly (readonly [string, string, string])[] = [
  ["Gold", "#0a1622", "#ffcd60"],
  ["Midnight", "#ffcd60", "#0a1622"],
  ["Ivory", "#0a1622", "#fffdf5"],
  ["Vermilion", "#ffffff", "#c83e23"],
  ["Ice", "#081723", "#88ecff"],
  ["Ink", "#ffffff", "#112d3d"],
  ["Red", "#ffffff", "#e0201b"],
  ["Lime", "#10210a", "#b6f23c"],
];
export const BADGE_TEXTS: readonly string[] = ["8K", "4K", "4K HDR", "HDR", "60 FPS", "NEW", "LIVE", "PART 1", "FULL", "ASMR", "#1", "FREE"];

/** Where a template puts the words. The fractions are of the frame; the badge takes the opposite top corner. */
export interface Template {
  id: string;
  name: string;
  align: Align;
  /** Headline anchor. */
  x: number;
  y: number;
  /** Headline size, as a fraction of the shorter side. */
  size: number;
  /** The subtitle sits this many headline sizes below (negative: above). */
  subGap: number;
  badge: [number, number];
  depth: Partial<Depth>;
}
export const TEMPLATES: readonly Template[] = [
  { id: "top-left", name: "Top left", align: "left", x: 0.042, y: 0.17, size: 0.19, subGap: 0.92, badge: [0.915, 0.115], depth: { top: 100 } },
  { id: "top-center", name: "Top centre", align: "center", x: 0.5, y: 0.17, size: 0.19, subGap: 0.92, badge: [0.915, 0.115], depth: { top: 100 } },
  { id: "top-right", name: "Top right", align: "right", x: 0.958, y: 0.17, size: 0.19, subGap: 0.92, badge: [0.085, 0.115], depth: { top: 100 } },
  { id: "center", name: "Centre", align: "center", x: 0.5, y: 0.46, size: 0.24, subGap: 0.9, badge: [0.915, 0.115], depth: { vignette: 45 } },
  { id: "bottom-left", name: "Bottom left", align: "left", x: 0.042, y: 0.72, size: 0.17, subGap: 0.94, badge: [0.085, 0.115], depth: { bottom: 80 } },
  { id: "bottom-center", name: "Bottom centre", align: "center", x: 0.5, y: 0.72, size: 0.17, subGap: 0.94, badge: [0.915, 0.115], depth: { bottom: 80 } },
  { id: "stacked", name: "Label above", align: "left", x: 0.042, y: 0.3, size: 0.21, subGap: -0.86, badge: [0.915, 0.115], depth: { top: 120 } },
];

/** Put a cover's headline, subtitle and first badge where a template says, and set the shade that carries them. */
export function applyTemplate(cover: Cover, t: Template): Cover {
  const short = Math.min(cover.w, cover.h);
  const tall = cover.h > cover.w;
  const size = Math.round(short * t.size * (tall ? 0.78 : 1));
  const y = Math.round(cover.h * (tall ? 0.1 + t.y * 0.8 : t.y));
  const x = Math.round(cover.w * t.x);
  let badgeDone = false;
  const layers = cover.layers.map((l): Layer => {
    if (l.kind === "text" && l.role === "headline") return { ...l, x, y, align: t.align, size, maxWidth: Math.round(cover.w * (t.align === "center" ? 0.92 : 0.8)), rotation: 0 };
    if (l.kind === "text" && l.role === "subtitle") return { ...l, x, y: Math.round(y + size * t.subGap * (t.subGap < 0 ? 0.8 : 0.78)), align: t.align, size: Math.round(size * 0.27), maxWidth: Math.round(cover.w * 0.9), rotation: 0 };
    if (l.kind === "badge" && !badgeDone) {
      badgeDone = true;
      const bw = l.size * 1.6;
      return { ...l, x: Math.round(Math.min(cover.w - bw / 2 - 20, Math.max(bw / 2 + 20, cover.w * t.badge[0]))), y: Math.round(cover.h * (tall ? 0.065 : t.badge[1])), rotation: 0 };
    }
    return l;
  });
  return { ...cover, layers, depth: { ...cover.depth, top: 0, bottom: 0, ...t.depth } };
}

interface Starter {
  name: string;
  headline: string;
  subtitle: string;
  look: string;
  font: string;
  template: string;
}
const STARTERS: readonly Starter[] = [
  { name: "Neon rain", headline: "NEON RAIN", subtitle: "JAPAN / TOKYO", look: "tokyo-rain", font: "saira", template: "top-center" },
  { name: "The long way", headline: "350 KM", subtitle: "COAST TO COAST", look: "golden-hour", font: "saira", template: "top-left" },
  { name: "Green roads", headline: "MATCHA ROADS", subtitle: "COUNTRY DRIVE", look: "tea-fields", font: "barlow-condensed-italic", template: "top-left" },
  { name: "Open road", headline: "OPEN ROAD", subtitle: "FOUR HOURS · NO TALKING", look: "summer-sky", font: "teko", template: "bottom-left" },
  { name: "After dark", headline: "AFTER DARK", subtitle: "NIGHT DRIVE", look: "night-drive", font: "orbitron", template: "center" },
  { name: "Winter lights", headline: "WINTER LIGHTS", subtitle: "CITY WALK", look: "city-gold", font: "racing-sans-one", template: "top-center" },
];

/** A fresh cover in a format, dressed as starter `i`: a backdrop, a headline, a subtitle and a badge. */
export function starterCover(id: string, i: number, w: number, h: number): Cover {
  const s = STARTERS[i % STARTERS.length];
  const cover: Cover = {
    id,
    name: s.name,
    w,
    h,
    photo: { asset: null, backdrop: { ...BACKDROPS[i % 6][1] }, zoom: 100, x: 0, y: 0, flip: false },
    grade: { ...defaultGrade(), look: s.look },
    depth: defaultDepth(),
    layers: [
      textLayer(`${id}-h`, 0, 0, { role: "headline", text: s.headline, font: s.font, upper: true, tracking: 3 }),
      textLayer(`${id}-s`, 0, 0, { role: "subtitle", text: s.subtitle, font: "dm-sans", upper: true, tracking: 5, shadow: softShadow(64, 8, 3) }),
      badgeLayer(`${id}-b`, 0, 0, { size: Math.round(Math.min(w, h) * 0.114) }),
    ],
  };
  return applyTemplate(cover, TEMPLATES.find((t) => t.id === s.template) ?? TEMPLATES[0]);
}

export function starterProject(format: Format = FORMATS[0]): Project {
  const covers = STARTERS.map((_, i) => starterCover(`c${i + 1}`, i, format.w, format.h));
  return { covers, current: covers[0].id };
}

export const currentCover = (p: Project): Cover => p.covers.find((c) => c.id === p.current) ?? p.covers[0];
export const formatOf = (c: Pick<Cover, "w" | "h">): Format | undefined => FORMATS.find((f) => f.w === c.w && f.h === c.h);

/** The same cover in another frame: layers keep their place relative to the frame and scale with its shorter side. */
export function resizeCover(c: Cover, w: number, h: number): Cover {
  if (c.w === w && c.h === h) return c;
  // Between the change of the shorter side and the change of the width, so a wide headline still fits a tall frame.
  const k = Math.sqrt((Math.min(w, h) / Math.min(c.w, c.h)) * (w / c.w));
  const r = (v: number) => Math.round(v * k);
  const layers = c.layers.map((l): Layer => {
    const moved = { x: Math.round((l.x / c.w) * w), y: Math.round((l.y / c.h) * h), shadow: { ...l.shadow, blur: r(l.shadow.blur), dx: r(l.shadow.dx), dy: r(l.shadow.dy) } };
    if (l.kind === "text") return { ...l, ...moved, size: Math.max(6, r(l.size)), tracking: Math.round(l.tracking * k * 10) / 10, maxWidth: l.maxWidth ? Math.min(Math.round(w * (w < c.w ? 0.88 : 1)), Math.round((l.maxWidth / c.w) * w)) : 0 };
    if (l.kind === "badge") return { ...l, ...moved, size: Math.max(12, r(l.size)) };
    if (l.kind === "image") return { ...l, ...moved, size: Math.max(10, r(l.size)) };
    return { ...l, ...moved, w: Math.max(2, r(l.w)), h: r(l.h), stroke: { ...l.stroke, width: r(l.stroke.width) } };
  });
  return { ...c, w, h, layers, photo: { ...c.photo, zoom: 100 } };
}

export function updateCover(p: Project, id: string, fn: (c: Cover) => Cover): Project {
  return { ...p, covers: p.covers.map((c) => (c.id === id ? fn(c) : c)) };
}
export function updateLayer(c: Cover, id: string, fn: (l: Layer) => Layer): Cover {
  return { ...c, layers: c.layers.map((l) => (l.id === id ? fn(l) : l)) };
}
export function layerTitle(l: Layer, c: Cover): string {
  if (l.kind === "text") return l.text.trim().split("\n")[0] || "Empty text";
  if (l.kind === "badge") return `Badge · ${l.text.trim() || "empty"}`;
  if (l.kind === "image") return `Image ${c.layers.filter((x) => x.kind === "image").indexOf(l) + 1}`;
  return SHAPES.find(([k]) => k === l.shape)?.[1] ?? "Shape";
}

/** Asset ids a project still points at: photos, image layers and uploaded fonts. */
export function usedAssets(p: Project): Set<string> {
  const ids = new Set<string>();
  for (const c of p.covers) {
    if (c.photo.asset) ids.add(c.photo.asset);
    for (const l of c.layers) {
      if (l.kind === "image") ids.add(l.asset);
      if ((l.kind === "text" || l.kind === "badge") && l.font.startsWith("custom:")) ids.add(l.font.slice(7));
    }
  }
  return ids;
}
export function usedFonts(p: Project): Set<string> {
  const ids = new Set<string>();
  for (const c of p.covers) for (const l of c.layers) if (l.kind === "text" || l.kind === "badge") ids.add(l.font);
  return ids;
}

/** Headline ideas: `@` is the place. */
export const PHRASES: Readonly<Record<string, readonly string[]>> = {
  Rain: ["@ in the Rain", "Rainy @", "Neon Rain", "Rain on the Road"],
  Night: ["@ After Dark", "@ at Night", "Night Drive", "City Lights"],
  Morning: ["@ at Dawn", "Morning in @", "First Light", "Quiet Morning"],
  Countryside: ["Backroads of @", "@ by Car", "Country Roads", "Slow Roads"],
  Coast: ["@ Coast", "Along the Coast", "Sea to Sky", "Island Drive"],
  Autumn: ["Autumn in @", "@ in Color", "Maple Roads", "Autumn Pass"],
  Snow: ["Snowfall in @", "Winter in @", "Snow Roads", "Winter Silence"],
  Lights: ["@ Lights", "Winter in @", "Winter Lights", "Golden Streets"],
  Journey: ["Driving @", "Across @", "Open Road", "The Long Way"],
  Walk: ["Walking @", "@ on Foot", "Side Streets", "Slow Walk"],
  Food: ["Eating @", "@ Street Food", "One Day, Ten Dishes", "Worth the Queue"],
  Review: ["@: Worth It?", "The Truth About @", "@ After a Year", "Before You Buy"],
  "How-to": ["How to @", "@ in 10 Minutes", "@, Step by Step", "Stop Doing This"],
};
export const ideasFor = (scene: string, place: string): string[] => (PHRASES[scene] ?? PHRASES.Journey).map((w) => w.replace("@", place.trim() || "Japan"));

export const PREFECTURES: readonly string[] = "Aichi Akita Aomori Chiba Ehime Fukui Fukuoka Fukushima Gifu Gunma Hiroshima Hokkaido Hyogo Ibaraki Ishikawa Iwate Kagawa Kagoshima Kanagawa Kochi Kumamoto Kyoto Mie Miyagi Miyazaki Nagano Nagasaki Nara Niigata Oita Okayama Okinawa Osaka Saga Saitama Shiga Shimane Shizuoka Tochigi Tokushima Tokyo Tottori Toyama Wakayama Yamagata Yamaguchi Yamanashi".split(" ");

// ── Reading a project that came from a file ───────────────────────────────────────────────────────────────────

const HEX = /^#[0-9a-f]{6}$/i;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, d: number, min: number, max: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d);
const col = (v: unknown, d: string): string => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : d);
const str = (v: unknown, d: string, max: number): string => (typeof v === "string" ? v.slice(0, max) : d);
const bool = (v: unknown, d: boolean): boolean => (typeof v === "boolean" ? v : d);
const pick = <T extends string>(v: unknown, d: T, all: readonly T[]): T => (all.includes(v as T) ? (v as T) : d);
const ID = /^[a-z0-9-]{1,40}$/i;

function readShadow(v: unknown, d: Shadow): Shadow {
  const o = isObj(v) ? v : {};
  return { color: col(o.color, d.color), opacity: num(o.opacity, d.opacity, 0, 100), blur: num(o.blur, d.blur, 0, 400), dx: num(o.dx, d.dx, -400, 400), dy: num(o.dy, d.dy, -400, 400) };
}
function readLayer(v: unknown, id: string, w: number, h: number, hasAsset: (id: string) => boolean): Layer | null {
  if (!isObj(v)) return null;
  const common = (d: LayerBase): LayerBase => ({
    id,
    visible: bool(v.visible, true),
    locked: bool(v.locked, false),
    x: num(v.x, w / 2, -w, 2 * w),
    y: num(v.y, h / 2, -h, 2 * h),
    rotation: num(v.rotation, 0, -180, 180),
    opacity: num(v.opacity, 100, 0, 100),
    blend: pick(v.blend, "source-over", BLENDS.map(([b]) => b)),
    shadow: readShadow(v.shadow, d.shadow),
  });
  const font = (d: string) => {
    const f = str(v.font, d, 60);
    return f.startsWith("custom:") ? (hasAsset(f.slice(7)) ? f : d) : ID.test(f) ? f : d;
  };
  const pair = (o: unknown, d: { color: string; width: number }, max: number) => ({ color: col(isObj(o) ? o.color : null, d.color), width: num(isObj(o) ? o.width : null, d.width, 0, max) });
  if (v.kind === "text") {
    const d = textLayer(id, 0, 0);
    const g = isObj(v.gradient) ? v.gradient : {};
    const e = isObj(v.extrude) ? v.extrude : {};
    const b = isObj(v.backdrop) ? v.backdrop : {};
    return {
      ...d,
      ...common(d),
      role: pick(v.role, "", ["headline", "subtitle", ""] as const),
      text: str(v.text, d.text, 600),
      font: font(d.font),
      size: num(v.size, d.size, 6, 1200),
      tracking: num(v.tracking, d.tracking, -20, 80),
      leading: num(v.leading, d.leading, 60, 250),
      align: pick(v.align, "center", ["left", "center", "right"] as const),
      upper: bool(v.upper, false),
      maxWidth: num(v.maxWidth, 0, 0, MAX_SIDE),
      slant: num(v.slant, 0, -30, 30),
      fill: col(v.fill, d.fill),
      gradient: { on: bool(g.on, false), to: col(g.to, d.gradient.to), dir: pick(g.dir, "vertical", ["vertical", "horizontal", "diagonal"] as const) },
      stroke: pair(v.stroke, d.stroke, 60),
      extrude: { color: col(e.color, d.extrude.color), depth: num(e.depth, 0, 0, 60) },
      backdrop: { color: col(b.color, d.backdrop.color), opacity: num(b.opacity, 0, 0, 100), pad: num(b.pad, d.backdrop.pad, 0, 200), radius: num(b.radius, d.backdrop.radius, 0, 200) },
    };
  }
  if (v.kind === "badge") {
    const d = badgeLayer(id, 0, 0);
    return { ...d, ...common(d), text: str(v.text, d.text, 40), font: font(d.font), size: num(v.size, d.size, 12, 800), ink: col(v.ink, d.ink), paper: col(v.paper, d.paper), clear: bool(v.clear, false), radius: num(v.radius, d.radius, 0, 100), outline: pair(v.outline, d.outline, 40) };
  }
  if (v.kind === "image") {
    const asset = str(v.asset, "", 60);
    if (!hasAsset(asset)) return null;
    const d = imageLayer(id, 0, 0, asset, 300);
    return { ...d, ...common(d), size: num(v.size, 300, 10, MAX_SIDE * 2), radius: num(v.radius, 0, 0, 50), border: pair(v.border, d.border, 80), flipH: bool(v.flipH, false), flipV: bool(v.flipV, false) };
  }
  if (v.kind === "shape") {
    const shape = pick(v.shape, "rect", SHAPES.map(([k]) => k));
    const d = shapeLayer(id, 0, 0, shape, 200, 120);
    return { ...d, ...common(d), w: num(v.w, d.w, 2, MAX_SIDE * 2), h: num(v.h, d.h, 0, MAX_SIDE * 2), fill: col(v.fill, d.fill), fillOpacity: num(v.fillOpacity, 100, 0, 100), stroke: pair(v.stroke, d.stroke, 200), radius: num(v.radius, 0, 0, 50) };
  }
  return null;
}

function readGrade(v: unknown): Grade {
  const d = defaultGrade();
  if (!isObj(v)) return d;
  const look = str(v.look, "natural", 40);
  const g: Grade = { ...d, look: LOOKS.some((l) => l.id === look) ? lookById(look).id : "natural", mix: num(v.mix, 100, 0, 100), darkTone: col(v.darkTone, d.darkTone), brightTone: col(v.brightTone, d.brightTone), darkAmount: num(v.darkAmount, 0, 0, 100), brightAmount: num(v.brightAmount, 0, 0, 100) };
  for (const t of TONE_CONTROLS) g[t.key] = num(v[t.key], 0, t.min, t.max);
  if (Array.isArray(v.bands) && v.bands.length === 24) g.bands = v.bands.map((b, i) => num(b, 0, i % 3 === 0 ? -60 : -100, i % 3 === 0 ? 60 : 100));
  return g;
}

/**
 * Rebuild a project from untrusted JSON: every number is clamped, every colour checked, every unknown field
 * dropped, and layers that point at a missing image are left out. Returns null when there is no usable cover.
 */
export function readProject(raw: unknown, hasAsset: (id: string) => boolean): Project | null {
  if (!isObj(raw) || !Array.isArray(raw.covers)) return null;
  const covers: Cover[] = [];
  for (const [i, c] of raw.covers.slice(0, MAX_COVERS).entries()) {
    if (!isObj(c)) continue;
    const id = `c${i + 1}`;
    const w = Math.round(num(c.w, 1280, MIN_SIDE, MAX_SIDE));
    const h = Math.round(num(c.h, 720, MIN_SIDE, MAX_SIDE));
    const p = isObj(c.photo) ? c.photo : {};
    const b = isObj(p.backdrop) ? p.backdrop : {};
    const bd = BACKDROPS[i % 6][1];
    const asset = typeof p.asset === "string" && hasAsset(p.asset) ? p.asset : null;
    const dd = defaultDepth();
    const d = isObj(c.depth) ? c.depth : {};
    const depth = { ...dd, focusX: num(d.focusX, 50, 0, 100), focusY: num(d.focusY, 53, 0, 100) };
    for (const k of DEPTH_CONTROLS) depth[k.key] = num(d[k.key], dd[k.key], k.min, k.max);
    const layers: Layer[] = [];
    if (Array.isArray(c.layers))
      for (const l of c.layers.slice(0, MAX_LAYERS)) {
        const layer = readLayer(l, `${id}-l${layers.length + 1}`, w, h, hasAsset);
        if (layer) layers.push(layer);
      }
    covers.push({
      id,
      name: str(c.name, `Cover ${i + 1}`, 60),
      w,
      h,
      photo: { asset, backdrop: { top: col(b.top, bd.top), mid: col(b.mid, bd.mid), bottom: col(b.bottom, bd.bottom), horizon: num(b.horizon, bd.horizon, 5, 95) }, zoom: num(p.zoom, 100, 100, 400), x: num(p.x, 0, -100, 100), y: num(p.y, 0, -100, 100), flip: bool(p.flip, false) },
      grade: readGrade(c.grade),
      depth,
      layers,
    });
  }
  if (!covers.length) return null;
  const at = raw.covers.findIndex((c) => isObj(c) && c.id === raw.current);
  return { covers, current: covers[at >= 0 && at < covers.length ? at : 0].id };
}
