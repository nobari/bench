/**
 * The intro: a handful of short scenes lifted from the drive itself, cut together in one of fourteen
 * looks and ended on a title card — the cold open YouTube videos put before the content.
 *
 * Scenes are ordinary clips at the head of the timeline tagged with introRole, so the preview,
 * timeline, transitions, audio mix and export all treat them as footage. The look is applied
 * at render time: a grade adjustment folded into the clip's own grade, then post effects drawn
 * over the finished frame (zoom, bars, vignette, grain, flash, glitch, the title card).
 */

import { TITLE_POSITIONS, cardSettings, clipLength, clipSpeed, fontFamilyCss, hasCard, newId, placeClips, type Clip, type Grade, type PlacedClip, type Project, type TitlePosition, type Transition, type TransitionWindow, HANDLE_MARGIN } from "./project";
import { incomingShare } from "./transitions";

export type IntroStyleId = "teaser" | "cinematic" | "punch" | "mono" | "pop" | "retro" | "glitch" | "spotlight" | "hyper" | "clean" | "kenburns" | "bloom" | "energy" | "vhs";

/** Post effects drawn over the graded frame; every value is a strength, 0 or missing means off. */
export interface IntroFx {
  /** Black bars top and bottom, as a fraction of the height each. */
  letterbox?: number;
  /** Zoom gained across each scene (0.08 = ends 8 % closer). */
  pushIn?: number;
  /** Extra zoom at the start of each scene that settles within 0.35 s. */
  punch?: number;
  /** A white flash at each cut, fading over this many seconds. */
  flash?: number;
  /** Film grain opacity. */
  grain?: number;
  /** Darkened corners, 0…1. */
  vignette?: number;
  /** RGB split and sliced jitter at each cut, for this many seconds. */
  glitch?: number;
  /** Fade from black at the very start, seconds. */
  fadeIn?: number;
  /** A slow directional pan across each scene (Ken Burns), as a fraction of the width; direction alternates. */
  drift?: number;
  /** A decaying positional shake at each cut, for this many seconds. */
  shake?: number;
  /** A warm light-leak glow that drifts across the frame, 0…1. */
  lightLeak?: number;
}

/** Added to (exposure, temperature, tint) or multiplied into (contrast, saturation) the clip's grade. */
export interface IntroLook {
  exposure: number;
  temperature: number;
  tint: number;
  contrast: number;
  saturation: number;
}

export interface IntroStyle {
  id: IntroStyleId;
  name: string;
  hint: string;
  /** Timeline seconds per scene. */
  sceneSeconds: number;
  /** Scene playback speed (8 = time-lapse). */
  speed: number;
  /** Between scenes; null is a hard cut. */
  transition: Transition | null;
  /** From the intro into the drive. */
  outro: Transition;
  look: IntroLook;
  fx: IntroFx;
}

const LOOK: IntroLook = { exposure: 0, temperature: 0, tint: 0, contrast: 1, saturation: 1 };

