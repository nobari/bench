/**
 * Thumbnail Studio files: pictures and fonts coming in, covers going out (JPG / PNG / WebP, a size ceiling, a ZIP
 * of every cover, the clipboard), the project file with its images inside, the autosave in IndexedDB, and the
 * reader for projects saved by the stand-alone SUIRARI thumbnail page. Browser only; nothing runs at module scope.
 */
import { buildZip } from "@/lib/tools/files/zip-write";
import { LOOKS, TONE_CONTROLS } from "./looks";
import { BACKDROPS, readProject, usedAssets, type Cover, type Project } from "./model";
import { renderCover, type Env, type Pic, type RenderMode } from "./render";

export interface Asset {
  id: string;
  kind: "image" | "font";
  name: string;
  blob: Blob;
  /** Pixel size of an image. */
  w: number;
  h: number;
}

/** The longest side kept for an imported picture: enough for a 4K export, small enough to save in a project. */
const MAX_PICTURE = 4096;
export const IMAGE_TYPES = "image/jpeg,image/png,image/webp,image/avif,image/gif";
export const FONT_TYPES = ".ttf,.otf,.woff,.woff2";

export function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The browser could not encode this size."))), type, quality));
}

/** Decode a picture, turn it upright, and shrink anything beyond 4096 px on its longest side. */
export async function importImage(id: string, blob: Blob, name: string): Promise<{ asset: Asset; pic: Pic }> {
  let pic: Pic = await createImageBitmap(blob, { imageOrientation: "from-image" });
  if (!pic.width || !pic.height) throw new Error("Empty image");
  let stored = blob;
  const long = Math.max(pic.width, pic.height);
  if (long > MAX_PICTURE) {
    const k = MAX_PICTURE / long;
    const cv = document.createElement("canvas");
    cv.width = Math.round(pic.width * k);
    cv.height = Math.round(pic.height * k);
    const c = cv.getContext("2d")!;
    c.imageSmoothingQuality = "high";
    c.drawImage(pic, 0, 0, cv.width, cv.height);
    stored = await canvasBlob(cv, blob.type === "image/png" || blob.type === "image/webp" ? "image/webp" : "image/jpeg", 0.93);
    (pic as ImageBitmap).close?.();
    pic = await createImageBitmap(stored);
  }
  return { asset: { id, kind: "image", name, blob: stored, w: pic.width, h: pic.height }, pic };
}

/** A still from a playing video element, at the video's own size (up to 4096 px). */
export async function grabVideoFrame(id: string, video: HTMLVideoElement, name: string): Promise<{ asset: Asset; pic: Pic }> {
  const k = Math.min(1, MAX_PICTURE / Math.max(video.videoWidth, video.videoHeight));
  const cv = document.createElement("canvas");
  cv.width = Math.round(video.videoWidth * k);
  cv.height = Math.round(video.videoHeight * k);
  const c = cv.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  c.drawImage(video, 0, 0, cv.width, cv.height);
  const blob = await canvasBlob(cv, "image/jpeg", 0.95);
  return { asset: { id, kind: "image", name, blob, w: cv.width, h: cv.height }, pic: cv };
}

export type ExportType = "image/jpeg" | "image/png" | "image/webp";
export const EXPORT_TYPES: readonly (readonly [ExportType, string, string])[] = [
  ["image/jpeg", "JPG", "jpg"],
  ["image/png", "PNG", "png"],
  ["image/webp", "WebP", "webp"],
];
export const extOf = (type: ExportType) => EXPORT_TYPES.find(([t]) => t === type)?.[2] ?? "png";

/** Export sizes for a cover: multiples of the design size that stay within 8K on the long side. */
export function exportScales(cover: Pick<Cover, "w" | "h">): { scale: number; w: number; h: number; label: string }[] {
  const names: Record<number, string> = { 1: "Design size", 1.5: "1.5×", 2: "2×", 3: "3×", 4: "4×" };
  return [1, 1.5, 2, 3, 4]
    .map((scale) => ({ scale, w: Math.round(cover.w * scale), h: Math.round(cover.h * scale), label: names[scale] }))
    .filter((s) => Math.max(s.w, s.h) <= 7680)
    .map((s) => ({ ...s, label: Math.max(s.w, s.h) === 3840 ? "4K" : Math.max(s.w, s.h) === 1920 ? "Full HD" : Math.max(s.w, s.h) === 7680 ? "8K" : s.label }));
}

