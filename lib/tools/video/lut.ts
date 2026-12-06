/**
 * Colour: .cube LUT parsing and sampling, the DJI D-Log / D-Log M → Rec.709
 * conversions (modelled on DJI's own LUT), and the exposure / white balance / contrast / saturation
 * adjustments — as pure maths (used by tests and the CPU preview) and as a
 * GLSL fragment shader (used for every frame on export and proxy playback).
 */

import { isFileLutKind, type FileLutKind, type Grade, type LutKind, type MathLutKind } from "./project";

export interface Lut3D {
  size: number;
  /** size³ × 3 floats, R fastest then G then B (the .cube order). */
  data: Float32Array;
  title: string;
}

/** Parse Adobe/Resolve .cube text (3D only). */
export function parseCube(text: string): Lut3D {
  let size = 0, title = "";
  const values: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (/^TITLE/i.test(line)) title = line.replace(/^TITLE\s*/i, "").replace(/^"|"$/g, "");
    else if (/^LUT_3D_SIZE/i.test(line)) size = Number(line.split(/\s+/)[1]);
    else if (/^LUT_1D_SIZE/i.test(line)) throw new Error("1D LUTs aren't supported — use a 3D .cube file.");
    else if (/^(DOMAIN_MIN|DOMAIN_MAX|LUT_3D_INPUT_RANGE)/i.test(line)) continue;
    else if (/^[-\d.]/.test(line)) {
      const parts = line.split(/\s+/).map(Number);
      if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) values.push(parts[0], parts[1], parts[2]);
    }
  }
  if (!size || values.length !== size * size * size * 3) throw new Error(`Malformed .cube: expected ${size ? size ** 3 : "?"} entries, found ${values.length / 3}.`);
  return { size, data: Float32Array.from(values), title };
}

/** Trilinear sample of a 3D LUT at r,g,b ∈ [0,1]. */
export function sampleLut(lut: Lut3D, r: number, g: number, b: number): [number, number, number] {
  const n = lut.size, m = n - 1;
  const fx = Math.min(Math.max(r, 0), 1) * m, fy = Math.min(Math.max(g, 0), 1) * m, fz = Math.min(Math.max(b, 0), 1) * m;
  const x0 = Math.floor(fx), y0 = Math.floor(fy), z0 = Math.floor(fz);
  const x1 = Math.min(x0 + 1, m), y1 = Math.min(y0 + 1, m), z1 = Math.min(z0 + 1, m);
  const tx = fx - x0, ty = fy - y0, tz = fz - z0;
  const at = (x: number, y: number, z: number, c: number) => lut.data[((z * n + y) * n + x) * 3 + c];
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const c00 = at(x0, y0, z0, c) * (1 - tx) + at(x1, y0, z0, c) * tx;
    const c10 = at(x0, y1, z0, c) * (1 - tx) + at(x1, y1, z0, c) * tx;
    const c01 = at(x0, y0, z1, c) * (1 - tx) + at(x1, y0, z1, c) * tx;
    const c11 = at(x0, y1, z1, c) * (1 - tx) + at(x1, y1, z1, c) * tx;
    out[c] = (c00 * (1 - ty) + c10 * ty) * (1 - tz) + (c01 * (1 - ty) + c11 * ty) * tz;
  }
  return out;
}

/* ------------------------------------------------- D-Log → linear → 709 */

/* ------------------------------------------------ DJI log curves */

/**
 * DJI D-Log, exactly as published in DJI's white paper "D-Log and D-Gamut of
 * DJI Cinema Color System" (Zenmuse X7 2017, X9 2022): 18 % grey sits at code
 * 0.3988 (10-bit 408), 90 % white at 0.573, black at 0.0929.
 */
export function dlogToLinear(x: number): number {
  return x <= 0.14 ? Math.max(0, (x - 0.0929) / 6.025) : (10 ** (3.89616 * x - 2.27752) - 0.0108) / 0.9892;
}
export function linearToDlog(v: number): number {
  return v <= 0.0078 ? 6.025 * v + 0.0929 : Math.log10(v * 0.9892 + 0.0108) * 0.256663 + 0.584555;
}
/** D-Gamut RGB → Rec.709 RGB in linear light, from the same paper (row-major). */
export const DGAMUT_TO_709 = [1.6746, -0.5797, -0.0949, -0.0981, 1.334, -0.2359, -0.041, -0.243, 1.284] as const;

/**
 * DJI D-Log M has no published formula and is not a plain log. These are the
 * OpenOSV constants (Apache-2.0, Kemerd and the OpenOSV contributors): a
 * seven-parameter curve least-squares fitted to the neutral axis of DJI's own
 * Osmo 360 D-Log M → Rec.709 LUT. 18 % grey at code 0.400; code 1.0 is 3.76,
 * about 4.4 stops over grey.
 */
const DLOGM = { xShift: -2.360862594, yShift: 0.630835854, scale: 6.691455736, slope: 1.011886004, slope2: 3.035658045, intercept: 0.822056039, mid: 0.00786506109 };
const DLOGM_CUT = DLOGM.intercept / (DLOGM.slope2 - DLOGM.slope);
export function dlogmToLinear(code: number): number {
  const t = 2 ** (DLOGM.scale * code + DLOGM.yShift) + DLOGM.xShift;
  return Math.max(0, (t < DLOGM_CUT ? t * DLOGM.slope + DLOGM.intercept : t * DLOGM.slope2) * DLOGM.mid);
}
export function linearToDlogm(lin: number): number {
  const pw = Math.max(0, lin) / DLOGM.mid;
  let t = pw / DLOGM.slope2;
  if (t < DLOGM_CUT) t = (pw - DLOGM.intercept) / DLOGM.slope;
  const a = t - DLOGM.xShift;
  return a > 0 ? Math.max(0, (Math.log2(a) - DLOGM.yShift) / DLOGM.scale) : 0;
}

/* ------------------------------------------- DJI's Rec.709 rendering */

/**
 * How DJI itself renders D-Log M to Rec.709, measured on the official Osmo
 * Action 6 LUT (v1.0, 2025-11-13): the display value at each of its 33 grey
 * grid points, joined by a monotone cubic so nothing overshoots.
 * 18 % grey (code 0.41) lands near display 0.40; the curve is gentle — about
 * 1.3× slope through the mids — which is why DJI's look is calm rather than
 * punchy. A log-curve-plus-gamma guess is roughly twice as steep.
 */
const DJI_TONE = [0, 0.00371, 0.01133, 0.02497, 0.04557, 0.07176, 0.10284, 0.1375, 0.17481, 0.21572, 0.25989, 0.30528, 0.35025, 0.39466, 0.43662, 0.47407, 0.50715, 0.53826, 0.56939, 0.60153, 0.63521, 0.66851, 0.70192, 0.73453, 0.76802, 0.80164, 0.83479, 0.86609, 0.89494, 0.92182, 0.94746, 0.97117, 0.98795];
/** Monotone piecewise-cubic (Fritsch–Carlson) through uniformly spaced knots on [0, 1]. */
function pchip(knots: number[], x: number): number {
  const n = knots.length - 1, h = 1 / n;
  const d = knots.slice(0, n).map((y, i) => (knots[i + 1] - y) / h);
  const m = knots.map((_, i) => (i === 0 ? d[0] : i === n ? d[n - 1] : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i])));
  const i = Math.min(n - 1, Math.max(0, Math.floor(x * n)));
  const t = x * n - i, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * knots[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * knots[i + 1] + (t3 - t2) * h * m[i + 1];
}
export const djiTone = (code: number) => pchip(DJI_TONE, Math.min(1, Math.max(0, code)));
/**
 * Hue and saturation of that rendering: a 3×3 applied in log space before the
 * tone curve, least-squares fitted to every unclipped entry of the Action 6
 * LUT with each row constrained to sum to 1, so greys stay exactly neutral.
 * 0.033 RMS against the cube; chroma gain around mid grey within 3 % of DJI's.
 */
const DJI_LOG_MATRIX = [1.25866, -0.16277, -0.09589, -0.10848, 1.16525, -0.05678, -0.07455, -0.12533, 1.19988];
/** Display-referred 18 % grey of this rendering — the pivot for the looks' contrast. */
const GREY_DISPLAY = pchip(DJI_TONE, 0.4);

