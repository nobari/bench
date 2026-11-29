/**
 * Base64 engine for the dedicated Base64 Encode & Decode tool.
 *
 * Pure & deterministic (so every result is shareable via the URL) and SSR-safe —
 * it only touches TextEncoder/TextDecoder/btoa-free manual codecs, never the DOM.
 *
 * Beyond plain encode/decode it exposes the knobs people actually reach for:
 *   - alphabet (standard `+/` or URL-safe `-_`), padding on/off
 *   - line wrapping (MIME 76 / PEM 64 / custom) with LF or CRLF
 *   - data-URI wrapping with a MIME type
 *   - input read as UTF-8 text OR hex; output shown as UTF-8 text OR a hex dump
 *   - a post-decode pipeline: URL-decode, and JSON reformat
 *     (pretty / compact `jq -c` / sort keys `jq -S`)
 * Each call also reports the payload size before and after for a size-diff readout.
 */

import { parseJson, sortDeep, formatJson } from "@/lib/tools/json/utils";

export type Alphabet = "standard" | "url";
export type Newline = "lf" | "crlf";
export type EncodeInput = "text" | "hex";
export type DecodeOutput = "text" | "hex";
export type JsonFormat = "off" | "pretty" | "compact";
/** Pre-encode minification of a text payload, to shorten the result. */
export type MinifyMode = "off" | "json" | "linebreaks" | "whitespace";

export interface EncodeOptions {
  /** Interpret the input box as UTF-8 text or as hex bytes. */
  input: EncodeInput;
  /** Strip formatting from the text before encoding (text input only). */
  minify: MinifyMode;
  alphabet: Alphabet;
  /** Emit `=` padding. */
  padding: boolean;
  /** Wrap the Base64 every N characters; 0 disables wrapping. */
  wrap: number;
  newline: Newline;
  /** Wrap the result as a `data:<mime>;base64,…` URI (disables line wrapping). */
  dataUri: boolean;
  mime: string;
}

export interface DecodeOptions {
  /** Ignore whitespace, strip a data-URI prefix, accept either alphabet, auto-pad. */
  lenient: boolean;
  /** Show the decoded bytes as UTF-8 text or a hex dump. */
  output: DecodeOutput;
  /** Post-decode: percent-decode the text. */
  urlDecode: boolean;
  /** Post-decode: reformat the text as JSON. */
  jsonFormat: JsonFormat;
  /** Post-decode: sort object keys (only when jsonFormat ≠ off). */
  jsonSortKeys: boolean;
}

export type Base64Result =
  | {
      ok: true;
      value: string;
      /** Size of the meaningful input payload, in bytes. */
      inBytes: number;
      /** Size of the meaningful output payload, in bytes. */
      outBytes: number;
      /** Character length of the input payload (its string form). */
      inChars: number;
      /** Character length of the output string. */
      outChars: number;
      /** A non-fatal note, e.g. when a step was skipped. */
      note?: string;
    }
  | { ok: false; error: string };

/* ------------------------------------------------------------------ helpers */

const STD = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: false });

const REV: Int16Array = (() => {
  const r = new Int16Array(128).fill(-1);
  for (let i = 0; i < STD.length; i++) r[STD.charCodeAt(i)] = i;
  return r;
})();

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

function bytesToBase64(bytes: Uint8Array, alphabet: Alphabet, padding: boolean): string {
  const chars = alphabet === "url" ? STD.slice(0, 62) + "-_" : STD;
  let out = "";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] + chars[(n >> 6) & 63] + chars[n & 63];
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = bytes[i] << 16;
    out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63];
    if (padding) out += "==";
  } else if (rem === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] + chars[(n >> 6) & 63];
    if (padding) out += "=";
  }
  return out;
}

/** Normalise a Base64 string to standard-alphabet form, padding kept. */
function normalizeB64(input: string, lenient: boolean): string {
  let s = input;
  if (lenient) {
    const m = s.match(/^\s*data:[^,]*;base64,/i);
    if (m) s = s.slice(m[0].length);
    s = s.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  }
  return s;
}