export interface ExportOptions {
  scale: number;
  type: ExportType;
  /** 0.6–1 for JPG and WebP. */
  quality: number;
  mode: RenderMode;
  /** Lower the quality until the file fits (JPG and WebP only). */
  maxBytes?: number;
}

export async function exportCover(cover: Cover, env: Env, o: ExportOptions): Promise<{ blob: Blob; quality: number; fitted: boolean }> {
  const canvas = document.createElement("canvas");
  // Transparency needs PNG or WebP; an overlay as JPG would come out black.
  const type: ExportType = o.mode === "overlay" && o.type === "image/jpeg" ? "image/png" : o.type;
  renderCover(canvas, cover, env, { scale: o.scale, mode: o.mode, cache: false });
  let blob = await canvasBlob(canvas, type, o.quality);
  if (!o.maxBytes || type === "image/png" || blob.size <= o.maxBytes) return { blob, quality: o.quality, fitted: !o.maxBytes || blob.size <= o.maxBytes };
  let lo = 0.3;
  let hi = o.quality;
  let best: Blob | null = null;
  let bestQ = lo;
  for (let i = 0; i < 7; i++) {
    const q = (lo + hi) / 2;
    blob = await canvasBlob(canvas, type, q);
    if (blob.size <= o.maxBytes) {
      best = blob;
      bestQ = q;
      lo = q;
    } else hi = q;
  }
  if (best) return { blob: best, quality: bestQ, fitted: true };
  return { blob: await canvasBlob(canvas, type, 0.3), quality: 0.3, fitted: false };
}

export const fileSlug = (name: string): string => name.trim().replace(/[^a-zA-Z0-9ぁ-んァ-ン一-龯ー]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "cover";
export function exportName(cover: Cover, index: number, o: Pick<ExportOptions, "scale" | "type" | "mode">): string {
  const type: ExportType = o.mode === "overlay" && o.type === "image/jpeg" ? "image/png" : o.type;
  const tag = o.mode === "overlay" ? "-overlay" : o.mode === "photo" ? "-photo" : "";
  return `${String(index + 1).padStart(2, "0")}-${fileSlug(cover.name)}-${Math.round(cover.w * o.scale)}x${Math.round(cover.h * o.scale)}${tag}.${extOf(type)}`;
}

/** Every cover as one ZIP. `onStep` is called before each cover is rendered. */
export async function exportZip(project: Project, env: Env, o: ExportOptions, onStep: (done: number, total: number) => void): Promise<Blob> {
  const entries = [];
  const now = Date.now();
  for (const [i, cover] of project.covers.entries()) {
    onStep(i, project.covers.length);
    // Let the page paint the progress between covers.
    await new Promise((r) => setTimeout(r, 0));
    const { blob } = await exportCover(cover, env, o);
    entries.push({ name: exportName(cover, i, o), data: new Uint8Array(await blob.arrayBuffer()), mtime: now });
  }
  onStep(project.covers.length, project.covers.length);
  return new Blob([(await buildZip(entries)) as BlobPart], { type: "application/zip" });
}

export function download(blob: Blob, filename: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 45000);
}

/** Put a cover on the clipboard as a PNG. */
export async function copyCover(cover: Cover, env: Env, scale: number): Promise<void> {
  const { blob } = await exportCover(cover, env, { scale, type: "image/png", quality: 1, mode: "full" });
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

// ── Project files ─────────────────────────────────────────────────────────────────────────────────────────────

const FORMAT = "bench-thumbnail-1";
const DATA_URL = /^data:([a-z0-9.+/-]+);base64,/i;
const ASSET_ID = /^[a-z0-9-]{1,40}$/i;

function blobDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
function dataUrlBlob(url: string): Blob {
  const m = DATA_URL.exec(url);
  if (!m) throw new Error("Not an embedded file");
  const bin = atob(url.slice(m[0].length));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1].toLowerCase() });
}

