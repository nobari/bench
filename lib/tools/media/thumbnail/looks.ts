/**
 * Thumbnail Studio colour: the photo looks, the tone controls, the eight-band colour mixer and the shadow /
 * highlight tints, as one pure pass over RGBA pixels. Nothing here touches the DOM, so it runs in Node for tests
 * and on any canvas' ImageData in the browser.
 */

/** [name, centre hue in degrees, swatch]. The mixer blends between neighbouring bands. */
export const HUE_BANDS: readonly (readonly [string, number, string])[] = [
  ["Red", 0, "#ed4c42"],
  ["Orange", 30, "#fa933d"],
  ["Yellow", 58, "#f4cf38"],
  ["Green", 114, "#50a566"],
  ["Aqua", 178, "#38bfbd"],
  ["Blue", 222, "#417be1"],
  ["Purple", 273, "#9961d1"],
  ["Pink", 320, "#de5aa0"],
];

export interface Grade {
  /** A look id from LOOKS; "natural" is the identity. */
  look: string;
  /** Look strength, 0–100. */
  mix: number;
  exposure: number;
  contrast: number;
  sat: number;
  temp: number;
  shadows: number;
  lights: number;
  tint: number;
  fade: number;
  /** Eight bands × (hue −60…60, saturation −100…100, brightness −100…100). */
  bands: number[];
  darkTone: string;
  brightTone: string;
  darkAmount: number;
  brightAmount: number;
}

export const TONE_CONTROLS: readonly { key: "exposure" | "contrast" | "sat" | "temp" | "shadows" | "lights" | "tint" | "fade"; label: string; min: number; max: number }[] = [
  { key: "exposure", label: "Exposure", min: -70, max: 70 },
  { key: "contrast", label: "Contrast", min: -70, max: 70 },
  { key: "sat", label: "Saturation", min: -100, max: 100 },
  { key: "temp", label: "Warmth", min: -70, max: 70 },
  { key: "shadows", label: "Shadows", min: -70, max: 70 },
  { key: "lights", label: "Highlights", min: -70, max: 70 },
  { key: "tint", label: "Tint", min: -70, max: 70 },
  { key: "fade", label: "Black fade", min: 0, max: 70 },
];

export function defaultGrade(): Grade {
  return { look: "natural", mix: 100, exposure: 0, contrast: 0, sat: 0, temp: 0, shadows: 0, lights: 0, tint: 0, fade: 0, bands: new Array(24).fill(0), darkTone: "#00647a", brightTone: "#ffb04d", darkAmount: 0, brightAmount: 0 };
}

/**
 * A channel profile: a six-stop luminance ramp (or none), overall chroma, per-band hue shifts, per-band chroma and
 * optional per-band lightness. These drive the Vivid, Cinema, Pastel, Bold and Accent looks.
 */
type Profile = readonly [ramp: string | null, chroma: number, rot: readonly number[], sat: readonly number[], light: readonly number[]];

export interface Look {
  id: string;
  name: string;
  group: string;
  /** Contrast, saturation, warmth, exposure, shadow lift, cool shadows, warm highlights, magenta bias. */
  v: readonly number[];
  /** Tints laid into the lows and the highs. */
  lo?: string;
  hi?: string;
  profile?: Profile;
}

const slug = (name: string) => name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