function b64StrToBytes(s: string): Uint8Array {
  if (s.length % 4 === 1) {
    throw new Error("Invalid Base64: length leaves a dangling character.");
  }
  const bytes = new Uint8Array(Math.floor((s.length * 3) / 4));
  let bi = 0;
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    const v = code < 128 ? REV[code] : -1;
    if (v === -1) {
      const ch = s[i] === " " ? "space" : `'${s[i]}'`;
      throw new Error(`Invalid Base64 character ${ch} at position ${i}. Turn on lenient decoding to ignore stray characters.`);
    }
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[bi++] = (acc >> bits) & 0xff;
    }
  }
  return bytes.subarray(0, bi);
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/0x/gi, "").replace(/[\s:,_-]/g, "");
  if (!/^[0-9a-fA-F]*$/.test(clean)) throw new Error("Hex input contains non-hex characters.");
  if (clean.length % 2 !== 0) throw new Error("Hex input must have an even number of digits.");
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function bytesToHexDump(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  const lines: string[] = [];
  for (let off = 0; off < bytes.length; off += 16) {
    let hex = "";
    let ascii = "";
    for (let i = 0; i < 16; i++) {
      if (i === 8) hex += " ";
      const idx = off + i;
      if (idx < bytes.length) {
        const b = bytes[idx];
        hex += b.toString(16).padStart(2, "0") + " ";
        ascii += b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : ".";
      } else {
        hex += "   ";
      }
    }
    lines.push(`${off.toString(16).padStart(8, "0")}  ${hex.trimEnd().padEnd(49)} |${ascii}|`);
  }
  return lines.join("\n");
}

function wrapLines(s: string, width: number, nl: string): string {
  if (!width || width <= 0) return s;
  const parts: string[] = [];
  for (let i = 0; i < s.length; i += width) parts.push(s.slice(i, i + width));
  return parts.join(nl);
}

function minifyText(text: string, mode: MinifyMode): { text: string; note?: string } {
  switch (mode) {
    case "json": {
      const p = parseJson(text);
      if (!p.ok) return { text, note: "Input is not valid JSON — minify was skipped." };
      return { text: JSON.stringify(p.value) };
    }
    case "linebreaks":
      return { text: text.replace(/\r\n|\r|\n/g, "") };
    case "whitespace":
      return { text: text.replace(/\s+/g, "") };
    default:
      return { text };
  }
}

function applyJson(
  text: string,
  fmt: JsonFormat,
  sort: boolean,
): { text: string; note?: string } {
  if (fmt === "off") return { text };
  const parsed = parseJson(text);
  if (!parsed.ok) return { text, note: "Output is not valid JSON — JSON formatting was skipped." };
  const v = sort ? sortDeep(parsed.value) : parsed.value;
  return { text: fmt === "compact" ? JSON.stringify(v) : formatJson(v, 2) };
}

/* -------------------------------------------------------------- public API */

export function encodeBase64(input: string, o: EncodeOptions): Base64Result {
  let source = input;
  let note: string | undefined;
  if (o.input === "text" && o.minify !== "off") {
    const m = minifyText(input, o.minify);
    source = m.text;
    note = m.note;
  }
  let bytes: Uint8Array;
  try {
    bytes = o.input === "hex" ? hexToBytes(input) : enc.encode(source);
  } catch (e) {
    return { ok: false, error: msg(e) };
  }
  const b64 = bytesToBase64(bytes, o.alphabet, o.padding);
  let value: string;
  if (o.dataUri) {
    const mime = o.mime.trim() || "application/octet-stream";
    value = `data:${mime};base64,${b64}`;
  } else {
    value = wrapLines(b64, o.wrap, o.newline === "crlf" ? "\r\n" : "\n");
  }
  const inChars = o.input === "hex" ? bytes.length : source.length;
  return {
    ok: true,
    value,
    inBytes: bytes.length,
    outBytes: enc.encode(value).length,
    inChars,
    outChars: value.length,
    note,
  };
}

export function decodeBase64(input: string, o: DecodeOptions): Base64Result {
  const clean = normalizeB64(input, o.lenient);
  let bytes: Uint8Array;
  try {
    bytes = b64StrToBytes(clean.replace(/=+$/, ""));
  } catch (e) {
    return { ok: false, error: msg(e) };
  }
  const inBytes = clean.length;
  const outBytes = bytes.length;

  if (o.output === "hex") {
    const dump = bytesToHexDump(bytes);
    return { ok: true, value: dump, inBytes, outBytes, inChars: clean.length, outChars: dump.length };
  }

  let text = dec.decode(bytes);
  let note: string | undefined;
  if (o.urlDecode) {
    try {
      text = decodeURIComponent(text);
    } catch {
      note = "Could not URL-decode the output — left unchanged.";
    }
  }
  if (o.jsonFormat !== "off") {
    const j = applyJson(text, o.jsonFormat, o.jsonSortKeys);
    text = j.text;
    note = j.note ?? note;
  }
  return { ok: true, value: text, inBytes, outBytes, inChars: clean.length, outChars: text.length, note };
}

/** Size-diff summary for the readout bar. `ratio` is out/in. */
export function sizeDiff(inBytes: number, outBytes: number) {
  const delta = outBytes - inBytes;
  const ratio = inBytes === 0 ? 0 : outBytes / inBytes;
  const pct = inBytes === 0 ? 0 : (delta / inBytes) * 100;
  return { inBytes, outBytes, delta, ratio, pct };
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 2 : 1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}