/** The project as one JSON file: the covers plus every picture and font they still use, embedded. */
export async function projectFile(project: Project, assets: Map<string, Asset>): Promise<Blob> {
  const used = usedAssets(project);
  const out: Record<string, { kind: Asset["kind"]; name: string; data: string }> = {};
  for (const id of used) {
    const a = assets.get(id);
    if (a) out[id] = { kind: a.kind, name: a.name, data: await blobDataUrl(a.blob) };
  }
  return new Blob([JSON.stringify({ format: FORMAT, project, assets: out })], { type: "application/json" });
}

export interface Opened {
  project: Project;
  assets: Asset[];
  pics: Map<string, Pic>;
  /** True when the file came from the stand-alone SUIRARI page and was converted. */
  converted: boolean;
}

/** Read a project file: this studio's own, or a `.suirari.json` from the stand-alone page. */
export async function openProjectFile(text: string): Promise<Opened> {
  const raw = JSON.parse(text) as Record<string, unknown>;
  const legacy = raw.format === "suirari-project-1" || raw.format === "suirari-project-2";
  if (raw.format !== FORMAT && !legacy) throw new Error("Not a thumbnail project");
  const source = (raw.assets && typeof raw.assets === "object" ? raw.assets : {}) as Record<string, unknown>;
  const assets: Asset[] = [];
  const pics = new Map<string, Pic>();
  for (const [id, entry] of Object.entries(source).slice(0, 200)) {
    if (!ASSET_ID.test(id)) continue;
    const e = (typeof entry === "string" ? { kind: "image", name: id, data: entry } : entry) as { kind?: unknown; name?: unknown; data?: unknown };
    if (typeof e?.data !== "string") continue;
    try {
      const blob = dataUrlBlob(e.data);
      const name = typeof e.name === "string" ? e.name.slice(0, 120) : id;
      if (e.kind === "font") assets.push({ id, kind: "font", name, blob, w: 0, h: 0 });
      else if (/^image\/(jpeg|png|webp|avif|gif)$/.test(blob.type)) {
        const got = await importImage(id, blob, name);
        assets.push(got.asset);
        pics.set(id, got.pic);
      }
    } catch {
      /* A picture that will not decode is left out; its layers go with it. */
    }
  }
  const has = (id: string) => assets.some((a) => a.id === id);
  const project = readProject(legacy ? convertSuirari(raw) : raw.project, has);
  if (!project) throw new Error("No covers in this project");
  return { project, assets, pics, converted: legacy };
}

// ── Projects from the stand-alone SUIRARI page ────────────────────────────────────────────────────────────────

const OLD_FONTS = ["saira", "barlow-condensed-italic", "teko", "overpass", "racing-sans-one", "orbitron"];
type Old = Record<string, unknown>;
const n = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const s = (v: unknown, d = "") => (typeof v === "string" ? v : d);

function oldFont(face: unknown, headline: string): string {
  if (face === "headline") return headline;
  if (face === "UI") return "dm-sans";
  if (face === "JP") return "noto-sans-jp";
  if (face === "Narrow") return "barlow-condensed";
  const m = /^SRType([1-6])$/.exec(s(face));
  return m ? OLD_FONTS[Number(m[1]) - 1] : headline;
}