type Row = readonly [string, number, number, number, number, number, number, number, number, string?, string?];
const TONE_ROWS: readonly (readonly [string, readonly Row[]])[] = [
  ["Original", [
    ["Natural", 0, 0, 0, 0, 0, 0, 0, 0],
    ["Tokyo rain", 14, 12, -6, 0, -1, 26, 12, 4],
    ["Golden hour", 8, 10, 21, 4, 2, 5, 28, 2],
    ["Tea fields", 10, 16, -2, 3, 0, 6, 14, -9],
    ["Blue hour", 9, -5, -17, -2, 5, 23, 4, 6],
    ["Maple road", 16, 15, 14, 0, -3, 9, 28, 6],
    ["Silver mist", -8, -24, -7, 7, 15, 10, 5, 1],
    ["Night drive", 22, -4, -10, -6, -2, 23, 9, 12],
    ["Monochrome", 18, -100, 0, 1, 2, 0, 0, 0],
  ]],
  ["Coast", [
    ["Seto blue", 12, 9, -6, 3, 7, 9, 1, -5, "#056c86", "#ffe7bd"],
    ["Sea glass", -3, -7, -7, 5, 13, 3, 0, -8, "#1d867d", "#d5f7ea"],
    ["Pacific sun", 17, 18, 3, 4, -3, 14, 9, 1, "#185fa7", "#fff0be"],
    ["Island gold", 6, 5, 16, 5, 8, 6, 18, 1, "#547f78", "#ffc762"],
    ["Storm coast", 24, -20, -11, -6, 6, 10, -2, -2, "#134875", "#d0ebff"],
    ["Pink horizon", 5, 1, 3, 7, 9, 6, 8, 16, "#615572", "#ffbcb8"],
  ]],
  ["Seasons", [
    ["Sakura", -6, 4, 3, 6, 16, 0, 1, 16, "#975875", "#ffc9cd"],
    ["Fresh green", 10, 14, 2, 3, 7, 2, 9, -20, "#32634c", "#eaffac"],
    ["Summer sky", 16, 22, -4, 6, 1, 12, 8, 3, "#1b609a", "#fff8cf"],
    ["Kinmokusei", 9, 8, 10, 3, 9, 0, 19, -7, "#64643a", "#ffac36"],
    ["Crimson fall", 20, 23, 10, -1, 2, 5, 18, 13, "#6d231f", "#ffb25d"],
    ["First snow", -1, -31, -8, 10, 6, 12, 0, 4, "#4579a7", "#ebf9ff"],
  ]],
  ["Night", [
    ["Shibuya", 22, 22, -9, -4, 5, 19, -4, 24, "#392595", "#fe68ac"],
    ["Midnight", 25, -18, -19, -10, -6, 12, 0, 7, "#111f69", "#8ecfff"],
    ["City gold", 14, -3, 11, -5, -10, 18, 33, 5, "#0c384e", "#ffbb4d"],
    ["Neon mint", 20, 10, -12, -3, 1, 21, 0, -17, "#005960", "#94ffcf"],
    ["Violet dusk", 7, 7, -9, 1, 9, 3, 7, 22, "#57268e", "#ffb485"],
    ["Tail lights", 24, 12, 2, -8, -4, 6, 6, 19, "#392535", "#ff6757"],
  ]],
  ["Film", [
    ["Teal & amber", 18, -3, 3, 1, 1, 22, 30, 1, "#00616a", "#ffa246"],
    ["35mm", 8, -16, 7, 1, 18, 4, 8, -3, "#325244", "#ffd283"],
    ["Sepia", 7, -86, 18, 1, 15, 0, 12, 3, "#65432e", "#e8c398"],
    ["Noir", 35, -100, 0, -5, -4, 0, 0, 0],
    ["Matte print", -9, -11, 4, 4, 24, 0, 9, 7, "#775576", "#ffefd7"],
    ["Cold chrome", 23, -43, -6, 2, 6, 12, 0, 5, "#245576", "#e6faff"],
  ]],
];