/** Every look cuts 3 s scenes with 2 s transitions by default; the scene length and the count are the user's to change. */
export const INTRO_STYLES: IntroStyle[] = [
  { id: "teaser", name: "Teaser cuts", hint: "Fast hard cuts with a white flash on every cut and a touch of push-in.", sceneSeconds: 3, speed: 1, transition: null, outro: { kind: "dipWhite", duration: 2 }, look: { ...LOOK, contrast: 1.1, saturation: 1.15 }, fx: { flash: 0.12, pushIn: 0.06, fadeIn: 0.3 } },
  { id: "cinematic", name: "Cinematic", hint: "Letterbox bars, a slow push-in, a warm soft grade and cross dissolves.", sceneSeconds: 3, speed: 1, transition: { kind: "dissolve", duration: 2 }, outro: { kind: "dipBlack", duration: 2 }, look: { ...LOOK, temperature: 15, contrast: 1.05, saturation: 0.9 }, fx: { letterbox: 0.12, pushIn: 0.08, fadeIn: 0.8 } },
  { id: "punch", name: "Punch zoom", hint: "Each scene lands with a punch zoom that settles; hard cuts, crisp colour.", sceneSeconds: 3, speed: 1, transition: null, outro: { kind: "dipBlack", duration: 2 }, look: { ...LOOK, contrast: 1.15, saturation: 1.2 }, fx: { punch: 0.25, fadeIn: 0.2 } },
  { id: "mono", name: "Mono", hint: "High-contrast black and white with a vignette and a little grain.", sceneSeconds: 3, speed: 1, transition: { kind: "dissolve", duration: 2 }, outro: { kind: "dipBlack", duration: 2 }, look: { ...LOOK, exposure: 0.1, contrast: 1.35, saturation: 0 }, fx: { vignette: 0.5, grain: 0.06, fadeIn: 0.6 } },
  { id: "pop", name: "Colour pop", hint: "Vivid saturation and punchy contrast; hard cuts with a short flash.", sceneSeconds: 3, speed: 1, transition: null, outro: { kind: "dipWhite", duration: 2 }, look: { ...LOOK, contrast: 1.2, saturation: 1.55 }, fx: { flash: 0.08, pushIn: 0.05, fadeIn: 0.3 } },
  { id: "retro", name: "Retro film", hint: "Grain, faded blacks, a warm tint and a soft vignette; dissolves.", sceneSeconds: 3, speed: 1, transition: { kind: "dissolve", duration: 2 }, outro: { kind: "dipBlack", duration: 2 }, look: { ...LOOK, exposure: 0.05, temperature: 20, contrast: 0.85, saturation: 0.85 }, fx: { grain: 0.14, vignette: 0.35, fadeIn: 0.8 } },
  { id: "glitch", name: "Glitch", hint: "RGB split and sliced jitter at every cut; hard cuts.", sceneSeconds: 3, speed: 1, transition: null, outro: { kind: "dipBlack", duration: 2 }, look: { ...LOOK, contrast: 1.1, saturation: 0.9 }, fx: { glitch: 0.35, fadeIn: 0.1 } },
  { id: "spotlight", name: "Spotlight", hint: "A dark vignette closes in around the centre with a slow zoom; soft dissolves.", sceneSeconds: 3, speed: 1, transition: { kind: "dissolve", duration: 2 }, outro: { kind: "dipBlack", duration: 2 }, look: { ...LOOK, exposure: -0.1, contrast: 1.1 }, fx: { vignette: 0.85, pushIn: 0.12, fadeIn: 1 } },
  { id: "hyper", name: "Hyper-lapse", hint: "Scenes race by at 8× with a speed blur at the cuts.", sceneSeconds: 3, speed: 8, transition: { kind: "blur", duration: 2 }, outro: { kind: "blur", duration: 2 }, look: { ...LOOK, contrast: 1.05, saturation: 1.1 }, fx: { pushIn: 0.04, fadeIn: 0.4 } },
  { id: "clean", name: "Clean", hint: "No effects: the scenes as they are, a dip to black between them, then the title.", sceneSeconds: 3, speed: 1, transition: { kind: "dipBlack", duration: 2 }, outro: { kind: "dipBlack", duration: 2 }, look: { ...LOOK }, fx: { fadeIn: 0.5 } },
  { id: "kenburns", name: "Ken Burns", hint: "A slow pan drifts across each scene, with a gentle push-in and soft cross dissolves.", sceneSeconds: 3.5, speed: 1, transition: { kind: "dissolve", duration: 2 }, outro: { kind: "dipBlack", duration: 2 }, look: { ...LOOK, temperature: 8, contrast: 1.04, saturation: 1.0 }, fx: { drift: 0.07, pushIn: 0.03, fadeIn: 0.8 } },
  { id: "bloom", name: "Light leak", hint: "Warm light leaks sweep across the frame over a soft push-in; dreamy dissolves.", sceneSeconds: 3, speed: 1, transition: { kind: "dissolve", duration: 2 }, outro: { kind: "dipBlack", duration: 2 }, look: { ...LOOK, temperature: 18, exposure: 0.05, contrast: 1.02, saturation: 1.08 }, fx: { lightLeak: 0.6, pushIn: 0.06, vignette: 0.2, fadeIn: 0.6 } },
  { id: "energy", name: "Beat shake", hint: "Each hard cut lands with a camera shake, a punch zoom and a short flash.", sceneSeconds: 2.5, speed: 1, transition: null, outro: { kind: "dipWhite", duration: 2 }, look: { ...LOOK, contrast: 1.18, saturation: 1.25 }, fx: { shake: 0.25, punch: 0.12, flash: 0.1, fadeIn: 0.2 } },
  { id: "vhs", name: "VHS", hint: "Analogue video: a constant RGB shimmer, heavy grain and a dark vignette; hard cuts.", sceneSeconds: 3, speed: 1, transition: null, outro: { kind: "dipBlack", duration: 2 }, look: { ...LOOK, contrast: 1.08, saturation: 1.15 }, fx: { glitch: 0.18, grain: 0.12, vignette: 0.3, fadeIn: 0.1 } },
];

export const DEFAULT_INTRO_STYLE: IntroStyleId = "cinematic";

export function introStyle(id: string): IntroStyle {
  return INTRO_STYLES.find((s) => s.id === id) ?? INTRO_STYLES.find((s) => s.id === DEFAULT_INTRO_STYLE)!;
}

/** The chosen look with the intro's own speed multiplier folded into its scene speed, so scenes play faster or slower than the look alone. */
export function introStyleFor(project: Project): IntroStyle {
  const s = introStyle(project.intro.style);
  const m = project.intro.speed ?? 1;
  return m === 1 ? s : { ...s, speed: s.speed * m };
}

/** Seconds per new scene: the project's choice, else the style's own. */
export const sceneSecondsFor = (p: Project) => p.intro.sceneSeconds ?? introStyle(p.intro.style).sceneSeconds;

/* ----------------------------------------------------------------- region */

export interface IntroRegion {
  scenes: PlacedClip[];
  card: PlacedClip | null;
  /** Timeline end of the intro (the main content starts here). */
  end: number;
}

