/**
 * Thumbnail Studio fonts: the bundled open-licence faces (served from /thumbnail-studio/fonts, loaded on demand
 * through the FontFace API so the canvas can draw with them) and fonts the user brings as files.
 */

export interface StudioFont {
  id: string;
  name: string;
  file: string;
  /** A word on where it works. */
  note: string;
}

export const FONTS: readonly StudioFont[] = [
  { id: "saira", name: "Saira ExtraBold Italic", file: "saira-extrabold-italic.ttf", note: "Wide, squared, leaning forward: motion without shouting." },
  { id: "barlow-condensed-italic", name: "Barlow Condensed Black Italic", file: "barlow-condensed-black-italic.ttf", note: "Narrow and heavy, so long titles stay large." },
  { id: "teko", name: "Teko Bold", file: "teko-bold.ttf", note: "Tall rectangular forms with a film-poster feel." },
  { id: "overpass", name: "Overpass Black", file: "overpass-black.ttf", note: "Clear upright capitals, like road signage." },
  { id: "racing-sans-one", name: "Racing Sans One", file: "racing-sans-one.ttf", note: "Sweeping slanted strokes, vintage motorsport." },
  { id: "orbitron", name: "Orbitron Black", file: "orbitron-black.ttf", note: "Angular and futuristic, for neon and tech." },
  { id: "anton", name: "Anton", file: "anton.ttf", note: "The classic tall, tight thumbnail headline." },
  { id: "bebas-neue", name: "Bebas Neue", file: "bebas-neue.ttf", note: "Clean all-caps display, lighter than Anton." },
  { id: "archivo-black", name: "Archivo Black", file: "archivo-black.ttf", note: "A wide, friendly heavy sans." },
  { id: "montserrat", name: "Montserrat Bold", file: "montserrat-bold.ttf", note: "Geometric and neutral, good for any topic." },
  { id: "bangers", name: "Bangers", file: "bangers.ttf", note: "Comic-book energy for reactions and gaming." },
  { id: "alfa-slab-one", name: "Alfa Slab One", file: "alfa-slab-one.ttf", note: "A heavy slab serif with weight and warmth." },
  { id: "pacifico", name: "Pacifico", file: "pacifico.ttf", note: "A brush script for food, travel and vlogs." },
  { id: "barlow-condensed", name: "Barlow Condensed Bold", file: "barlow-condensed-bold.ttf", note: "Compact labels and badges." },
  { id: "dm-sans", name: "DM Sans Bold", file: "dm-sans-bold.ttf", note: "A quiet sans for subtitles and captions." },
  { id: "noto-sans-jp", name: "Noto Sans JP Bold", file: "noto-sans-jp-bold.woff", note: "Japanese text. Also fills in for any face without kana or kanji." },
];
const BY_ID = new Map(FONTS.map((f) => [f.id, f]));
export const JP_FONT = "noto-sans-jp";

/** The CSS family a font id is registered under. */
export const familyOf = (id: string): string => (id.startsWith("custom:") ? `"TSC ${id.slice(7)}"` : `"TS ${BY_ID.has(id) ? id : "dm-sans"}"`);
/** What follows the chosen face on the canvas: Japanese glyphs, then the system. */
export const FALLBACK = `, "TS ${JP_FONT}", "Hiragino Sans", "Yu Gothic", "Noto Sans CJK JP", sans-serif`;
export const fontName = (id: string, custom: Record<string, string>): string => (id.startsWith("custom:") ? (custom[id.slice(7)] ?? "Your font") : (BY_ID.get(id)?.name ?? "DM Sans Bold"));

/** True when the text holds kana, kanji or full-width forms, which the Latin faces lack. */
export const needsJapanese = (text: string): boolean => /[　-ヿ㐀-鿿＀-￯]/.test(text);

const loading = new Map<string, Promise<boolean>>();

/** Load a bundled font once. Resolves false when it could not be fetched; the canvas then falls back. */
export function loadFont(id: string): Promise<boolean> {
  const font = BY_ID.get(id);
  if (!font) return Promise.resolve(false);
  let p = loading.get(id);
  if (!p) {
    const face = new FontFace(`TS ${id}`, `url(/thumbnail-studio/fonts/${font.file})`);
    p = face.load().then(
      (f) => {
        document.fonts.add(f);
        return true;
      },
      () => {
        loading.delete(id);
        return false;
      },
    );
    loading.set(id, p);
  }
  return p;
}

/** Register a font file the user picked under its asset id. Throws when the bytes are not a font. */
export async function loadCustomFont(assetId: string, bytes: ArrayBuffer): Promise<void> {
  const key = `custom:${assetId}`;
  if (loading.has(key)) return;
  const face = await new FontFace(`TSC ${assetId}`, bytes).load();
  document.fonts.add(face);
  loading.set(key, Promise.resolve(true));
}