/** Options offered for log footage, in menu order. */
/** The picker's groups, in order. */
export const LUT_GROUPS = ["Standard", "Day", "Rain", "Dusk", "Night", "Illuminations", "Other"] as const;
export type LutGroup = (typeof LUT_GROUPS)[number];
export interface LutOption {
  kind: MathLutKind | FileLutKind;
  /** The look this conversion is, shared by its two bases (DJI's file and the model). */
  look: string;
  group: LutGroup;
  /** The look's name inside its group. */
  short: string;
  /** One line: what the look is for. */
  use: string;
  /** The full name, also the title of the downloaded .cube. */
  name: string;
  /** What it does, with its measurements. */
  hint: string;
}
export const LUT_OPTIONS: LutOption[] = [
  { kind: "dji-official", look: "rec709", group: "Standard", short: "DJI Rec.709", use: "DJI's own colours: faithful and punchy, the reference for everything else.", name: "D-Log M → Rec.709", hint: "DJI's official Osmo Action 6 D-Log M to Rec.709 LUT (v1.0, November 2025), applied exactly as DJI ships it. Punchy, saturated and faithful; the reference everything else is measured against." },
  { kind: "dji-official-natural", look: "natural", group: "Standard", short: "Natural", use: "Softer: a little less saturation and contrast, for overcast days.", name: "D-Log M → Natural", hint: "DJI's own colour science with 12 % less saturation and slightly less contrast — flattering for overcast days and muted scenes." },
  { kind: "dlogm", look: "rec709", group: "Standard", short: "DJI Rec.709", use: "DJI's own colours: faithful and punchy, the reference for everything else.", name: "D-Log M → Rec.709 (modelled)", hint: "A compact model of DJI's file: tone, hue and saturation measured from it. Within about two 8-bit levels of the file on real footage." },
  { kind: "dji-official-vivid", look: "vivid", group: "Day", short: "Vivid", use: "Travel, drives and scenery in daylight: richer colour, clean highlights.", name: "D-Log M → Vivid", hint: "The attractive look for travel, drives and scenery: DJI's own colour science with the Vivid treatment on top — richer colour where it is muted (vibrance, skin tones held back), a gentle S-curve about mid grey with a soft shoulder so bright sky and clouds stay clean and nothing clips, mids a touch brighter and a hint of warmth." },
  { kind: "dji-official-vivid-sky", look: "vivid-sky", group: "Day", short: "Vivid, deep sky", use: "Daylight with a deep blue sky and bright trees, also when the camera exposed for the sky.", name: "D-Log M → Vivid, deep sky", hint: "Vivid with the sky given the depth of colour the D-Log → Rec.709 path has, at DJI's own blue (never cyan) and without clipping, and the shadows opened: when the camera exposes for a bright sky, trees, hedges and the roadside are lifted by up to 1.6 stops with their colour, so they read as vivid rather than dark, while the sky and everything bright stay where they were. Clouds, greys, skin and the road are untouched by the sky boost. Measured on a backlit mountain road: hedge and ground at 61 of 255 against DJI's 30, the part of the frame under 10 % brightness 0.7 % against 20 %, sky saturation 0.50 against DJI's 0.25, nothing clipped." },
  { kind: "dji-official-dusk", look: "dusk", group: "Dusk", short: "Bright", use: "Dusk made bright: green trees, a blue sky and an orange afterglow.", name: "D-Log M → Dusk, bright", hint: "For footage shot as the light goes: the ground, trees and road lifted by up to 2.1 stops with their colour, grass and leaves turned from the olive they record as at dusk to green, the sky deepened at DJI's blue, and the pale band over the horizon given the orange of the afterglow. Measured on a September dusk drive (of 255): the frame 123 against DJI's 92, foliage 66 against 28, the road 81 against 40, sky saturation 0.55 against 0.25, 0.3 % of the frame left under 10 % brightness against 23 %. Lifting this far shows the camera's grain in the darkest parts." },
  { kind: "dji-official-dusk-blue", look: "dusk-blue", group: "Dusk", short: "Blue hour", use: "Dusk kept as evening: the deepest blue sky, a milder glow, darker ground.", name: "D-Log M → Dusk, blue hour", hint: "The dusk treatment at its most restrained: shadows lifted by up to 1.8 stops, the deepest blue sky of the three, a milder afterglow and no added warmth, so the picture still reads as evening. Measured on a September dusk drive (of 255): the frame 113 against DJI's 92, foliage 55 against 28, the road 69 against 40, sky saturation 0.62 against 0.25, nothing clipped." },
  { kind: "dji-official-dusk-vivid", look: "dusk-vivid", group: "Dusk", short: "Vivid", use: "The brightest and most colourful dusk; reads closer to late afternoon.", name: "D-Log M → Dusk, vivid", hint: "The dusk treatment at its strongest: shadows lifted by up to 2.5 stops, more saturation everywhere, a brighter and deeper sky and a stronger afterglow. It reads closer to late afternoon than dusk. Measured on a September dusk drive (of 255): the frame 138 against DJI's 92, foliage 81 against 28, the road 97 against 40, sky saturation 0.60 against 0.25; 0.2 % of pixels reach white in the brightest sky, and the lift shows the most grain of the three." },
  { kind: "dji-official-night", look: "night", group: "Night", short: "Dark road", use: "Night drives: a black road and sky, lamp-lit trees glowing.", name: "D-Log M → Night, dark road", hint: "For night drives and illuminations: DJI's own colour science with the Night treatment on top — the sky and the night between the leaves taken to a true black, greys cleared of their tint and darkened along a smooth curve so the asphalt reads black under light lane lines, lamp-lit colour lifted a quarter of a stop and given Vivid's richness so trees glow from the lamp at their foot. The darkest road of the three Night looks; the curve has no step, so the headlit road no longer flickers. Measured on the November night drive: asphalt 23 of 255 against DJI's 101, lane lines 154 against 198, sky 1, the road's frame-to-frame change 1.2 times DJI's. Not for daylight: it darkens every grey." },
  { kind: "dji-official-night-balanced", look: "night-balanced", group: "Night", short: "Balanced", use: "Night with a dark-grey road and brighter lane lines.", name: "D-Log M → Night, balanced", hint: "Night with a dark-grey road: the same treatment as dark road with a gentler curve — brighter lane lines and more detail left in the road. Measured on the November night drive: asphalt 41 of 255 against DJI's 101, lane lines 173 against 198, sky 1, the road's frame-to-frame change 1.25 times DJI's. Not for daylight: it darkens every grey." },
  { kind: "dji-official-night-steady", look: "night-steady", group: "Night", short: "Steady", use: "Night at its calmest: a mid-dark road, the least change from frame to frame.", name: "D-Log M → Night, steady", hint: "Night at its calmest: the gentlest curve of the three — the road a mid-dark grey, the brightest lane lines, the least change from frame to frame. Measured on the November night drive: asphalt 57 of 255 against DJI's 101, lane lines 181 against 198, sky 1, the road's frame-to-frame change 1.2 times DJI's. Not for daylight: it darkens every grey." },
  { kind: "dji-official-study", look: "study", group: "Day", short: "Study", use: "Long-play study and focus videos: calm colour, soft highlights.", name: "D-Log M → Study", hint: "The recommended look for long-play study, focus and work videos: DJI's own colour science with the Study treatment on top — crisp mids, a soft shoulder, sky held off cyan and neutral near white, shadows opened a touch, a hint of warmth, saturation 0.9." },
  { kind: "dlogm-study", look: "study", group: "Day", short: "Study", use: "Long-play study and focus videos: calm colour, soft highlights.", name: "D-Log M → Study (modelled)", hint: "Tuned on Osmo Action 6 footage for long-play study, focus and work videos: DJI's tone with mids kept crisp, a soft shoulder that keeps sky gradients smooth, bright sky held off cyan, shadows opened a touch, a hint of warmth and calmer saturation." },
  { kind: "dlogm-natural", look: "natural", group: "Standard", short: "Natural", use: "Softer: a little less saturation and contrast, for overcast days.", name: "D-Log M → Natural (modelled)", hint: "DJI's rendering with 12 % less saturation and slightly less contrast — flattering for overcast days and muted scenes." },
  { kind: "dlogm-vivid", look: "vivid", group: "Day", short: "Vivid", use: "Travel, drives and scenery in daylight: richer colour, clean highlights.", name: "D-Log M → Vivid (modelled)", hint: "The Vivid treatment on the modelled conversion: richer colour where it is muted with skin tones held back, a gentle S-curve with a soft shoulder, mids a touch brighter and a hint of warmth." },
  { kind: "dlogm-vivid-sky", look: "vivid-sky", group: "Day", short: "Vivid, deep sky", use: "Daylight with a deep blue sky and bright trees, also when the camera exposed for the sky.", name: "D-Log M → Vivid, deep sky (modelled)", hint: "The deep-sky Vivid on the modelled conversion: the sky alone deepened to the D-Log path's saturation at DJI's blue, the shadows opened by up to 1.6 stops so trees and the roadside stay vivid under a bright sky, Vivid's colour everywhere else." },
  { kind: "dlogm-dusk", look: "dusk", group: "Dusk", short: "Bright", use: "Dusk made bright: green trees, a blue sky and an orange afterglow.", name: "D-Log M → Dusk, bright (modelled)", hint: "Dusk, bright on the modelled conversion. Dusk made bright: green trees, a blue sky and an orange afterglow." },
  { kind: "dlogm-dusk-blue", look: "dusk-blue", group: "Dusk", short: "Blue hour", use: "Dusk kept as evening: the deepest blue sky, a milder glow, darker ground.", name: "D-Log M → Dusk, blue hour (modelled)", hint: "Dusk, blue hour on the modelled conversion. Dusk kept as evening: the deepest blue sky, a milder glow, darker ground." },
  { kind: "dlogm-dusk-vivid", look: "dusk-vivid", group: "Dusk", short: "Vivid", use: "The brightest and most colourful dusk; reads closer to late afternoon.", name: "D-Log M → Dusk, vivid (modelled)", hint: "Dusk, vivid on the modelled conversion. The brightest and most colourful dusk; reads closer to late afternoon." },
  { kind: "dlogm-night", look: "night", group: "Night", short: "Dark road", use: "Night drives: a black road and sky, lamp-lit trees glowing.", name: "D-Log M → Night, dark road (modelled)", hint: "Night, dark road on the modelled conversion: greys cleared of their tint and darkened along a smooth curve to a black road, lamp-lit colour lifted and given Vivid's richness, a toe that reaches a true black. Not for daylight: it darkens every grey." },
  { kind: "dlogm-night-balanced", look: "night-balanced", group: "Night", short: "Balanced", use: "Night with a dark-grey road and brighter lane lines.", name: "D-Log M → Night, balanced (modelled)", hint: "Night, balanced on the modelled conversion: a dark-grey road, brighter lane lines. Not for daylight: it darkens every grey." },
  { kind: "dlogm-night-steady", look: "night-steady", group: "Night", short: "Steady", use: "Night at its calmest: a mid-dark road, the least change from frame to frame.", name: "D-Log M → Night, steady (modelled)", hint: "Night, steady on the modelled conversion: a mid-dark grey road, the brightest lane lines and the least change from frame to frame. Not for daylight: it darkens every grey." },
  { kind: "dji-official-rain", look: "rain", group: "Rain", short: "Bright", use: "Rainy daytime drives: lush green trees, catchy misty scenery, luminous raindrops, a lighter wet road.", name: "D-Log M → Rain, bright", hint: "For wet daytime drives: DJI's own colour science opened up for rain — the shadows, roadside and trees lifted by up to 2.2 stops with their colour so the greens read lush and the misty scenery ahead stays bright and inviting, grass and leaves turned towards leaf green, extra vibrance for a catchy front, the wet asphalt kept a touch darker than its surroundings by a gentle grey-pull, and a tightened highlight shoulder with near-white desaturation so the bright overcast sky and the raindrops on the glass roll off cleanly and stay luminous rather than clipping. Chosen by eye as the brightest of three cuts on a rainy September expressway drive. A daytime look — it lifts rather than darkens; the deep fill shows the camera's grain in the darkest corners." },
  { kind: "dlogm-rain", look: "rain", group: "Rain", short: "Bright", use: "Rainy daytime drives: lush green trees, catchy misty scenery, luminous raindrops, a lighter wet road.", name: "D-Log M → Rain, bright (modelled)", hint: "Rain, bright on the modelled conversion: the shadows and roadside lifted so trees read lush and the misty scenery stays bright, greens turned towards leaf green, extra vibrance, the wet road kept a touch darker, and a tightened highlight shoulder so the sky and raindrops stay clean. A daytime look — it lifts rather than darkens." },
  { kind: "dji-official-rain-vivid", look: "rain-vivid", group: "Rain", short: "Vivid", use: "Rainy city daytime: strong clean colour that lifts the overcast gloom — lush greens, rich brick and glass, a bright clean sky.", name: "D-Log M → Rain, vivid", hint: "The very-vivid rainy city look (overcast Osaka drive): DJI's own colour science pushed hard — strong saturation and vibrance bloom the muted greens, brick and glass, the shadows opened about 1.3 stops, greens turned lush, and a soft highlight shoulder with near-white desaturation so the bright overcast sky stays clean rather than clipping. Bright and true to the scene; the all-round pick of three. Measured on the avenue frame: tree-foliage saturation 0.12 → 0.22, wet-road luma 117 → 146 of 255, sky left clean." },
  { kind: "dlogm-rain-vivid", look: "rain-vivid", group: "Rain", short: "Vivid", use: "Rainy city daytime: strong clean colour that lifts the overcast gloom — lush greens, rich brick and glass, a bright clean sky.", name: "D-Log M → Rain, vivid (modelled)", hint: "Rain, vivid on the modelled conversion: strong saturation and vibrance, shadows opened, lush greens, a soft shoulder keeping the bright overcast sky clean. Bright and true to the scene." },
  { kind: "dji-official-rain-moody", look: "rain-moody", group: "Rain", short: "Moody", use: "Rainy city daytime, cool and cinematic: blue-deepened sky and glass, a darker reflective wet road, punchy contrast.", name: "D-Log M → Rain, moody", hint: "The cool cinematic rainy city look: a cooler white balance with the sky and glass deepened blue, a gentle grey-pull keeping the wet road darker and reflective, more contrast and strong saturation. The atmospheric rainy-film mood. Measured on the avenue frame: tree-foliage saturation 0.12 → 0.23, wet-road luma 117 → 125 of 255 (the darkest of three), sky left clean." },
  { kind: "dlogm-rain-moody", look: "rain-moody", group: "Rain", short: "Moody", use: "Rainy city daytime, cool and cinematic: blue-deepened sky and glass, a darker reflective wet road, punchy contrast.", name: "D-Log M → Rain, moody (modelled)", hint: "Rain, moody on the modelled conversion: a cooler cast, the sky and glass deepened, the wet road kept darker, punchy contrast. The atmospheric rainy-film mood." },
  { kind: "dji-official-rain-pop", look: "rain-pop", group: "Rain", short: "Pop", use: "Rainy city daytime, warm and boldest: the brightest and most saturated, shadows well open, so the whole street glows.", name: "D-Log M → Rain, pop", hint: "The boldest rainy city look: the brightest (about a sixth of a stop up) and warmest, the most saturation and vibrance, the shadows opened about 1.8 stops and the greens lush, with near-white desaturation keeping the bright sky clean. Fights the overcast gloom hardest. Measured on the avenue frame: tree-foliage saturation 0.12 → 0.22, wet-road luma 117 → 160 of 255 (the brightest of three), sky left clean." },
  { kind: "dlogm-rain-pop", look: "rain-pop", group: "Rain", short: "Pop", use: "Rainy city daytime, warm and boldest: the brightest and most saturated, shadows well open, so the whole street glows.", name: "D-Log M → Rain, pop (modelled)", hint: "Rain, pop on the modelled conversion: the brightest and warmest, the most saturation and vibrance, shadows well open, lush greens, the sky kept clean. Fights the overcast gloom hardest." },
  { kind: "dji-official-illum-balanced", look: "illum-balanced", group: "Illuminations", short: "Balanced", use: "Night city illuminations: vivid warm lights with a dark road and sky — the all-round look.", name: "D-Log M → Illuminations, balanced", hint: "For night city drives and illuminations: DJI's own colour science with the road and sky taken down and the lamp-lit colour lifted and enriched — the gold tree-lights and shop signs read vivid and warm while the asphalt goes dark under clean lane lines, a soft highlight shoulder keeping the bulbs luminous rather than blown. The balanced, all-round look. Measured on the Omotesandō avenue frame (of 255): asphalt 59 → 14, the tree-lights' saturation 0.64 → 0.77 at the same brightness. Not for daylight — it darkens the road and sky." },
  { kind: "dlogm-illum-balanced", look: "illum-balanced", group: "Illuminations", short: "Balanced", use: "Night city illuminations: vivid warm lights with a dark road and sky — the all-round look.", name: "D-Log M → Illuminations, balanced (modelled)", hint: "Illuminations, balanced on the modelled conversion: the road and sky darkened, the lamp-lit gold and signs lifted and enriched, a soft shoulder keeping the bulbs luminous. Not for daylight." },
  { kind: "dji-official-illum-neon", look: "illum-neon", group: "Illuminations", short: "Neon", use: "City illuminations pulled cool and punchy: the darkest road, the most saturated lights and signage.", name: "D-Log M → Illuminations, neon", hint: "The illuminations look pulled cool and punchy: the deepest road of the three (asphalt 59 → 3 of 255, near-black under the lane lines), more saturation and contrast and a touch less warmth, so the blue, red and magenta signage and the gold both read at full strength (tree-light saturation 0.64 → 0.79). The city at full tilt. Not for daylight." },
  { kind: "dlogm-illum-neon", look: "illum-neon", group: "Illuminations", short: "Neon", use: "City illuminations pulled cool and punchy: the darkest road, the most saturated lights and signage.", name: "D-Log M → Illuminations, neon (modelled)", hint: "Illuminations, neon on the modelled conversion: the deepest road, more saturation and contrast, a touch less warmth, so the signage and the gold both read at full strength. Not for daylight." },
  { kind: "dji-official-illum-golden", look: "illum-golden", group: "Illuminations", short: "Golden", use: "City illuminations kept warm and bright: the lights bloom and the road stays a touch more visible.", name: "D-Log M → Illuminations, golden", hint: "The illuminations look kept warm and bright: the champagne tree-lights bloom and the whole avenue holds a cosy glow, with the road only lightly darkened so more of it stays visible (asphalt 59 → 30 of 255, the tree-lights brightened 107 → 124 and richer at 0.75). The softest, most inviting of the three. Not for daylight." },
  { kind: "dlogm-illum-golden", look: "illum-golden", group: "Illuminations", short: "Golden", use: "City illuminations kept warm and bright: the lights bloom and the road stays a touch more visible.", name: "D-Log M → Illuminations, golden (modelled)", hint: "Illuminations, golden on the modelled conversion: the tree-lights bloom, the whole avenue holds a cosy glow, the road only lightly darkened. Not for daylight." },
  { kind: "dlog", look: "dlog", group: "Other", short: "D-Log (not D-Log M)", use: "For D-Log footage (Mavic 3 Pro Hasselblad, Inspire 3, Zenmuse), not D-Log M.", name: "D-Log → Rec.709 (DJI)", hint: "DJI's published D-Log curve and D-Gamut matrix (Mavic 3 Pro Hasselblad camera, Inspire 3, Zenmuse), rendered with the same tone as the D-Log M look." },
];
/**
 * One look of the picker. Every D-Log M look is built on DJI's own LUT file (`kind`); `legacy` is the modelled
 * conversion of the same look that older projects may still hold (see currentLutKind). D-Log has no file and is computed.
 */