/** The intro is the run of tagged clips at the head of the timeline; tagged clips elsewhere are just footage. */
export function introRegion(placed: PlacedClip[]): IntroRegion | null {
  const scenes: PlacedClip[] = [];
  let card: PlacedClip | null = null;
  for (const c of placed) {
    if (c.introRole === "scene" && !card) scenes.push(c);
    else if (c.introRole === "card" && !card) card = c;
    else break;
  }
  if (!scenes.length && !card) return null;
  const last = card ?? scenes[scenes.length - 1];
  return { scenes, card, end: last.end };
}

export const hasIntro = (clips: Clip[]) => !!clips.length && !!clips[0].introRole;

/** Timeline length of the intro (0 without one). */
export function introLength(clips: Clip[]): number {
  return introRegion(placeClips(clips))?.end ?? 0;
}

/** Everything after the intro. */
export function mainClips(placed: PlacedClip[]): PlacedClip[] {
  const region = introRegion(placed);
  const n = region ? region.scenes.length + (region.card ? 1 : 0) : 0;
  return placed.slice(n);
}

/* ------------------------------------------------------------- rendering */

/** What the intro is doing at one timeline instant. */
export interface IntroFrame {
  style: IntroStyle;
  role: "scene" | "card";
  /** Scene number (0-based); the card counts as `count`. */
  index: number;
  count: number;
  /** Seconds into this scene or card, and its length. */
  local: number;
  length: number;
  /** Seconds into the intro, and its length. */
  introT: number;
  introLength: number;
}

/** The intro frame a given intro clip would show at `t`, with its local time held at the clip's edges (for blending across a cut). */
export function introFrameForClip(project: Project, placed: PlacedClip[], clipId: string, t: number): IntroFrame | null {
  const region = introRegion(placed);
  if (!region) return null;
  const all = region.card ? [...region.scenes, region.card] : region.scenes;
  const clip = all.find((c) => c.id === clipId);
  if (!clip) return null;
  const length = clip.end - clip.start;
  return { style: introStyle(project.intro.style), role: clip.introRole === "card" ? "card" : "scene", index: clip.introRole === "card" ? region.scenes.length : region.scenes.indexOf(clip), count: region.scenes.length, local: Math.max(0, Math.min(length, t - clip.start)), length, introT: t, introLength: region.end };
}

/** The two sides of a transition inside the intro, so the look's zoom can be blended across the cut instead of snapping. */
export interface IntroBlend {
  out: IntroFrame | null;
  in: IntroFrame | null;
  progress: number;
  /** While the intro hands over to the video: how much of its look still shows, 1 → 0 across the transition (null inside the intro). */
  leave: number | null;
}

type TransitionHit = { window: Pick<TransitionWindow, "kind" | "outgoing" | "incoming">; progress: number };

export function introBlendAt(project: Project, placed: PlacedClip[], tr: TransitionHit | null, t: number): IntroBlend | null {
  if (!tr) return null;
  const out = introFrameForClip(project, placed, tr.window.outgoing.id, t), inn = introFrameForClip(project, placed, tr.window.incoming.id, t);
  if (!out && !inn) return null;
  const progress = Math.max(0, Math.min(1, tr.progress));
  return { out, in: inn, progress, leave: out && !inn ? 1 - incomingShare(tr.window.kind, progress) : null };
}

/**
 * What the intro is doing at `t`, or null outside it. Inside the transition that carries the intro into the video
 * (`tr`, when known) its last clip keeps supplying its frame past the intro's end, held at its last instant, so the
 * look fades out with the picture instead of stopping dead at the cut.
 */
export function introFrameAt(project: Project, placed: PlacedClip[], t: number, tr?: { window: Pick<TransitionWindow, "outgoing"> } | null): IntroFrame | null {
  const region = introRegion(placed);
  if (!region || t < 0) return null;
  const all = region.card ? [...region.scenes, region.card] : region.scenes;
  if (t >= region.end) {
    const last = all[all.length - 1];
    return tr && tr.window.outgoing.id === last.id ? introFrameForClip(project, placed, last.id, t) : null;
  }
  const clip = all.find((c) => t >= c.start && t < c.end) ?? all[all.length - 1];
  const index = clip.introRole === "card" ? region.scenes.length : region.scenes.indexOf(clip);
  return { style: introStyle(project.intro.style), role: clip.introRole === "card" ? "card" : "scene", index, count: region.scenes.length, local: t - clip.start, length: clip.end - clip.start, introT: t, introLength: region.end };
}