type ProfileRow = readonly [string, string | null, number, (readonly number[])?, (readonly number[])?, (readonly number[])?];
const PROFILE_ROWS: readonly (readonly [string, readonly ProfileRow[]])[] = [
  ["Vivid", [
    ["Fuji blue", "07131e 1b2e44 4b647b 92a9b8 d0ddec f9feff", 1.1, [0, 0, 0, 8, 13, 6, 0, 0], [1, 1, 1, 0.94, 1.2, 1.21, 0.94, 1], [0, 0, 0, -0.04, -0.1, -0.13]],
    ["Coral sea", "052528 074345 397876 91b1a4 f6cfaa fffae6", 1.02, [8, -10, -12, 24, -5, -29, -14, 6], [1.2, 1.22, 0.93, 0.8, 0.95, 0.98, 0.8, 1]],
    ["Travel print", "080d15 1d262d 57565a b29e86 efd4ad fff9df", 1.32, [0, -4, -5, -17, 0, 3, 3, 0], [1.12, 1.07, 1.06, 0.97, 1, 1, 0.83, 0.86]],
    ["Tea garden", "051b17 193929 4a7046 91b77a e0e6ac fffce4", 1, [0, 0, 9, 14, 0, -7, 0, 0], [0.65, 0.92, 1.15, 1.18, 0.86, 0.75, 0.58, 0.58], [0, 0, 0.11, 0.08]],
    ["Citrus sun", "1a1011 3b2c20 89562a d39d48 ffdd87 fffce6", 0.9, [12, 3, -8, -16, 12, -20, 0, 8], [1.3, 1.25, 1.18, 0.65, 0.77, 1, 0.9, 1]],
    ["Clear air", "07161b 243a44 566e79 9caeb6 dbe7ed ffffff", 0.96, [0, 5, 2, 0, 4, -9, 0, 0], [1.1, 1.1, 1, 0.95, 1.1, 1.2, 0.83, 0.8]],
  ]],
  ["Cinema", [
    ["Desert road", "140d10 382020 834735 d79159 f9c98d fff2cd", 0.73, [6, -3, -15, -34, -8, -3, 0, 0], [1.34, 1.25, 1, 0.65, 0.75, 0.83, 0.6, 0.9]],
    ["Pacific film", "03151b 113238 195760 728e87 dfb882 fde8ba", 1.05, [6, 0, -13, 35, -4, -20, 0, 0], [1.27, 1.15, 0.65, 0.42, 0.71, 0.63, 0.6, 0.8]],
    ["Steel rain", "0b101b 182232 394660 7989a5 bfcedb f8faf8", 0.54, [0, 0, 0, 0, 15, 3, 0, 0], [1.45, 1.3, 0.84, 0.7, 0.8, 1.05, 0.87, 0.9]],
    ["Neon noir", "10051e 201136 392962 725e99 e98490 fff0c6", 1.14, [-15, -10, -9, 27, 8, 13, 14, 4], [1.18, 1, 0.72, 0.48, 1.15, 1, 1.18, 1.4]],
    ["Autumn film", "101216 352625 743e32 b46639 edb573 fff5db", 0.87, [-6, -13, -25, -48, 0, -10, 0, 0], [1.18, 1.24, 1.25, 0.91, 0.6, 0.65, 0.72, 1]],
    ["Bleach bypass", "050909 131717 484746 9d9e9e e6e8e3 fffff8", 0.46, [0, 0, 0, 0, 0, 0, 0, 0], [1.15, 1.1, 1, 0.72, 0.82, 0.91, 0.78, 0.93]],
  ]],
  ["Pastel", [
    ["Peach milk", "48303a 79525c c0827c efb1a3 ffdbc1 fff9e1", 0.65, [1, -6, -8, -16, 4, -14, 0, 9]],
    ["Lavender", "302c50 554f77 9383a7 c4b4ce ebdeef fff5fc", 0.68, [-4, -12, -10, 12, 16, 19, 0, 0]],
    ["Powder sky", "1d354b 345c79 739ab5 a7cce0 d4edf4 ffffff", 0.62, [0, 6, 0, 10, 0, -8, 0, 0]],
    ["Mint glass", "183931 366056 719a87 a1c8b4 d3e8c6 fffeeb", 0.64, [0, -4, -9, 14, 0, -28, 0, 0]],
    ["Honey fade", "40291c 735239 a78254 deb780 f6deb0 fff6e5", 0.63, [0, 4, -7, -13, 0, -12, 0, 0]],
    ["Rose mist", "422438 854663 c37d92 eab1bb fcdce2 fff8ed", 0.57, [-15, -9, -3, 0, 12, 10, 0, 0]],
  ]],
  ["Bold", [
    ["Cobalt", "050524 0b1c56 1134a3 3763dc 98c9fe fffbff", 0.64, [0, 2, 0, 0, 28, 10, 0, 0], [1.5, 1, 0.9, 0.36, 0.78, 0.84, 1, 1]],
    ["Ember", "0e0707 2b1014 70231c d45329 ff9c39 fff5c1", 0.49, [0, -7, -11, -20, 0, 0, 0, 0]],
    ["Jade black", "010f0d 032920 07513e 45896b bbcd85 fff1cb", 0.56, [4, 3, -6, 24, -6, -23, 0, 0]],
    ["Ink & gold", "080f1a 152333 344154 9e7845 f1b843 fff6cb", 0.38, [0, 1, 0, 3, 0, -10, 0, 0]],
    ["Berry dusk", "190b25 391241 752a61 b15474 f5a18c fff1dd", 0.7, [-5, 0, -6, 0, 13, 22, 12, 0]],
    ["Carbon", "060607 15161a 36383f 73757e c1c4cd fdfdfb", 0.12],
  ]],
  ["Accent", [
    ["Red lights", null, 1, [], [1.28, 0.13, 0, 0, 0, 0, 0, 0.26]],
    ["Amber only", null, 1, [], [0.28, 1.2, 1.08, 0, 0, 0, 0, 0]],
    ["Green only", null, 1, [], [0, 0, 0.35, 1.22, 0.08, 0, 0, 0]],
    ["Blue only", null, 1, [], [0, 0, 0, 0, 0.76, 1.12, 0.24, 0]],
    ["Pink lights", null, 1, [], [0.36, 0, 0, 0, 0, 0.06, 0.76, 1.4]],
    ["Red & blue", null, 1, [], [1.25, 0.14, 0, 0, 0.52, 1.12, 0.13, 0.25]],
  ]],
];