/** One old cover as a new one. Positions are matched as closely as the two layouts allow. */
function convertOldCover(d: Old, i: number, short: boolean, selected: number): Record<string, unknown> {
  const w = short ? 720 : 1280;
  const h = short ? 1280 : 720;
  const headline = OLD_FONTS[typeof d.coverFont === "number" ? d.coverFont : selected] ?? OLD_FONTS[0];
  const shot = Array.isArray(d.shots) ? s(d.shots[0]) : "";
  const bands: number[] = [];
  for (let b = 0; b < 8; b++) for (const k of ["Hue", "Sat", "Lum"]) bands.push(n(d[`band${b}${k}`]));
  const grade: Record<string, unknown> = { look: LOOKS[n(d.look)]?.id ?? "natural", mix: n(d.mix, 100), bands, darkTone: d.darkTone, brightTone: d.brightTone, darkAmount: n(d.darkAmount), brightAmount: n(d.brightAmount) };
  for (const t of TONE_CONTROLS) grade[t.key] = n(d[t.key]);
  const depth = { vignette: n(d.vignette), blur: n(d.blur), glow: n(d.glow), grain: n(d.grain), top: n(d.shade, 100), bottom: n(d.bottom), spot: n(d.spot), radius: n(d.radiusFocus, 100), detail: n(d.detail), mist: n(d.mist), focusX: n(d.focusX, 50), focusY: n(d.focusY, 53) };
  const align = s(d.align, "center");
  const edge = short ? 43 : 52;
  const x = (align === "left" ? edge : align === "right" ? w - edge : w / 2) + n(d.shift);
  // The old page sized a title by the height of its letters; a font size is about 1.4 times that.
  const tall = short ? n(d.scale, 100) * 0.98 : (117 * n(d.scale, 100)) / 100;
  const top = (short ? 148 : 61) + n(d.offset);
  const old = Array.isArray(d.layers) ? (d.layers as Old[]) : [];
  const convertLayer = (l: Old): Record<string, unknown> | null => {
    const common = { x: n(l.cx, w / 2), y: n(l.cy, h / 2), rotation: n(l.angle), opacity: n(l.opacity, 100), visible: l.visible !== false, shadow: { color: "#000814", opacity: n(l.drop), blur: 15, dx: 0, dy: 4 } };
    if (l.kind === "image") return { ...common, kind: "image", asset: s(l.asset), size: n(l.size, 300), radius: n(l.radius), border: { color: l.border, width: n(l.borderWidth) }, blend: l.blend };
    if (l.kind === "text") return { ...common, kind: "text", text: s(l.caption), font: oldFont(l.captionFont, headline), size: n(l.size, 48), fill: l.ink, align: "center", tracking: n(l.tracking), leading: n(l.leading, 114), backdrop: { color: l.paper, opacity: n(l.backdrop), pad: 14, radius: 8 } };
    return null;
  };
  const layers: (Record<string, unknown> | null)[] = old.filter((l) => l.underTitle === true).map(convertLayer);
  let words = s(d.a).trim();
  if (d.titleShow !== false && words) {
    if (short && d.wrap === true && words.length > 6 && /\s/.test(words)) {
      const parts = words.split(/\s+/);
      const cut = Math.ceil(parts.length / 2);
      words = parts.slice(0, cut).join(" ") + "\n" + parts.slice(cut).join(" ");
    }
    const lines = words.split("\n").length;
    layers.push({
      kind: "text",
      role: "headline",
      text: words,
      font: headline,
      size: Math.round(tall * 1.4),
      upper: d.caps !== false,
      align,
      x,
      y: top + (tall * (lines === 1 ? 1 : 2.1)) / 2,
      leading: 78,
      tracking: Math.round(((n(d.spacing, 3) * tall * 1.4) / 160) * 10) / 10,
      maxWidth: short ? Math.min(690, (600 * n(d.titleWidth, 100)) / 100) : Math.min(1248, ((align === "center" ? 827 : 987) * n(d.titleWidth, 100)) / 100),
      fill: d.titleInk,
      gradient: { on: d.useGradient === true, to: d.inkEnd, dir: d.inkDir === "angle" ? "diagonal" : d.inkDir },
      stroke: { color: d.titleEdge, width: n(d.stroke) },
      extrude: { color: d.depthInk, depth: n(d.typeDepth) },
      shadow: { color: d.shadowInk ?? "#000c1a", opacity: n(d.shadow, 57), blur: (tall * 0.112 * n(d.shadowSoft, 100)) / 100, dx: 0, dy: (tall * 0.043 * n(d.shadowDist, 100)) / 100 },
    });
  }
  const sub = s(d.subtitle).trim();
  if (d.subShow === true && sub) {
    const size = n(d.subSize, 32) * (short ? 0.85 : 1);
    const lines = words.split("\n").length;
    layers.push({ kind: "text", role: "subtitle", text: sub, font: oldFont(d.subFont, headline), size: Math.round(size * 1.4), upper: d.subCaps !== false, align, x, y: top + (words ? tall * (lines === 1 ? 1 : 2.1) + n(d.subGap, 23) + n(d.stroke) : 0) + size / 2, tracking: n(d.subTracking, 5), fill: d.subInk, shadow: { color: "#000b19", opacity: n(d.subShadow, 64), blur: size * 0.2, dx: 0, dy: size * 0.08 } });
  }
  layers.push(...old.filter((l) => l.underTitle !== true).map(convertLayer));
  if (d.badge === true) {
    const k = n(d.badgeSize, 100) / 100;
    layers.push({ kind: "badge", text: "8K", font: oldFont(d.badgeFont, headline), size: 82 * k, x: n(d.badgeX) + 66 * k, y: n(d.badgeY) + 41 * k, ink: d.badgeInk, paper: d.badgePaper, clear: d.badgeClear === true, radius: 17, shadow: { color: "#070a10", opacity: 44, blur: 8 * k, dx: 0, dy: 4 * k } });
  }
  return {
    name: s(d.label, `Cover ${i + 1}`),
    w,
    h,
    photo: { asset: shot.startsWith("extra") ? shot : null, backdrop: BACKDROPS[i % 6][1], zoom: n(d.zoom, 100), x: n(d.crop), y: n(d.vertical) },
    grade,
    depth,
    layers: layers.filter(Boolean),
  };
}