export interface LutLook { id: string; group: LutGroup; short: string; use: string; kind: MathLutKind | FileLutKind; legacy?: MathLutKind }
/** The looks in picker order, grouped by LUT_GROUPS. */
export const LUT_LOOKS: LutLook[] = (() => {
  const out: LutLook[] = [];
  for (const group of LUT_GROUPS)
    for (const o of LUT_OPTIONS) {
      if (o.group !== group) continue;
      const look = out.find((l) => l.id === o.look);
      if (!look) out.push({ id: o.look, group, short: o.short, use: o.use, kind: o.kind });
      else if (isFileLutKind(o.kind)) {
        look.legacy = look.kind as MathLutKind;
        look.kind = o.kind;
      } else look.legacy = o.kind;
    }
  return out;
})();
/** The look a conversion is (also for a legacy modelled one); null for none and a custom .cube. */
export function lookOfKind(kind: LutKind): LutLook | null {
  return LUT_LOOKS.find((l) => l.kind === kind || l.legacy === kind) ?? null;
}
/**
 * A look is a few display-space moves after DJI's rendering: exposure (stops),
 * warmth (as the Temperature slider, 1 = +100), a nudge of blue-dominant
 * pixels away from cyan, saturation with extra desaturation towards white
 * (keeps bright sky and clouds neutral), vibrance (extra saturation that
 * fades as a colour gets richer, so muted colours bloom while strong ones
 * don't go neon), skin protection (how much of the vibrance and saturation
 * skin-coloured pixels are spared), contrast about 18 % grey, a soft
 * shoulder above a display level, a soft toe below one (so added contrast
 * deepens shadows without crushing them to black), a black lift, and a sky
 * boost: extra colour for blue-dominant pixels out of the shadows (the sky,
 * never clouds or greys, and with a floor not the road either), applied ahead of
 * the rest; a shadow fill ahead of that (see shadowFill); and the night moves
 * (see nightPre): greys cleared of their tint and pulled down, lamp-lit colour
 * lifted, and a toe that reaches a true black.
 */