const ZERO = [0, 0, 0, 0, 0, 0, 0, 0] as const;

export const LOOKS: readonly Look[] = [
  ...TONE_ROWS.flatMap(([group, rows]) => rows.map(([name, ...rest]): Look => ({ id: slug(name), name, group, v: rest.slice(0, 8) as number[], lo: rest[8] as string | undefined, hi: rest[9] as string | undefined }))),
  ...PROFILE_ROWS.flatMap(([group, rows]) => rows.map(([name, ramp, chroma, rot = [], sat = [], light = []]): Look => ({ id: slug(name), name, group, v: ZERO, profile: [ramp, chroma, rot, sat, light] }))),
];
export const LOOK_GROUPS: readonly string[] = [...TONE_ROWS.map(([g]) => g), ...PROFILE_ROWS.map(([g]) => g)];
const LOOK_BY_ID = new Map(LOOKS.map((l) => [l.id, l]));
export const lookById = (id: string): Look => LOOK_BY_ID.get(id) ?? LOOKS[0];

/** Six ready shadow / highlight pairs for the split tint. */
export const SPLIT_PAIRS: readonly (readonly [string, string, string])[] = [
  ["Coast", "#00647a", "#ffb04d"],
  ["Dusk", "#512e89", "#ff9485"],
  ["Forest", "#125639", "#f8d455"],
  ["Ice", "#233a81", "#9ce7fd"],
  ["Rose", "#662941", "#ffd6b3"],
  ["Neon", "#1333a2", "#fe34a0"],
];

export function hexRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [v >> 16, (v >> 8) & 255, v & 255];
}

const mixerOn = (g: Grade) => g.bands.some((b) => b !== 0);
const toneOn = (g: Grade) => TONE_CONTROLS.some((t) => g[t.key] !== 0);

/** True when the grade leaves every pixel alone, so the pass can be skipped. */
export function gradeIsNeutral(g: Grade): boolean {
  return !mixerOn(g) && !g.darkAmount && !g.brightAmount && !(g.look !== "natural" && g.mix) && !toneOn(g);
}

function huePoint(degree: number): readonly number[] {
  const a = ((degree + 720) % 360) / 60;
  const u = 1 - Math.abs((a % 2) - 1);
  return [[1, u, 0], [u, 1, 0], [0, 1, u], [0, u, 1], [u, 0, 1], [1, 0, u]][Math.floor(a) % 6];
}

/** The hue-keyed pass: a look's channel profile plus the colour mixer, keyed on each pixel's own hue. */
function channelPass(data: Uint8ClampedArray, g: Grade, look: Look): void {
  const preset = look.profile && g.mix ? look.profile : null;
  if (!preset && !mixerOn(g)) return;
  const amount = preset ? g.mix / 100 : 0;
  const [ramp, chroma, rot, sat, light] = preset ?? [null, 1, [], [], []];
  const stops = ramp ? ramp.split(" ").map((hex) => hexRgb("#" + hex)) : null;
  const luminance = new Float32Array(256 * 3);
  if (stops)
    for (let y = 0; y <= 255; y++) {
      const t = y / 51;
      const j = Math.min(4, t | 0);
      const f = t - j;
      for (let k = 0; k < 3; k++) luminance[y * 3 + k] = amount * (stops[j][k] * (1 - f) + stops[j + 1][k] * f - y);
    }
  const lut = new Float32Array(720 * 3);
  for (let h = 0, j = 0; h < 720; h++) {
    const deg = h * 0.5;
    while (j < 7 && deg >= HUE_BANDS[j + 1][1]) j++;
    const next = (j + 1) % 8;
    const t = (deg - HUE_BANDS[j][1]) / ((next ? HUE_BANDS[next][1] : 360) - HUE_BANDS[j][1]);
    const blend = (a: number, b: number) => a + (b - a) * t;
    const pair = (a: readonly number[], d: number) => blend(a[j] ?? d, a[next] ?? d);
    const band = (k: number) => blend(g.bands[j * 3 + k], g.bands[next * 3 + k]);
    const col = huePoint(deg + pair(rot, 0) * amount + band(0));
    const scale = (1 + (chroma * pair(sat, 1) - 1) * amount) * (1 + band(1) * 0.01);
    const lift = band(2) * 0.005 + pair(light, 0) * amount;
    const gray = col[0] * 0.2126 + col[1] * 0.7152 + col[2] * 0.0722;
    for (let k = 0; k < 3; k++) lut[h * 3 + k] = (col[k] - gray) * scale + lift;
  }
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const gr = data[i + 1];
    const b = data[i + 2];
    const mx = Math.max(r, gr, b);
    const span = mx - Math.min(r, gr, b);
    const y = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    const idx = ((y + 0.5) | 0) * 3;
    let h = 0;
    if (span) {
      h = mx === r ? (gr - b) / span : mx === gr ? 2 + (b - r) / span : 4 + (r - gr) / span;
      h = (Math.floor((h < 0 ? h + 6 : h) * 120 + 0.5) % 720) * 3;
    }
    data[i] = y + luminance[idx] + span * lut[h];
    data[i + 1] = y + luminance[idx + 1] + span * lut[h + 1];
    data[i + 2] = y + luminance[idx + 2] + span * lut[h + 2];
  }
}