/** The clip's grade with the style's look folded in. */
export function styledGrade(grade: Grade, style: IntroStyle): Grade {
  const l = style.look;
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  return { ...grade, exposure: clamp(grade.exposure + l.exposure, -3, 3), temperature: clamp(grade.temperature + l.temperature, -100, 100), tint: clamp(grade.tint + l.tint, -100, 100), contrast: clamp(grade.contrast * l.contrast, 0, 2.5), saturation: clamp(grade.saturation * l.saturation, 0, 2.5) };
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Canvas = OffscreenCanvas | HTMLCanvasElement;

const ease = (p: number) => {
  const x = Math.min(1, Math.max(0, p));
  return x * x * (3 - 2 * x);
};

/** Deterministic noise so the preview, Save frame and the export draw the same frame. */
const hash = (n: number) => {
  let x = Math.imul(n | 0, 374761393) + 668265263;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

let grainTile: Canvas | null = null;
function grainPattern(ctx: Ctx): CanvasPattern | null {
  if (!grainTile) {
    const n = 192;
    let tile: Canvas;
    if (typeof OffscreenCanvas !== "undefined") tile = new OffscreenCanvas(n, n);
    else {
      const c = document.createElement("canvas");
      c.width = c.height = n;
      tile = c;
    }
    const tc = tile.getContext("2d") as Ctx;
    const img = tc.createImageData(n, n);
    for (let i = 0; i < n * n; i++) {
      const v = 96 + Math.floor(hash(i * 7 + 1) * 64);
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    tc.putImageData(img, 0, 0);
    grainTile = tile;
  }
  return ctx.createPattern(grainTile as CanvasImageSource, "repeat");
}

/** Multiply a canvas by one colour in place (keeps that channel). */
function keepChannel(c: Canvas, w: number, h: number, colour: string) {
  const cc = c.getContext("2d") as Ctx;
  cc.save();
  cc.globalCompositeOperation = "multiply";
  cc.fillStyle = colour;
  cc.fillRect(0, 0, w, h);
  cc.restore();
}

/**
 * Draw the style's post effects over the frame already in `ctx` (graded, through any transition). The two scratch
 * canvases must match the frame size; they are used for zoom, glitch and the card's blur.
 */
/** The look's zoom at one frame: a push-in across the scene, and a punch that settles at its start. */
export function introZoom(f: IntroFrame | null): number {
  if (!f) return 1;
  const { fx } = f.style;
  let zoom = 1;
  if (fx.pushIn) zoom *= 1 + fx.pushIn * ease(f.local / Math.max(0.01, f.length));
  if (fx.punch && f.role === "scene") zoom *= 1 + fx.punch * Math.max(0, 1 - f.local / 0.35) ** 2;
  // Drift and shake move the picture inside the frame; a little base zoom gives them room so no edge shows.
  if (fx.drift && f.role === "scene") zoom *= 1 + fx.drift;
  if (fx.shake && f.role === "scene") zoom *= 1.03;
  return zoom;
}

/**
 * The zoom to draw: inside a transition the two scenes' zooms are mixed by the transition's progress, so the push-in
 * does not snap back at the cut in the middle of a dissolve (a drive clip on the far side counts as no zoom).
 */
export function introZoomAt(f: IntroFrame, blend?: IntroBlend | null): number {
  if (!blend) return introZoom(f);
  if (blend.leave !== null) return 1 + (introZoom(blend.out) - 1) * blend.leave;
  return introZoom(blend.out) * (1 - blend.progress) + introZoom(blend.in) * blend.progress;
}

export function drawIntroFx(ctx: Ctx, w: number, h: number, f: IntroFrame, project: Project, scratch: { a: Canvas; b: Canvas }, blend?: IntroBlend | null) {
  const { fx } = f.style;
  const frameNo = Math.floor(f.introT * 60);
  // How much of the look still shows: all of it inside the intro, then fading in step with the picture as the intro
  // hands over to the video — the title, the dim and the bars leave exactly as fast as the card's footage does.
  const leave = blend?.leave ?? 1;
  const card = cardSettings(project.intro.card);
  const cardIn = ease(f.local / Math.max(0.01, card.fade));
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.filter = "none";
  const zoom = introZoomAt(f, blend) * (project.intro.zoom ?? 1);
  const glitch = fx.glitch && f.role === "scene" && f.local < fx.glitch ? 1 - f.local / fx.glitch : 0;
  const blur = f.role === "card" && card.blur ? Math.min(h * 0.006, 24) * ease(f.local / Math.max(0.01, card.fade * 1.2)) * leave : 0;
  // Pan (Ken Burns) and shake slide the zoomed picture within its own headroom.
  let offX = 0, offY = 0;
  if (fx.drift && f.role === "scene") {
    const p = ease(f.local / Math.max(0.01, f.length)) - 0.5; // −0.5 … +0.5 across the scene
    const dir = f.index % 3;
    if (dir === 2) offY = -p * fx.drift * h;
    else offX = (dir === 0 ? -1 : 1) * p * fx.drift * w;
  }
  if (fx.shake && f.role === "scene" && f.local < fx.shake) {
    const s = (1 - f.local / fx.shake) ** 2 * w * 0.012;
    offX += (hash(frameNo * 7 + 1) - 0.5) * 2 * s;
    offY += (hash(frameNo * 7 + 2) - 0.5) * 2 * s;
  }
  if (zoom !== 1 || glitch > 0 || blur > 0.3 || offX !== 0 || offY !== 0) {
    const a = scratch.a.getContext("2d") as Ctx;
    a.save();
    a.globalCompositeOperation = "source-over";
    a.globalAlpha = 1;
    a.filter = "none";
    a.clearRect(0, 0, w, h);
    a.drawImage(ctx.canvas, 0, 0, w, h);
    a.restore();
    const dw = w * zoom, dh = h * zoom, dx = (w - dw) / 2 + offX, dy = (h - dh) / 2 + offY;
    if (glitch > 0) {
      // RGB split: green stays, red and blue slide apart; then a few horizontal slices jump sideways.
      const shift = w * 0.014 * glitch * (0.5 + hash(frameNo * 3 + 1));
      ctx.drawImage(scratch.a, dx, dy, dw, dh);
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = "#00ff00";
      ctx.fillRect(0, 0, w, h);
      const b = scratch.b.getContext("2d") as Ctx;
      b.clearRect(0, 0, w, h);
      b.drawImage(scratch.a, 0, 0, w, h);
      keepChannel(scratch.b, w, h, "#ff0000");
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(scratch.b, dx + shift, dy, dw, dh);
      b.clearRect(0, 0, w, h);
      b.drawImage(scratch.a, 0, 0, w, h);
      keepChannel(scratch.b, w, h, "#0000ff");
      ctx.drawImage(scratch.b, dx - shift, dy, dw, dh);
      ctx.globalCompositeOperation = "source-over";
      const slices = 2 + Math.round(glitch * 5);
      for (let k = 0; k < slices; k++) {
        const y = Math.floor(hash(frameNo * 11 + k * 3) * h), bh = Math.max(2, Math.floor(h * (0.02 + 0.06 * hash(frameNo * 13 + k * 5))));
        const off = (hash(frameNo * 17 + k * 7) - 0.5) * w * 0.08 * glitch;
        ctx.drawImage(scratch.a, 0, y, w, bh, off, y, w, bh);
      }
    } else {
      if (blur > 0.3) ctx.filter = `blur(${blur.toFixed(1)}px)`;
      ctx.drawImage(scratch.a, dx, dy, dw, dh);
      ctx.filter = "none";
    }
  }
  // the card: dim the footage and set the title on it, where and how the settings say
  if (f.role === "card" && leave > 0) {
    const fade = cardIn * leave;
    if (card.dim > 0) {
      ctx.fillStyle = `rgba(0,0,0,${(card.dim * fade).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
    const text = card.text.trim() || project.name;
    const sub = card.subtitle.trim();
    const px = Math.max(8, Math.round(h * card.size)), subPx = Math.round(px * 0.42);
    const rise = (1 - cardIn) * h * 0.025;
    const pos: TitlePosition = TITLE_POSITIONS.includes(card.position) ? card.position : "mc";
    const row = pos[0], col = pos[1];
    // Edges keep clear of the frame's sides and of the letterbox bars.
    const padX = w * 0.05, padY = Math.max(h * 0.06, h * (fx.letterbox ?? 0) + h * 0.03);
    const blockH = sub ? px + subPx * 1.6 : px;
    const x = col === "l" ? padX : col === "r" ? w - padX : w / 2;
    const mid = row === "t" ? padY + blockH / 2 : row === "b" ? h - padY - blockH / 2 : h / 2;
    const cy = sub ? mid - subPx * 0.9 : mid;
    const family = fontFamilyCss(card.font);
    ctx.textAlign = col === "l" ? "left" : col === "r" ? "right" : "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = px * 0.25;
    ctx.shadowOffsetY = px * 0.04;
    const c = ctx as Ctx & { letterSpacing?: string };
    if ("letterSpacing" in c) c.letterSpacing = "0.02em";
    ctx.globalAlpha = fade;
    ctx.fillStyle = card.color;
    ctx.font = `700 ${px}px ${family}`;
    ctx.fillText(text, x, cy + rise);
    if (sub) {
      ctx.globalAlpha = fade * 0.85;
      ctx.font = `400 ${subPx}px ${family}`;
      if ("letterSpacing" in c) c.letterSpacing = card.caps ? "0.12em" : "0.02em";
      ctx.fillText(card.caps ? sub.toUpperCase() : sub, x, cy + px * 0.85 + rise);
    }
    if ("letterSpacing" in c) c.letterSpacing = "0px";
    ctx.shadowColor = "transparent";
    ctx.globalAlpha = 1;
  }
  if (fx.vignette && leave > 0) {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) / 2);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, `rgba(0,0,0,${(fx.vignette * leave).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  if (fx.grain && leave > 0) {
    const pat = grainPattern(ctx);
    if (pat) {
      const s = Math.max(1, h / 1080);
      ctx.save();
      ctx.globalCompositeOperation = "overlay";
      ctx.globalAlpha = fx.grain * leave;
      ctx.translate(Math.floor(hash(frameNo * 5 + 2) * 192 * s), Math.floor(hash(frameNo * 5 + 3) * 192 * s));
      ctx.scale(s, s);
      ctx.fillStyle = pat;
      ctx.fillRect(-192 * 2, -192 * 2, w / s + 192 * 4, h / s + 192 * 4);
      ctx.restore();
    }
  }
  if (fx.lightLeak && leave > 0) {
    // A warm glow that drifts across the frame over the intro; screened on so it only lifts, never darkens.
    const t = f.introT;
    const cx = (0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t * 0.8))) * w;
    const cy = (0.3 + 0.2 * Math.sin(t * 0.6 + 1)) * h;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(w, h) * 0.55);
    const a = fx.lightLeak * leave;
    g.addColorStop(0, `rgba(255,186,96,${(0.5 * a).toFixed(3)})`);
    g.addColorStop(0.5, `rgba(255,120,60,${(0.18 * a).toFixed(3)})`);
    g.addColorStop(1, "rgba(255,120,60,0)");
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  if (fx.letterbox) {
    // The bars open out as the intro hands over: with the open ending they slide away across the dissolve.
    const bar = Math.round(h * fx.letterbox * leave);
    if (bar > 0) {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, bar);
      ctx.fillRect(0, h - bar, w, bar);
    }
  }
  if (fx.flash && f.role === "scene" && f.index > 0 && f.local < fx.flash) {
    ctx.fillStyle = `rgba(255,255,255,${((1 - f.local / fx.flash) ** 2).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
  // An opening reveal (project.opening) handles the first frames itself and must not start on black, so the style's
  // own fade-from-black is skipped while that reveal is running.
  const openingCovers = project.opening && project.opening.duration > 0 && f.introT < project.opening.duration;
  if (fx.fadeIn && f.introT < fx.fadeIn && !openingCovers) {
    ctx.fillStyle = `rgba(0,0,0,${(1 - f.introT / fx.fadeIn).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

/* ------------------------------------------------------------- picking */

export interface Moment {
  clipId: string;
  /** Where in the source the scene is centred on. */
  sourceTime: number;
  /** Where on the timeline that is (for the UI and for ordering). */
  timelineT: number;
  /** Liveliness from the scan (motion and contrast), when one ran. */
  score?: number;
}

/**
 * Candidate instants for the scenes: `count` equal windows across the main content, skipping `margin` of it at
 * each end (the parking lot and the arrival), with `perWindow` instants spread inside each window. Each instant
 * needs `needSeconds` of footage around it within its clip, else it slides to where there is.
 */
export function introCandidates(main: PlacedClip[], count: number, perWindow: number, needSeconds: number, margin = 0.06): Moment[][] {
  if (!main.length || count < 1 || perWindow < 1) return [];
  const t0 = main[0].start, t1 = main[main.length - 1].end, len = t1 - t0;
  if (len <= 0) return [];
  const a = t0 + len * margin, span = len * (1 - 2 * margin);
  const wlen = span / count;
  const out: Moment[][] = [];
  for (let i = 0; i < count; i++) {
    const window: Moment[] = [];
    for (let j = 0; j < perWindow; j++) {
      const t = a + wlen * (i + (j + 0.5) / perWindow);
      const clip = main.find((c) => t >= c.start && t < c.end) ?? main[main.length - 1];
      const speed = clipSpeed(clip);
      const lead = needSeconds * speed * 0.3, tail = needSeconds * speed - lead;
      let src = clip.in + (t - clip.start) * speed;
      src = Math.min(src, clip.out - tail);
      src = Math.max(src, clip.in + lead);
      if (src < clip.in) src = clip.in;
      if (src > clip.out) src = clip.out;
      window.push({ clipId: clip.id, sourceTime: src, timelineT: clip.start + (src - clip.in) / speed });
    }
    out.push(window);
  }
  return out;
}

/** One moment per window: the liveliest when scores are known, else the middle one. */
export function pickMoments(windows: Moment[][]): Moment[] {
  return windows
    .filter((w) => w.length)
    .map((w) => {
      if (w.every((m) => typeof m.score === "number")) return w.reduce((best, m) => (m.score! > best.score! ? m : best), w[0]);
      return w[Math.floor(w.length / 2)];
    });
}

/** Liveliness: motion between two frames a beat apart, and contrast within the frame, each normalised over the whole set. */
export function scoreMoments(windows: Moment[][], stats: Map<Moment, { motion: number; contrast: number }>): Moment[][] {
  const all = windows.flat();
  const maxM = Math.max(1e-6, ...all.map((m) => stats.get(m)?.motion ?? 0)), maxC = Math.max(1e-6, ...all.map((m) => stats.get(m)?.contrast ?? 0));
  return windows.map((w) =>
    w.map((m) => {
      const s = stats.get(m);
      return s ? { ...m, score: 0.6 * (s.motion / maxM) + 0.4 * (s.contrast / maxC) } : m;
    }),
  );
}

/* ------------------------------------------------------------- building */

const strip = (c: PlacedClip | Clip): Clip => {
  const { start, end, index, ...rest } = c as PlacedClip;
  void start;
  void end;
  void index;
  return rest;
};

/** A scene clip lifted from `source` around `sourceTime`, `seconds` long on the timeline at the style's speed. */
/** Source seconds kept beyond each edge of a scene: half the style's transition at the scene's speed, plus the margin. */
export const sceneHandle = (style: IntroStyle) => ((style.transition?.duration ?? 0) / 2) * style.speed + HANDLE_MARGIN;

/** The shortest a scene may be for its style: longer than the transition between scenes, with a steady part left. */
export const minSceneSeconds = (style: IntroStyle) => Math.max(0.3, (style.transition?.duration ?? 0) + 0.3);

/** Source seconds a candidate moment must have around it: the scene itself plus the handles its transitions use. */
export const sceneFootage = (style: IntroStyle, seconds: number) => Math.max(seconds, minSceneSeconds(style)) * style.speed + 2 * sceneHandle(style);

function sceneClip(project: Project, source: Clip, sourceTime: number, seconds: number, style: IntroStyle): Clip {
  const media = project.media[source.media];
  const need = Math.max(seconds, minSceneSeconds(style)) * style.speed;
  const lead = need * 0.3;
  // Keep the transition's handles inside the footage, unless the clip is too short for that.
  const h = sceneHandle(style);
  const lo0 = Math.max(0, source.in), hi0 = Math.min(media?.duration ?? source.out, source.out);
  const lo = hi0 - lo0 >= need + 2 * h ? lo0 + h : lo0, hi = hi0 - lo0 >= need + 2 * h ? hi0 - h : hi0;
  let start = sourceTime - lead;
  if (start + need > hi) start = hi - need;
  if (start < lo) start = lo;
  const out = Math.min(hi, start + need);
  const clip: Clip = { id: newId(), media: source.media, in: start, out, transform: { ...source.transform, crop: { ...source.transform.crop } }, grade: { ...source.grade }, gainDb: source.gainDb, muted: !project.intro.keepAudio, introRole: "scene", introSeconds: seconds };
  if (style.speed !== 1) clip.speed = style.speed;
  return clip;
}

/** The title card: the last scene's footage carrying on at 1× under the dimmed title. */
function cardClip(project: Project, after: Clip, seconds: number, id = newId()): Clip {
  const media = project.media[after.media];
  const hi = media?.duration ?? after.out;
  let start = after.out;
  if (start + seconds > hi) start = Math.max(0, hi - seconds);
  return { id, media: after.media, in: start, out: Math.min(hi, start + seconds), transform: { ...after.transform, crop: { ...after.transform.crop } }, grade: { ...after.grade }, gainDb: after.gainDb, muted: !project.intro.keepAudio, introRole: "card" };
}

/**
 * Every intro edit ends here: the scenes get the style's speed (keeping their timeline length) and transitions,
 * the card is rebuilt to carry on from the last scene at the settings' length (keeping its id), and the first
 * clip of the drive gets the outro cut. Without scenes there is no intro at all.
 */
function stampStyle(scenes: Clip[], main: Clip[], project: Project, cardId?: string): Clip[] {
  const style = introStyleFor(project);
  const restyled = scenes
    .filter((c) => c.introRole === "scene")
    .map((c, i) => {
      // The scene keeps its intended timeline length at the style's speed — never shorter than the style's transition
      // allows — and keeps the transition's handles inside the footage; when the footage runs out it slides back.
      const need = Math.max(c.introSeconds ?? clipLength(c), minSceneSeconds(style)) * style.speed;
      const h = sceneHandle(style);
      const hi0 = project.media[c.media]?.duration ?? c.out;
      const hi = hi0 >= need + 2 * h ? hi0 - h : hi0, lo = hi0 >= need + 2 * h ? h : 0;
      let start = Math.max(lo, c.in);
      if (start + need > hi) start = Math.max(lo, hi - need);
      const next: Clip = { ...c, in: start, out: Math.min(hi0, start + need), muted: !project.intro.keepAudio };
      delete next.speed;
      if (style.speed !== 1) next.speed = style.speed;
      delete next.transitionIn;
      delete next.joinedToPrevious;
      if (i > 0 && style.transition) next.transitionIn = { ...style.transition };
      return next;
    });
  const mainOut = main.map((c) => ({ ...c }));
  if (!restyled.length) {
    if (mainOut[0]) delete mainOut[0].transitionIn;
    return mainOut;
  }
  const cards: Clip[] = [];
  if (hasCard(project.intro.card)) {
    const card = cardClip(project, restyled[restyled.length - 1], project.intro.card.seconds, cardId);
    if (style.transition) card.transitionIn = { ...style.transition };
    cards.push(card);
  }
  if (mainOut[0]) {
    delete mainOut[0].joinedToPrevious;
    // The look's own ending, or opening out: a dissolve, across which the title fades and the bars slide away.
    mainOut[0].transitionIn = project.intro.outro === "open" ? { kind: "dissolve", duration: style.outro.duration } : { ...style.outro };
  }
  return [...restyled, ...cards, ...mainOut];
}

/** The intro's scenes, the drive, and the card's id (so a rebuilt card keeps its thumbnail and key). */
function parts(project: Project): { scenes: Clip[]; main: Clip[]; cardId?: string } {
  const placed = placeClips(project.clips);
  const region = introRegion(placed);
  return { scenes: region?.scenes.map(strip) ?? [], main: mainClips(placed).map(strip), cardId: region?.card?.id };
}

/** Scenes at the chosen moments (in timeline order), the card, then the drive — replacing any intro already there. */
export function buildIntro(project: Project, moments: Moment[], sceneSeconds = sceneSecondsFor(project)): Clip[] {
  const style = introStyleFor(project);
  const { main, cardId } = parts(project);
  // The scenes keep the moments' own order: the auto-picker already hands them over in timeline order, and an imported
  // template lists them in the order the user arranged, so re-importing never reshuffles a hand-ordered intro.
  const scenes: Clip[] = [];
  for (const m of moments) {
    const source = main.find((c) => c.id === m.clipId);
    if (!source) continue;
    scenes.push(sceneClip(project, source, m.sourceTime, sceneSeconds, style));
  }
  return stampStyle(scenes, main, project, cardId);
}

/** Re-stamp the current style (after the style, card or audio setting changed). */
export function restyleIntro(project: Project): Clip[] {
  const { scenes, main, cardId } = parts(project);
  if (!scenes.length) return project.clips;
  return stampStyle(scenes, main, project, cardId);
}

/** Add a scene taken from the drive at a timeline instant (inside the main content) to the end of the intro. */
export function addSceneAt(project: Project, t: number, sceneSeconds = sceneSecondsFor(project)): Clip[] | null {
  const placed = placeClips(project.clips);
  const under = mainClips(placed).find((c) => t >= c.start && t < c.end);
  if (!under) return null;
  const { scenes, main, cardId } = parts(project);
  const scene = sceneClip(project, strip(under), under.in + (t - under.start) * clipSpeed(under), sceneSeconds, introStyleFor(project));
  return stampStyle([...scenes, scene], main, project, cardId);
}

/** Drop the intro; the drive starts the file again. */
export function removeIntro(clips: Clip[]): Clip[] {
  const main = mainClips(placeClips(clips)).map(strip);
  if (main[0]) {
    const first = { ...main[0] };
    delete first.transitionIn;
    main[0] = first;
  }
  return main;
}

/** Remove one scene from the intro (the last one takes the intro with it). */
export function removeScene(project: Project, clipId: string): Clip[] {
  const { scenes, main, cardId } = parts(project);
  return stampStyle(scenes.filter((c) => c.id !== clipId), main, project, cardId);
}

/** Move a scene earlier or later in the intro. */
export function moveScene(project: Project, clipId: string, dir: -1 | 1): Clip[] {
  const { scenes, main, cardId } = parts(project);
  const i = scenes.findIndex((c) => c.id === clipId), j = i + dir;
  if (i < 0 || j < 0 || j >= scenes.length) return project.clips;
  [scenes[i], scenes[j]] = [scenes[j], scenes[i]];
  return stampStyle(scenes, main, project, cardId);
}

/** Move a scene to sit just before another scene (or to the end when `beforeId` is null) — for drag-and-drop reordering. */
export function reorderScene(project: Project, clipId: string, beforeId: string | null): Clip[] {
  const { scenes, main, cardId } = parts(project);
  const i = scenes.findIndex((c) => c.id === clipId);
  if (i < 0 || beforeId === clipId) return project.clips;
  const rest = scenes.filter((c) => c.id !== clipId);
  const at = beforeId === null ? rest.length : rest.findIndex((c) => c.id === beforeId);
  if (at < 0) return project.clips;
  const next = [...rest.slice(0, at), scenes[i], ...rest.slice(at)];
  if (next.every((c, k) => c.id === scenes[k].id)) return project.clips;
  return stampStyle(next, main, project, cardId);
}

/** Set a scene's timeline length, keeping its start in the source where the footage allows; the card follows. */
export function setSceneSeconds(project: Project, clipId: string, seconds: number): Clip[] {
  const { scenes, main, cardId } = parts(project);
  const next = scenes.map((c) => (c.id === clipId ? { ...c, introSeconds: Math.max(0.3, seconds) } : c));
  return stampStyle(next, main, project, cardId);
}

/** Titles and the export range sit on the drive: when the intro changes length they move with it. */
export function shiftAfterIntro(project: Project, delta: number): Project {
  if (!delta) return project;
  const titles = project.titles.map((t) => ({ ...t, start: Math.max(0, t.start + delta) }));
  const range = project.export.range ? { from: Math.max(0, project.export.range.from + delta), to: Math.max(0, project.export.range.to + delta) } : null;
  return { ...project, titles, export: { ...project.export, range } };
}

/** The intro's shape in words. */
export function describeIntro(project: Project): string | null {
  const region = introRegion(placeClips(project.clips));
  if (!region) return null;
  const style = introStyle(project.intro.style);
  const scenes = region.scenes.length;
  const sceneLen = region.scenes.reduce((a, c) => a + (c.end - c.start), 0);
  const parts = [`${scenes} scene${scenes === 1 ? "" : "s"} (${sceneLen.toFixed(1)} s)`];
  if (region.card) parts.push(`title card ${(region.card.end - region.card.start).toFixed(1)} s`);
  return `${style.name}: ${parts.join(" + ")} = ${region.end.toFixed(1)} s before the main video${project.intro.outro === "open" ? ", opening out to the full frame at the end" : ""}`;
}