export interface Look {
  exposure: number;
  warm: number;
  blueHue: number;
  sat: number;
  hiDesat: number;
  vibrance: number;
  skin: number;
  con: number;
  shoulder: number;
  toe: number;
  lift: number;
  /** The sky's chroma is scaled by up to 1 + sky, by how blue a pixel is (see skyBoost); 0 leaves it alone. */
  sky: number;
  /** How much of their tint low-saturation pixels lose (cool tints at any brightness, others out of the brights); 0 = none. */
  greyDesat: number;
  /**
   * Contrast added to low-saturation pixels below `greyPivot`: their luma is scaled by (luma ÷ pivot)^greyPull, eased in
   * around the pivot so the curve has no corner, fading out by saturation 0.75. One input level becomes at most
   * 1 + greyPull levels, at every brightness; 0 = none.
   */
  greyPull: number;
  /** The luma (of DJI's rendering) the grey pull leaves alone and above; only read when greyPull is set. */
  greyPivot: number;
  /** Stops of brightening for saturated warm pixels in the mids (lamp-lit foliage), fading out before the brights; 0 = none. */
  warmLift: number;
  /** Display levels under this are eased to black (v × smoothstep(0, nightToe, v)); nothing above it moves; 0 = off. */
  nightToe: number;
  /** Shadows opened ahead of everything else: the most stops a dark pixel is brightened by (see shadowFill); 0 = off. */
  fill: number;
  /** How much of their distance below `fillPivot` (in stops) dark pixels are given back; shadow contrast falls to 1 − fillSlope at most. */
  fillSlope: number;
  /** The luma (of DJI's rendering) above which the fill fades out. */
  fillPivot: number;
  /** Extra chroma for the pixels the fill brightens, as a fraction at the full lift (opened shadows otherwise look washed). */
  fillSat: number;
  /** The sky boost only reaches pixels brighter than this luma, fully from 0.2 above it (keeps it off shaded and wet asphalt); 0 = no floor. */
  skyFloor: number;
  /** Foliage: how much chroma yellow-green to green hues gain (see duskGreens); 0 = off. */
  green: number;
  /** How far those hues are turned towards a leaf green (108°), 0–1. */
  greenTurn: number;
  /** The afterglow: how much chroma bright, pale, warm-leaning pixels gain (see duskGlow); 0 = off. */
  glow: number;
  /** How much those pixels are pushed towards orange. */
  glowWarm: number;
}
const PLAIN: Look = { exposure: 0, warm: 0, blueHue: 0, sat: 1, hiDesat: 0, vibrance: 0, skin: 0, con: 1, shoulder: 1, toe: 0, lift: 0, sky: 0, greyDesat: 0, greyPull: 0, greyPivot: 1, warmLift: 0, nightToe: 0, fill: 0, fillSlope: 0, fillPivot: 1, fillSat: 0, skyFloor: 0, green: 0, greenTurn: 0, glow: 0, glowWarm: 0 };
// Measured on a sunny Tokyo drive: median 0.4 stop over grey, sky at code 0.35/0.5/0.65, p99 three stops over grey.
export const STUDY_LOOK: Look = { ...PLAIN, exposure: -0.05, warm: 0.05, blueHue: 0.08, sat: 0.9, hiDesat: 0.35, shoulder: 0.88, lift: 0.008 };
/**
 * Tuned on Osmo Action 6 drives, an autumn mountain road and an overcast street against DJI's file: colour up by about
 * a quarter where it is muted and a tenth where it is already strong, skin spared half of that, an S-curve of 8 % about
 * mid grey with the shoulder from 0.9 so clouds and sky keep their gradients, mids a twentieth of a stop brighter, a
 * hint of warmth, bright near-whites kept clean, and a toe from 0.03 so the shadows the S-curve deepens never crush.
 */
export const VIVID_LOOK: Look = { ...PLAIN, exposure: 0.05, warm: 0.04, blueHue: 0.04, sat: 1.1, hiDesat: 0.25, vibrance: 0.28, skin: 0.5, con: 1.08, shoulder: 0.9, toe: 0.03 };
/**
 * Vivid with a deep sky and open shadows, asked for from two renderings of one dusk frame (Nov 2026): the D-Log →
 * Rec.709 path's sky (saturation 0.72 on eight real frames, DJI's file 0.38, Vivid 0.44) without its dark trees
 * (foliage luma 0.126 against DJI's 0.167, pixel-pooled). The sky alone is deepened before the look (×2.2 at
 * most, at DJI's hue rather than the D-Log path's cyan, never clipping), the S-curve is eased to 2 % with the toe
 * from 0.04 and the blacks lifted 0.4 % (black stays within four 8-bit levels), and the mids go a twelfth of a stop
 * brighter. Measured on the same frames: sky 0.67 at the same brightness, foliage 0.176 (5 % brighter than DJI's),
 * 1.4 % of pixels under 5 % luma (DJI's file 1.5 %, Vivid 4.1 %), nothing crushed or clipped.
 *
 * Shadows opened (Nov 2026, "the trees must be vivid and not dark", from an 8K export of a mountain drive): the camera
 * had exposed for the sky, so hedge and roadside sat at 30 of 255 in DJI's file and 32 here, with 19 % of the frame
 * under 10 % — nothing in the look brightened them. A shadow fill now runs first (0.6 of the distance below luma
 * 0.45, 1.6 stops at most, a quarter more chroma at the full lift), and the sky boost is kept off pixels darker than
 * luma 0.3–0.5, because the fill otherwise handed it the shaded road (blue minus red 10 → 21 levels; 11 with the
 * floor). On that frame: hedge and ground 61, 0.7 % under 10 %, sky 194 → 196 at the same saturation; over twelve
 * frames of the drive foliage 34 → 62, greys 101 → 121, a dusk sky 6 levels brighter, nothing clipped. The hedge's
 * noise over 60 frames grows from 2.9 to 3.9 levels while its level doubles. 1.3 and 2.0 stops were the alternatives.
 */