/** Apply the whole grade to RGBA pixels in place. Alpha is left alone. */
export function gradePixels(d: Uint8ClampedArray, g: Grade): void {
  if (gradeIsNeutral(g)) return;
  const look = lookById(g.look);
  const v = look.v;
  const a = g.mix / 100;
  const ct = 1 + (g.contrast + v[0] * a) / 100;
  const sa = 1 + (g.sat + v[1] * a) / 100;
  const te = (g.temp + v[2] * a) * 0.64;
  const exp = Math.pow(2, (g.exposure + v[3] * a) / 65);
  const low = g.shadows * 0.78 + v[4] * a;
  const high = g.lights * 0.78;
  const cool = v[5] * a;
  const warm = v[6] * a;
  const pink = (g.tint + v[7] * a) * 0.6;
  // Shadow and highlight tints are independent of the look strength.
  const tintStops: { d: number[]; bright: boolean }[] = [];
  const tintStop = (hex: string, weight: number, bright: boolean) => {
    if (!weight) return;
    const col = hexRgb(hex);
    const luma = col[0] * 0.2126 + col[1] * 0.7152 + col[2] * 0.0722;
    tintStops.push({ d: col.map((x) => (x - luma) * weight), bright });
  };
  if (look.lo) tintStop(look.lo, a * 0.25, false);
  if (look.hi) tintStop(look.hi, a * 0.25, true);
  tintStop(g.darkTone, g.darkAmount / 210, false);
  tintStop(g.brightTone, g.brightAmount / 210, true);
  const rr = new Float32Array(256);
  const gg = new Float32Array(256);
  const bb = new Float32Array(256);
  const gain = exp * ct * sa;
  for (let i = 0; i <= 255; i++) {
    const lo = (1 - i / 255) ** 2;
    const hi = (i / 255) ** 2;
    const amount = (i * exp - 121) * ct + 121 - i * gain + low * lo + high * hi + g.fade * 0.6 * (1 - i / 255);
    const mask = 0.32 + 0.68 * Math.sin((i / 255) * Math.PI);
    rr[i] = amount + mask * (te + pink * 0.5) + hi * warm - lo * cool * 0.6;
    gg[i] = amount + mask * (te * 0.13 - pink * 0.65) + lo * cool * 0.42 + hi * warm * 0.13;
    bb[i] = amount + mask * (-te + pink * 0.5) + lo * cool - hi * warm * 0.8;
    for (const { d: t, bright } of tintStops) {
      const strength = (bright ? hi : lo) * (0.46 + 0.94 * Math.sin((Math.PI * i) / 255));
      rr[i] += t[0] * strength;
      gg[i] += t[1] * strength;
      bb[i] += t[2] * strength;
    }
  }
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const gr = d[i + 1];
    const b = d[i + 2];
    const y = (54 * r + 183 * gr + 19 * b) >> 8;
    d[i] = r * gain + rr[y];
    d[i + 1] = gr * gain + gg[y];
    d[i + 2] = b * gain + bb[y];
  }
  channelPass(d, g, look);
}

/** WCAG relative luminance of a #rrggbb colour. */
export function luminance(hex: string): number {
  const [r, g, b] = hexRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrastRatio = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