function convertSuirari(raw: Old): Record<string, unknown> {
  const formats = (raw.format === "suirari-project-1" ? { long: raw } : raw.formats) as Record<string, Old | undefined>;
  const covers: Record<string, unknown>[] = [];
  for (const mode of ["long", "short"] as const) {
    const f = formats?.[mode];
    if (!f || !Array.isArray(f.docs)) continue;
    (f.docs as Old[]).slice(0, 6).forEach((d, i) => covers.push({ ...convertOldCover(d, i, mode === "short", n(f.selected)), id: `${mode}${i}` }));
  }
  const at = n(raw.current);
  return { covers, current: `${raw.layout === "short" ? "short" : "long"}${at}` };
}

// ── Autosave ──────────────────────────────────────────────────────────────────────────────────────────────────

const DB_NAME = "bench-thumbnail-studio";
const STORE = "state";

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = d.transaction(STORE, mode);
      const req = run(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    d.close();
  }
}

export interface Saved {
  project: unknown;
  assets: { id: string; kind: Asset["kind"]; name: string; blob: Blob }[];
}

/** Keep the work in this browser: the project and the pictures and fonts it uses. */
export async function autosave(project: Project, assets: Map<string, Asset>): Promise<void> {
  const used = usedAssets(project);
  const saved: Saved = { project, assets: [...assets.values()].filter((a) => used.has(a.id)).map(({ id, kind, name, blob }) => ({ id, kind, name, blob })) };
  await tx("readwrite", (st) => st.put(saved, "autosave"));
}
export async function clearAutosave(): Promise<void> {
  await tx("readwrite", (st) => st.delete("autosave"));
}
export async function loadAutosave(): Promise<Opened | null> {
  const saved = (await tx("readonly", (st) => st.get("autosave"))) as Saved | undefined;
  if (!saved || !Array.isArray(saved.assets)) return null;
  const assets: Asset[] = [];
  const pics = new Map<string, Pic>();
  for (const a of saved.assets) {
    if (!ASSET_ID.test(a.id) || !(a.blob instanceof Blob)) continue;
    try {
      if (a.kind === "font") assets.push({ id: a.id, kind: "font", name: a.name, blob: a.blob, w: 0, h: 0 });
      else {
        const got = await importImage(a.id, a.blob, a.name);
        assets.push(got.asset);
        pics.set(a.id, got.pic);
      }
    } catch {
      /* Skip what no longer decodes. */
    }
  }
  const project = readProject(saved.project, (id) => assets.some((a) => a.id === id));
  return project ? { project, assets, pics, converted: false } : null;
}