export const DEEP_SKY_LOOK: Look = { ...VIVID_LOOK, blueHue: 0, exposure: 0.08, hiDesat: 0.2, con: 1.02, toe: 0.04, lift: 0.004, sky: 1.2, skyFloor: 0.3, fill: 1.6, fillSlope: 0.6, fillPivot: 0.45, fillSat: 0.25 };
/**
 * Dusk, asked for from the last two minutes of a September 2026 evening drive ("bright, vivid, the trees green, the
 * surroundings bright enough, the sky a proper dusk"). At dusk the camera holds the sky and leaves the ground at 28–40
 * of 255 with 23 % of the frame under 10 %; foliage records as a dark olive (hue 70°, saturation 0.33) and the
 * afterglow as a near-white band (saturation 0.06). So the look is deep sky's with a stronger shadow fill, the greens
 * move (duskGreens), the afterglow move (duskGlow) and a little exposure. Three strengths kept after a side-by-side
 * (frame · foliage · road · sky saturation · afterglow saturation; DJI's file 92 · 28 · 40 · 0.25 · 0.06): bright (this
 * one) 123 · 66 · 81 · 0.55 · 0.22; blue hour 113 · 55 · 69 · 0.62 · 0.19; vivid 138 · 81 · 97 · 0.60 · 0.21 with 0.2 %
 * clipped in the brightest sky. A warmer "golden" version was dropped: it turned lamp-lit walls yellow.
 */
export const DUSK_LOOK: Look = { ...DEEP_SKY_LOOK, exposure: 0.1, con: 1.05, sky: 1.3, fill: 2.1, fillSlope: 0.68, fillPivot: 0.45, fillSat: 0.35, green: 0.8, greenTurn: 0.75, glow: 1.6, glowWarm: 0.8 };
/** Dusk kept as evening: less lift, the deepest sky, a milder glow, no added warmth. */
export const DUSK_BLUE_LOOK: Look = { ...DUSK_LOOK, exposure: 0.03, con: 1.07, sky: 1.7, warm: 0, fill: 1.8, fillSlope: 0.62, fillPivot: 0.42, green: 0.7, glow: 1.2, glowWarm: 0.5 };
/** Dusk at its brightest and most colourful. */
export const DUSK_VIVID_LOOK: Look = { ...DUSK_LOOK, exposure: 0.2, con: 1.06, sat: 1.18, vibrance: 0.36, sky: 1.6, fill: 2.5, fillSlope: 0.74, fillPivot: 0.48, fillSat: 0.45, green: 1.1, glow: 2.0, glowWarm: 0.9 };
/**
 * Night, asked for from two renderings of the November 2026 illuminated-maples drive ("sky black, asphalt black with
 * white lines, trees vivid and lit from the bottom up"). In DJI's file the asphalt (luma 102/255, saturation 0.17)
 * and the lamp-lit foliage (85, saturation 0.85) sit at the same brightness, so no tone curve separates them and the
 * look keys on saturation instead: greys lose their tint (0.8; cool tints such as headlight glare fully, at any
 * brightness) and are darkened, saturated warm mids gain a quarter of a stop, Vivid's colour follows with skin
 * protection off (the maples are that hue), near-white desaturation 0.3 so lines and lamps stay white, and a toe
 * reaches a true black; Vivid's own toe (which keeps shadows open) and the sky boost (which finds the road at
 * night) are off.
 *
 * The first version (1.98.0) darkened greys by 2.2 stops across luma 0.3–0.72 and saturation 0.25–0.5. The headlit
 * road sits exactly on that step: one level of DJI's rendering became 3.1, and the ground changed 1.5–2.2 times as
 * much from frame to frame as in DJI's file — "the night lut makes the ground flicker". The pull is now a power curve
 * below a pivot (see Look.greyPull), which bounds that multiplier at every brightness. Three strengths, all kept
 * after a side-by-side on clips 0069 and 0072 (asphalt · lane lines · worst multiplier · ground change against
 * DJI's over 60 frames at eight spots; DJI's file 102 · 197 · 1 · 1; the first version 24 · 202 · 3.1 · 1.8):
 * dark road (this one: pull 1.7 from 0.85, contrast 1.1, toe 0.06) 24 · 151 · 1.7 · 1.2; balanced 43 · 171 · 1.6 ·
 * 1.25; steady 59 · 179 · 1.4 · 1.2. The price of the black road is dimmer lane lines; nothing clips in any of them.
 */
export const NIGHT_LOOK: Look = { ...VIVID_LOOK, skin: 0, exposure: 0, toe: 0, lift: 0, hiDesat: 0.3, shoulder: 0.88, warm: 0.03, con: 1.1, greyDesat: 0.8, greyPull: 1.7, greyPivot: 0.85, warmLift: 0.25, nightToe: 0.06 };
/** Night with a dark-grey road: the pull at 1.2 from 0.8, contrast 1.08, the toe from 0.05. */
export const NIGHT_BALANCED_LOOK: Look = { ...NIGHT_LOOK, con: 1.08, greyPull: 1.2, greyPivot: 0.8, nightToe: 0.05 };
/** Night at its calmest: the pull at 0.8 from 0.8, contrast 1.05, the toe from 0.04; the road is a mid-dark grey. */
export const NIGHT_STEADY_LOOK: Look = { ...NIGHT_LOOK, con: 1.05, greyPull: 0.8, greyPivot: 0.8, nightToe: 0.04 };
/**
 * Rain, bright — asked for from this clip (a wet intercity-expressway drive, Sept 2026, "the road kind of dark, the
 * trees green, the front scenery catchy, the raindrops beautiful"), the brightest of three cuts chosen in a
 * side-by-side on real frames. Vivid's base opened up for rain: a strong shadow fill (up to 2.2 stops with colour)
 * lifts the roadside, trees and misty scenery so the greens read lush and the view ahead stays inviting; the greens
 * are turned towards leaf green (duskGreens) and vibrance is raised for a catchy front; the wet asphalt is kept a
 * touch darker than its surroundings by a gentle grey-pull; and the highlight shoulder is tightened (0.85) with
 * near-white desaturation so the bright overcast sky and the raindrops on the glass roll off cleanly and stay
 * luminous rather than clipping. A daytime look — it lifts rather than darkens; the deep fill shows the camera's
 * grain in the darkest corners.
 */
export const RAIN_LOOK: Look = { ...VIVID_LOOK, exposure: 0.30, warm: 0.03, sat: 1.12, hiDesat: 0.30, vibrance: 0.38, skin: 0.3, con: 1.04, shoulder: 0.85, toe: 0.05, lift: 0.018, greyPull: 0.22, greyPivot: 0.60, fill: 2.2, fillSlope: 0.66, fillPivot: 0.52, fillSat: 0.30, green: 1.0, greenTurn: 0.70 };
/**
 * Illuminations, asked for from a night drive down Omotesandō under the Christmas tree-lights (Dec 2026, "showcase the
 * illuminations on the sides, the road a little dark, the sky dark, the lights very vivid and attractive"), developed on
 * real frames of clip 0486 and chosen as three cuts in a side-by-side. Vivid's base turned to a lit city street: the
 * low-saturation road and sky are cleared of tint and pulled down a power curve (greyPull/greyDesat, the Night move) so
 * the asphalt goes dark under clean lane lines, the saturated warm lamp-lit colour is lifted (warmLift) and given more
 * vibrance so the gold tree-lights and shop signs read vivid, and a tightened highlight shoulder with near-white
 * desaturation keeps the bulbs luminous rather than blown. A night look — it darkens the road and sky. Three strengths,
 * all kept after a side-by-side (asphalt luma · tree-light saturation, measured on the avenue frame of 255; DJI's file
 * 59 · 0.64): balanced (this one) 14 · 0.77; neon 3 · 0.79; golden 30 · 0.75.
 */
export const ILLUM_BALANCED_LOOK: Look = { ...VIVID_LOOK, skin: 0, exposure: -0.02, warm: 0.05, blueHue: 0.05, sat: 1.14, hiDesat: 0.3, vibrance: 0.4, con: 1.08, shoulder: 0.84, toe: 0, lift: 0, greyDesat: 0.7, greyPull: 0.95, greyPivot: 0.8, warmLift: 0.28, nightToe: 0.05 };
/** Illuminations pulled cool and punchy: the deepest road, the most saturated signage and lights, a touch less warmth. */
export const ILLUM_NEON_LOOK: Look = { ...VIVID_LOOK, skin: 0, exposure: -0.05, warm: -0.02, blueHue: 0.08, sat: 1.22, hiDesat: 0.28, vibrance: 0.46, con: 1.12, shoulder: 0.82, toe: 0, lift: 0, greyDesat: 0.85, greyPull: 1.2, greyPivot: 0.8, warmLift: 0.18, nightToe: 0.06 };
/** Illuminations kept warm and bright: the tree-lights bloom, the road only lightly darkened so more of it stays visible. */
export const ILLUM_GOLDEN_LOOK: Look = { ...VIVID_LOOK, skin: 0, exposure: 0.06, warm: 0.1, blueHue: 0.03, sat: 1.12, hiDesat: 0.33, vibrance: 0.34, con: 1.05, shoulder: 0.86, toe: 0.02, lift: 0.006, greyDesat: 0.55, greyPull: 0.6, greyPivot: 0.78, warmLift: 0.35, nightToe: 0.03 };
/**
 * Rainy city, "very vivid", asked for from an overcast wet drive through Osaka (Sept 2026, clip 0116 — skyscrapers and
 * glass, trees on the sides, a wet road ahead, raindrops on the glass), developed on real frames and chosen as three
 * cuts in a side-by-side. DJI's Rec.709 reads flat and grey on an overcast day, so each pushes colour hard on Vivid's
 * base: strong saturation and vibrance bloom the muted greens, brick and glass; a soft highlight shoulder with near-white
 * desaturation keeps the bright overcast sky clean rather than clipping; the greens are turned lush (duskGreens). Three
 * strengths (tree-foliage saturation · wet-road luma of 255, measured on the avenue frame; DJI's file 0.12 · 117):
 * vivid (this one) 0.22 · 146; moody 0.23 · 125; pop 0.22 · 160.
 */
export const RAIN_VIVID_LOOK: Look = { ...VIVID_LOOK, exposure: 0.1, warm: 0.02, blueHue: 0.05, sat: 1.2, hiDesat: 0.3, vibrance: 0.44, skin: 0.4, con: 1.11, shoulder: 0.84, toe: 0.04, lift: 0.008, fill: 1.3, fillSlope: 0.58, fillPivot: 0.48, fillSat: 0.26, green: 0.85, greenTurn: 0.6 };
/** Rainy city, cool and cinematic: a cooler cast, the sky and glass deepened blue, the wet road kept darker, punchy contrast. */
export const RAIN_MOODY_LOOK: Look = { ...VIVID_LOOK, exposure: 0.04, warm: -0.06, blueHue: 0.08, sat: 1.17, hiDesat: 0.28, vibrance: 0.42, skin: 0.45, con: 1.15, shoulder: 0.82, toe: 0.03, lift: 0.004, sky: 1.0, skyFloor: 0.4, fill: 0.9, fillSlope: 0.52, fillPivot: 0.42, fillSat: 0.2, greyPull: 0.28, greyPivot: 0.55, green: 0.7, greenTurn: 0.6 };
/** Rainy city, warm and boldest: the brightest and warmest, most saturation and the most open shadows, so the street glows. */
export const RAIN_POP_LOOK: Look = { ...VIVID_LOOK, exposure: 0.16, warm: 0.09, blueHue: 0.03, sat: 1.24, hiDesat: 0.34, vibrance: 0.5, skin: 0.5, con: 1.09, shoulder: 0.86, toe: 0.05, lift: 0.016, fill: 1.8, fillSlope: 0.64, fillPivot: 0.52, fillSat: 0.34, green: 1.0, greenTurn: 0.7 };
const NATURAL_LOOK: Look = { ...PLAIN, sat: 0.88, con: 0.94 };
const LOOKS: Record<MathLutKind | FileLutKind, Look> = {
  "dji-official": PLAIN,
  "dji-official-natural": NATURAL_LOOK,
  "dji-official-vivid": VIVID_LOOK,
  "dji-official-vivid-sky": DEEP_SKY_LOOK,
  "dji-official-dusk": DUSK_LOOK,
  "dji-official-dusk-blue": DUSK_BLUE_LOOK,
  "dji-official-dusk-vivid": DUSK_VIVID_LOOK,
  "dji-official-night": NIGHT_LOOK,
  "dji-official-night-balanced": NIGHT_BALANCED_LOOK,
  "dji-official-night-steady": NIGHT_STEADY_LOOK,
  "dji-official-study": STUDY_LOOK,
  "dji-official-rain": RAIN_LOOK,
  "dji-official-rain-vivid": RAIN_VIVID_LOOK,
  "dji-official-rain-moody": RAIN_MOODY_LOOK,
  "dji-official-rain-pop": RAIN_POP_LOOK,
  "dji-official-illum-balanced": ILLUM_BALANCED_LOOK,
  "dji-official-illum-neon": ILLUM_NEON_LOOK,
  "dji-official-illum-golden": ILLUM_GOLDEN_LOOK,
  dlogm: PLAIN,
  "dlogm-study": STUDY_LOOK,
  "dlogm-rain": RAIN_LOOK,
  "dlogm-rain-vivid": RAIN_VIVID_LOOK,
  "dlogm-rain-moody": RAIN_MOODY_LOOK,
  "dlogm-rain-pop": RAIN_POP_LOOK,
  "dlogm-natural": NATURAL_LOOK,
  "dlogm-vivid": VIVID_LOOK,
  "dlogm-vivid-sky": DEEP_SKY_LOOK,
  "dlogm-dusk": DUSK_LOOK,
  "dlogm-dusk-blue": DUSK_BLUE_LOOK,
  "dlogm-dusk-vivid": DUSK_VIVID_LOOK,
  "dlogm-night": NIGHT_LOOK,
  "dlogm-night-balanced": NIGHT_BALANCED_LOOK,
  "dlogm-night-steady": NIGHT_STEADY_LOOK,
  "dlogm-illum-balanced": ILLUM_BALANCED_LOOK,
  "dlogm-illum-neon": ILLUM_NEON_LOOK,
  "dlogm-illum-golden": ILLUM_GOLDEN_LOOK,
  dlog: PLAIN,
};
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** How skin-coloured a display pixel is: a hue between orange-red and yellow-orange with some colour in it. */
function skinWeight(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min;
  if (c < 0.03 || max !== r) return 0;
  // Hue in degrees for the red-dominant sextant: 0 at red, 60 at yellow (g ≥ b); b > r never counts.
  const hue = g >= b ? 60 * ((g - b) / c) : 360 - 60 * ((b - g) / c);
  if (hue > 60) return 0;
  return smoothstep(8, 18, hue) * (1 - smoothstep(40, 52, hue)) * smoothstep(0.03, 0.1, c);
}
/**
 * Extra colour for the sky: blue-dominant pixels out of the shadows and short of white, weighted by how blue they
 * are and fading out as they get rich (a pale sky gains most, a deep blue is left as it is), so clouds, greys, the
 * ground and strong blues are untouched. The chroma is scaled with the luma kept while the blue has room below
 * white; past that the other two channels are pulled down instead (the hue stays, the sky deepens a little, never by
 * more than a sixth of its brightness and never to a channel at zero), so nothing clips. Exported for the tests.
 */
export function skyBoost(rgb: [number, number, number], k: number): [number, number, number] {
  const [r, g, b] = rgb;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b, other = Math.max(r, g), min = Math.min(r, g);
  if (!(k > 0) || b <= other || b <= 0) return rgb;
  const w = smoothstep(0.02, 0.12, (b - r) / b) * smoothstep(0.12, 0.35, y) * (1 - smoothstep(0.88, 0.98, y)) * (1 - smoothstep(0.45, 0.85, (b - min) / b));
  if (w <= 0) return rgb;
  const want = 1 + k * w;
  const room = b > y ? (1 - y) / (b - y) : want;
  const roomMin = min < y ? y / (y - min) : want;
  const s1 = Math.max(1, Math.min(room, roomMin, want));
  let r1 = y + s1 * (r - y), g1 = y + s1 * (g - y);
  const b1 = y + s1 * (b - y);
  let rest = want / s1;
  if (rest > 1.001) {
    // Pulling the other channels down darkens: stop at a sixth of the luma, and short of zero on either channel.
    const drop = 0.2126 * (b1 - r1) + 0.7152 * (b1 - g1);
    const min1 = Math.min(r1, g1);
    rest = Math.min(rest, drop > 0 ? 1 + (y / 6) / drop : rest, min1 < b1 ? 0.9 * (b1 / (b1 - min1)) : rest);
    if (rest > 1) {
      r1 = b1 - (b1 - r1) * rest;
      g1 = b1 - (b1 - g1) * rest;
    }
  }
  return [r1, g1, b1];
}
/** HSV hue in degrees of a display pixel (0 for grey). */
function hueOf(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b), c = max - Math.min(r, g, b);
  if (c < 1e-6) return 0;
  if (max === r) return (60 * ((g - b) / c) + 360) % 360;
  if (max === g) return 60 * ((b - r) / c) + 120;
  return 60 * ((r - g) / c) + 240;
}
/**
 * The night moves, ahead of the rest of the look and keyed on saturation over wide bands (narrow ones posterise the
 * road), never on position: low-saturation pixels lose their tint — cool tints such as headlight glare on the road
 * at any brightness, up to a moderate saturation, so the glare turns white while a blue sign stays blue; other
 * tints out of the brights, so lamplight keeps its warmth — then low-saturation pixels are darkened along a power
 * curve below `greyPivot` (the asphalt, the pavement, what is left of the sky; the darker, the more), and saturated
 * warm pixels in the mids are lifted by `warmLift` stops (lamp-lit foliage; the unlit crown is too dark and too grey
 * to qualify, so the light reads as climbing the tree). Lamps and signs sit above or outside the bands; lane lines
 * lose a little (up to 15 % at the strongest pull). The pull must stay a smooth curve: a step across a luma band
 * multiplies every frame-to-frame change of the road that sits on it. The saturation and luma the keys read are the
 * pixel's before any of this. Exported for the tests.
 */
export function nightPre(rgb: [number, number, number], L: Look): [number, number, number] {
  let [r, g, b] = rgb;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const sat = max > 0 ? (max - min) / max : 0, y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (L.greyDesat) {
    const cool = max > 0 && b > r ? smoothstep(0, 0.08, (b - r) / max) * (1 - smoothstep(0.4, 0.65, sat)) : 0;
    const s = 1 - Math.max(L.greyDesat * (1 - smoothstep(0.25, 0.5, sat)) * (1 - smoothstep(0.5, 0.8, y)), cool);
    if (s < 1) {
      r = y + s * (r - y);
      g = y + s * (g - y);
      b = y + s * (b - y);
    }
  }
  let gain = 1;
  if (L.greyPull) {
    // A power curve below the pivot, entered through a smooth min(ln(y ÷ pivot), 0): no step for the road to sit on.
    const k = 6, l = Math.log(Math.max(y, 1e-5) / L.greyPivot);
    gain *= Math.exp(L.greyPull * (1 - smoothstep(0.25, 0.75, sat)) * (-Math.log(1 + Math.exp(-k * l)) / k));
  }
  if (L.warmLift && max > 0 && (max === r || (max === g && r > b))) {
    const h = hueOf(r, g, b);
    const hw = h <= 75 ? 1 - smoothstep(55, 75, h) : h >= 330 ? smoothstep(330, 350, h) : 0;
    gain *= 2 ** (L.warmLift * hw * smoothstep(0.25, 0.55, sat) * (1 - smoothstep(0.45, 0.75, y)));
  }
  return gain === 1 ? [r, g, b] : [r * gain, g * gain, b * gain];
}
/**
 * Shadows opened, for footage exposed for the sky: below `fillPivot` a pixel is brightened by `fillSlope` of its
 * distance under the pivot (in stops), entered smoothly and levelling off at `fill` stops, so the darkest shadows get
 * the full lift and no more, black stays black and nothing above the pivot moves. The colour is scaled with the luma
 * (hue kept) and given `fillSat` more chroma at the full lift. Exported for the tests.
 */
export function shadowFill(rgb: [number, number, number], L: Look): [number, number, number] {
  const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  if (!(L.fill > 0) || !(y > 0)) return rgb;
  const k = 4, l = Math.log(y / L.fillPivot), soft = -Math.log(1 + Math.exp(-k * l)) / k;
  const cap = L.fill * Math.LN2, up = cap * Math.tanh((-L.fillSlope * soft) / cap);
  const gain = Math.exp(up), s = gain * (1 + L.fillSat * (up / cap)), y1 = y * gain;
  return [y1 + (rgb[0] - y) * s, y1 + (rgb[1] - y) * s, y1 + (rgb[2] - y) * s];
}
const hsvToRgb = (h: number, s: number, v: number): [number, number, number] => {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
};
/**
 * Foliage at dusk records as a dark olive (hue about 70°). Hues from yellow-green through green gain chroma and
 * turn towards a leaf green with the luma kept: true greens (from 80–95°) at any brightness, olive and yellow-green
 * (from 48–68°) only where the picture was dark before the shadow fill (`y0`, the luma then) — leaves at dusk, not a
 * lamp-lit wall. Greys have no hue to turn and stay grey. Exported for the tests.
 */
export function duskGreens(c: [number, number, number], L: Look, y0: number): [number, number, number] {
  const max = Math.max(c[0], c[1], c[2]), min = Math.min(c[0], c[1], c[2]);
  if (!(L.green > 0) || !(max > 0)) return c;
  const h = hueOf(c[0], c[1], c[2]), s = (max - min) / max, y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const g0 = smoothstep(80, 95, h);
  const w = (g0 + (1 - g0) * smoothstep(48, 68, h) * (1 - smoothstep(0.26, 0.46, y0))) * (1 - smoothstep(150, 185, h)) * smoothstep(0.04, 0.14, s) * (1 - smoothstep(0.75, 0.95, y));
  if (w <= 0) return c;
  const s1 = Math.min(0.92, s * (1 + L.green * w * (1 - s))), h1 = h + (108 - h) * L.greenTurn * w * (1 - smoothstep(95, 110, h));
  const o = hsvToRgb(h1, s1, max), y1 = 0.2126 * o[0] + 0.7152 * o[1] + 0.0722 * o[2], k = y1 > 0 ? y / y1 : 1;
  return [o[0] * k, o[1] * k, o[2] * k];
}
/**
 * The afterglow: bright, pale pixels that lean warm or are neutral — the band of sky over the horizon after sunset —
 * gain chroma and are pushed towards orange, luma kept. The blue sky above, the dark ground and anything already
 * rich in colour are outside the band; white walls and cars in that brightness warm a little with it. Exported for
 * the tests.
 */
export function duskGlow(c: [number, number, number], L: Look): [number, number, number] {
  const [r, g, b] = c, max = Math.max(r, g, b);
  if (!(L.glow > 0) || !(max > 0)) return c;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b, s = (max - Math.min(r, g, b)) / max;
  const w = smoothstep(0.42, 0.62, y) * smoothstep(-0.02, 0.05, (r - b) / max) * (1 - smoothstep(0.45, 0.8, s)) * (1 - smoothstep(0.93, 1, y));
  if (w <= 0) return c;
  const m = 1 + L.glow * w;
  const o = [y + (r - y) * m + L.glowWarm * w * 0.06, y + (g - y) * m + L.glowWarm * w * 0.005, y + (b - y) * m - L.glowWarm * w * 0.07];
  const y1 = 0.2126 * o[0] + 0.7152 * o[1] + 0.0722 * o[2], k = y1 > 0 ? y / y1 : 1;
  return [o[0] * k, o[1] * k, o[2] * k];
}
/** A look applied to one display-referred RGB triplet; exported for the tests and for tuning. */
export function applyLook(rgb: [number, number, number], L: Look): [number, number, number] {
  let [r, g, b] = L.fill ? shadowFill(rgb, L) : rgb;
  if (L.green) [r, g, b] = duskGreens([r, g, b], L, 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]);
  if (L.glow) [r, g, b] = duskGlow([r, g, b], L);
  if (L.sky) {
    const s = skyBoost([r, g, b], L.sky);
    const w = L.skyFloor ? smoothstep(L.skyFloor, L.skyFloor + 0.2, 0.2126 * r + 0.7152 * g + 0.0722 * b) : 1;
    r += (s[0] - r) * w;
    g += (s[1] - g) * w;
    b += (s[2] - b) * w;
  }
  if (L.greyDesat || L.greyPull || L.warmLift) [r, g, b] = nightPre([r, g, b], L);
  if (L.exposure) {
    const gain = 2 ** L.exposure;
    r *= gain;
    g *= gain;
    b *= gain;
  }
  if (L.warm) {
    r *= 1 + 0.25 * L.warm;
    b *= 1 - 0.25 * L.warm;
  }
  if (L.blueHue && b > r && b > g) g -= L.blueHue * (b - r);
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  let boost = L.sat - 1;
  if (L.vibrance) {
    // Richness as HSV saturation: 0 for grey, 1 for a pure colour; the vibrance fades out as it rises.
    const max = Math.max(r, g, b), c = max - Math.min(r, g, b);
    boost += L.vibrance * (1 - (max > 0 ? c / max : 0));
  }
  if (L.skin && boost > 0) boost *= 1 - L.skin * skinWeight(r, g, b);
  const s = (1 + boost) * (1 - L.hiDesat * smoothstep(0.7, 1, y));
  if (s !== 1) {
    r = y + s * (r - y);
    g = y + s * (g - y);
    b = y + s * (b - y);
  }
  if (L.con !== 1) {
    r = GREY_DISPLAY + (r - GREY_DISPLAY) * L.con;
    g = GREY_DISPLAY + (g - GREY_DISPLAY) * L.con;
    b = GREY_DISPLAY + (b - GREY_DISPLAY) * L.con;
  }
  const k = L.shoulder, t = L.toe;
  const sh = (v: number) => (k < 1 && v > k ? k + (1 - k) * (1 - Math.exp(-(v - k) / (1 - k))) : v);
  // The toe mirrors the shoulder: below t it eases towards 0 instead of clipping, meeting the line at t with the same slope.
  const to = (v: number) => (t > 0 && v < t ? t * Math.exp(-(t - v) / t) : v);
  const nt = L.nightToe;
  const fin = (v: number) => {
    const o = clamp01(L.lift + (1 - L.lift) * clamp01(sh(to(v))));
    return nt > 0 && o < nt ? o * smoothstep(0, nt, o) : o;
  };
  return [fin(r), fin(g), fin(b)];
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const mul3 = (m: readonly number[], v: [number, number, number]): [number, number, number] => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];

/** One log triplet → display Rec.709, for the built-in conversions. */
export function convertLog(kind: MathLutKind, rgb: [number, number, number]): [number, number, number] {
  let out: [number, number, number];
  if (kind === "dlog") {
    // Published curve and gamut, then DJI's rendering via the D-Log M code it corresponds to.
    const lin = mul3(DGAMUT_TO_709, [dlogToLinear(rgb[0]), dlogToLinear(rgb[1]), dlogToLinear(rgb[2])]);
    out = [djiTone(linearToDlogm(lin[0])), djiTone(linearToDlogm(lin[1])), djiTone(linearToDlogm(lin[2]))];
  } else {
    const c = mul3(DJI_LOG_MATRIX, rgb);
    out = [djiTone(c[0]), djiTone(c[1]), djiTone(c[2])];
  }
  const L = LOOKS[kind];
  return L === PLAIN ? [clamp01(out[0]), clamp01(out[1]), clamp01(out[2])] : applyLook(out, L);
}

/** Build a built-in conversion as a 3D LUT (33³, the industry size). */
export function buildDlogLut(kind: MathLutKind, size = 33): Lut3D {
  const data = new Float32Array(size ** 3 * 3);
  let i = 0;
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++) {
        const o = convertLog(kind, [r / (size - 1), g / (size - 1), b / (size - 1)]);
        data[i++] = o[0];
        data[i++] = o[1];
        data[i++] = o[2];
      }
  return { size, data, title: LUT_OPTIONS.find((o) => o.kind === kind)?.name ?? kind };
}

/* ------------------------------------------- DJI's own LUT file */

/** DJI's Osmo Action 6 D-Log M → Rec.709 LUT v1.0 (2025-11-13), served as downloaded from dji.com/lut. © DJI. */
export const DJI_OFFICIAL_LUT_URL = "/luts/dji-osmo-action-6-dlogm-to-rec709-v1.cube";
let officialLut: Promise<Lut3D> | null = null;
/** Fetch and parse DJI's file once per page. */
export function fetchOfficialLut(): Promise<Lut3D> {
  officialLut ??= fetch(DJI_OFFICIAL_LUT_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`Couldn't load DJI's LUT (${r.status}).`);
      return r.text();
    })
    .then((t) => parseCube(t))
    .catch((e) => {
      officialLut = null;
      throw e;
    });
  return officialLut;
}
/** A conversion built from DJI's file: as-is, or with a look applied to every entry (exact, no resampling). */
export function deriveLut(base: Lut3D, kind: FileLutKind): Lut3D {
  const name = LUT_OPTIONS.find((o) => o.kind === kind)?.name ?? kind;
  const L = LOOKS[kind];
  if (L === PLAIN) return { ...base, title: name };
  const data = new Float32Array(base.data.length);
  for (let i = 0; i < data.length; i += 3) {
    const o = applyLook([base.data[i], base.data[i + 1], base.data[i + 2]], L);
    data[i] = o[0];
    data[i + 1] = o[1];
    data[i + 2] = o[2];
  }
  return { size: base.size, data, title: name };
}

/** A LUT as .cube text, for download. */
export function lutToCube(lut: Lut3D): string {
  const lines = [`TITLE "${lut.title}"`, `LUT_3D_SIZE ${lut.size}`];
  for (let i = 0; i < lut.data.length; i += 3) lines.push(`${lut.data[i].toFixed(6)} ${lut.data[i + 1].toFixed(6)} ${lut.data[i + 2].toFixed(6)}`);
  return lines.join("\n") + "\n";
}

/* ----------------------------------------------------- adjustments */

/** Exposure, white balance, contrast, saturation on display-referred RGB in [0,1]. Same maths as the shader. */
export function adjust([r, g, b]: [number, number, number], grade: Grade): [number, number, number] {
  const exp = 2 ** grade.exposure;
  // Temperature: warm (+) lifts red and lowers blue; tint (+) lifts magenta (R+B) against green.
  const t = grade.temperature / 100, n = grade.tint / 100;
  let R = r * exp * (1 + 0.25 * t) * (1 + 0.1 * n), G = g * exp * (1 - 0.12 * n), B = b * exp * (1 - 0.25 * t) * (1 + 0.1 * n);
  // Contrast about mid-grey (0.5 display).
  const c = grade.contrast;
  R = 0.5 + (R - 0.5) * c;
  G = 0.5 + (G - 0.5) * c;
  B = 0.5 + (B - 0.5) * c;
  // Saturation about Rec.709 luma.
  const Y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const s = grade.saturation;
  R = Y + (R - Y) * s;
  G = Y + (G - Y) * s;
  B = Y + (B - Y) * s;
  const cl = (v: number) => Math.min(Math.max(v, 0), 1);
  return [cl(R), cl(G), cl(B)];
}

/** Full pipeline for one pixel (display RGB in [0,1]): LUT then adjustments. */
export function gradePixel(rgb: [number, number, number], grade: Grade, lut: Lut3D | null): [number, number, number] {
  const base = lut && grade.lut !== "none" ? sampleLut(lut, rgb[0], rgb[1], rgb[2]) : rgb;
  return adjust(base, grade);
}

/** GLSL ES 3.0 fragment shader doing the same thing per fragment: LUT (as a 2D-packed 3D texture) and adjustments. */
export const GRADE_FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uFrame;
uniform sampler2D uLut;
uniform float uLutSize;
uniform int uUseLut;
uniform float uExposure;
uniform float uTemperature;
uniform float uTint;
uniform float uContrast;
uniform float uSaturation;

vec3 sampleLut(vec3 c) {
  float n = uLutSize;
  float m = n - 1.0;
  vec3 p = clamp(c, 0.0, 1.0) * m;
  float z0 = floor(p.b);
  float z1 = min(z0 + 1.0, m);
  float tz = p.b - z0;
  // Slices stacked vertically: texel (x = r, y = z*n + g).
  vec2 uv0 = vec2((p.r + 0.5) / n, (z0 * n + p.g + 0.5) / (n * n));
  vec2 uv1 = vec2((p.r + 0.5) / n, (z1 * n + p.g + 0.5) / (n * n));
  return mix(texture(uLut, uv0).rgb, texture(uLut, uv1).rgb, tz);
}

void main() {
  vec3 c = texture(uFrame, vUv).rgb;
  if (uUseLut == 1) c = sampleLut(c);
  float e = pow(2.0, uExposure);
  float t = uTemperature / 100.0;
  float n = uTint / 100.0;
  c = vec3(c.r * e * (1.0 + 0.25 * t) * (1.0 + 0.1 * n), c.g * e * (1.0 - 0.12 * n), c.b * e * (1.0 - 0.25 * t) * (1.0 + 0.1 * n));
  c = 0.5 + (c - 0.5) * uContrast;
  float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = y + (c - y) * uSaturation;
  fragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;

/** Pack a 3D LUT into the 2D RGBA float texture the shader expects (width n, height n²); alpha is unused. */
export function lutTexture(lut: Lut3D): { width: number; height: number; data: Float32Array } {
  const n = lut.size;
  const data = new Float32Array(n * n * n * 4);
  // .cube order is already r fastest, then g, then b — exactly the stacked layout.
  for (let i = 0, j = 0; i < lut.data.length; i += 3, j += 4) {
    data[j] = lut.data[i];
    data[j + 1] = lut.data[i + 1];
    data[j + 2] = lut.data[i + 2];
    data[j + 3] = 1;
  }
  return { width: n, height: n * n, data };
}
