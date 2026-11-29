"use client";

import { trackToolComplete } from "@/lib/tool-analytics";

import { useEffect, useMemo, useRef } from "react";
import {
  useQueryState,
  parseAsString,
  parseAsInteger,
  parseAsBoolean,
  parseAsStringLiteral,
} from "nuqs";
import { ArrowLeftRight, X, AlertTriangle, ArrowRight, Info } from "lucide-react";
import {
  encodeBase64,
  decodeBase64,
  sizeDiff,
  formatBytes,
  type EncodeOptions,
  type DecodeOptions,
} from "@/lib/tools/text/base64";
import { OpenResultIn } from "@/components/open-result-in";
import { useToolHandoff } from "@/lib/tool-handoff";
import { SHARE_SYNC_EVENT } from "@/components/share-button";
import { CopyButton } from "@/components/copy-button";
import { cn } from "@/lib/utils";
import { SplitPane } from "@/components/ui/split-pane";

const OPS = ["encode", "decode"] as const;
const ALPHABETS = ["standard", "url"] as const;
const NEWLINES = ["lf", "crlf"] as const;
const ENC_INPUTS = ["text", "hex"] as const;
const DEC_OUTPUTS = ["text", "hex"] as const;
const JSON_FORMATS = ["off", "pretty", "compact"] as const;
const MINIFY_MODES = ["off", "json", "linebreaks", "whitespace"] as const;

const WRAP_PRESETS = [
  { v: 0, label: "None" },
  { v: 76, label: "76 (MIME)" },
  { v: 64, label: "64 (PEM)" },
];

export function Base64StudioWidget() {
  const [op, setOp] = useQueryState(
    "op",
    parseAsStringLiteral(OPS).withDefault("encode").withOptions({ history: "replace" }),
  );
  const [input, setInput] = useQueryState(
    "i",
    parseAsString.withDefault("").withOptions({ history: "replace", throttleMs: 300 }),
  );

  // encode options
  const [encIn, setEncIn] = useQueryState("im", parseAsStringLiteral(ENC_INPUTS).withDefault("text").withOptions({ history: "replace" }));
  const [minify, setMinify] = useQueryState("min", parseAsStringLiteral(MINIFY_MODES).withDefault("off").withOptions({ history: "replace" }));
  const [alphabet, setAlphabet] = useQueryState("al", parseAsStringLiteral(ALPHABETS).withDefault("standard").withOptions({ history: "replace" }));
  const [padding, setPadding] = useQueryState("pad", parseAsBoolean.withDefault(true).withOptions({ history: "replace" }));
  const [wrap, setWrap] = useQueryState("w", parseAsInteger.withDefault(0).withOptions({ history: "replace" }));
  const [newline, setNewline] = useQueryState("nl", parseAsStringLiteral(NEWLINES).withDefault("lf").withOptions({ history: "replace" }));
  const [dataUri, setDataUri] = useQueryState("du", parseAsBoolean.withDefault(false).withOptions({ history: "replace" }));
  const [mime, setMime] = useQueryState("mime", parseAsString.withDefault("").withOptions({ history: "replace", throttleMs: 300 }));

  // decode options
  const [lenient, setLenient] = useQueryState("len", parseAsBoolean.withDefault(true).withOptions({ history: "replace" }));
  const [decOut, setDecOut] = useQueryState("om", parseAsStringLiteral(DEC_OUTPUTS).withDefault("text").withOptions({ history: "replace" }));
  const [urlDecode, setUrlDecode] = useQueryState("ud", parseAsBoolean.withDefault(false).withOptions({ history: "replace" }));
  const [jsonFormat, setJsonFormat] = useQueryState("jf", parseAsStringLiteral(JSON_FORMATS).withDefault("off").withOptions({ history: "replace" }));
  const [jsonSort, setJsonSort] = useQueryState("js", parseAsBoolean.withDefault(false).withOptions({ history: "replace" }));

  // back-compat: old shares used ?t=base64(url)-encode/decode
  const [legacyT, setLegacyT] = useQueryState("t", parseAsString);
  const migrated = useRef(false);
  useEffect(() => {
    if (migrated.current || !legacyT) return;
    migrated.current = true;
    const t = legacyT;
    void setLegacyT(null);
    if (t.includes("decode")) void setOp("decode");
    else if (t.includes("encode")) void setOp("encode");
    if (t.startsWith("base64url")) {
      void setAlphabet("url");
      if (t.includes("encode")) void setPadding(false);
    }
  }, [legacyT, setLegacyT, setOp, setAlphabet, setPadding]);

  const handoff = useToolHandoff("text", (text) => { void setInput(text); });

  const encodeOpts: EncodeOptions = useMemo(
    () => ({ input: encIn, minify, alphabet, padding, wrap, newline, dataUri, mime }),
    [encIn, minify, alphabet, padding, wrap, newline, dataUri, mime],
  );
  const decodeOpts: DecodeOptions = useMemo(
    () => ({ lenient, output: decOut, urlDecode, jsonFormat, jsonSortKeys: jsonSort }),
    [lenient, decOut, urlDecode, jsonFormat, jsonSort],
  );

  const result = useMemo(
    () => (op === "encode" ? encodeBase64(input, encodeOpts) : decodeBase64(input, decodeOpts)),
    [op, input, encodeOpts, decodeOpts],
  );
  const output = result.ok ? result.value : "";
  const error = result.ok ? null : result.error;
  const note = result.ok ? result.note : null;
  const diff = result.ok && input ? sizeDiff(result.inBytes, result.outBytes) : null;
  const chars = result.ok && input ? { in: result.inChars, out: result.outChars } : null;

  useEffect(() => {
    const sync = () => {
      const url = new URL(window.location.href);
      url.searchParams.set("i", input);
      url.searchParams.set("op", op);
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    };
    window.addEventListener(SHARE_SYNC_EVENT, sync);
    return () => window.removeEventListener(SHARE_SYNC_EVENT, sync);
  }, [input, op]);

  const swap = () => {
    setOp(op === "encode" ? "decode" : "encode");
    if (output) setInput(output);
  };

  const wrapIsCustom = wrap !== 0 && !WRAP_PRESETS.some((p) => p.v === wrap);

  return (
    <div className="space-y-3">
      {handoff && <p role="status" className="text-xs text-muted">{handoff}</p>}

      {/* direction */}
      <div className="panel flex flex-wrap items-center gap-2 p-2">
        <Segmented
          value={op}
          onChange={(v) => setOp(v)}
          options={[
            { v: "encode", label: "Encode" },
            { v: "decode", label: "Decode" },
          ]}
        />
        <div className="ml-auto">
          <button
            onClick={swap}
            title="Swap: send the output back as input and flip the direction"
            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border border-edge px-2.5 font-mono text-xs text-muted transition-colors hover:border-accent hover:text-accent"
          >
            <ArrowLeftRight size={13} /> Swap
          </button>
        </div>
      </div>

      {/* options */}
      <div className="panel flex flex-wrap items-end gap-x-5 gap-y-3 p-3">
        {op === "encode" ? (
          <>
            <Field label="Input is">
              <Segmented value={encIn} onChange={(v) => setEncIn(v)} options={[{ v: "text", label: "Text" }, { v: "hex", label: "Hex" }]} />
            </Field>
            {encIn === "text" && (
              <Field label="Minify input">
                <select
                  value={minify}
                  onChange={(e) => setMinify(e.target.value as (typeof MINIFY_MODES)[number])}
                  className="input h-8 font-mono text-xs"
                  title="Strip formatting before encoding to shorten the result"
                >
                  <option value="off">Off</option>
                  <option value="json">JSON (compact)</option>
                  <option value="linebreaks">Strip line breaks</option>
                  <option value="whitespace">Remove all whitespace</option>
                </select>
              </Field>
            )}
            <Field label="Alphabet">
              <Segmented
                value={alphabet}
                onChange={(v) => setAlphabet(v)}
                options={[{ v: "standard", label: "Standard +/" }, { v: "url", label: "URL-safe -_" }]}
              />
            </Field>
            <Field label="Padding">
              <Toggle checked={padding} onChange={setPadding} label={padding ? "with =" : "no ="} />
            </Field>
            <Field label="Data URI">
              <Toggle checked={dataUri} onChange={setDataUri} label={dataUri ? "on" : "off"} />
            </Field>
            {dataUri ? (
              <Field label="MIME type">
                <input
                  value={mime}
                  onChange={(e) => setMime(e.target.value)}
                  placeholder="application/octet-stream"
                  className="input h-8 w-48 font-mono text-xs"
                />
              </Field>
            ) : (
              <>
                <Field label="Line wrap">
                  <select
                    value={wrapIsCustom ? "custom" : String(wrap)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setWrap(val === "custom" ? 80 : Number(val));
                    }}
                    className="input h-8 font-mono text-xs"
                  >
                    {WRAP_PRESETS.map((p) => (
                      <option key={p.v} value={String(p.v)}>{p.label}</option>
                    ))}
                    <option value="custom">Custom…</option>
                  </select>
                </Field>
                {wrapIsCustom && (
                  <Field label="Width">
                    <input
                      type="number"
                      min={1}
                      value={wrap}
                      onChange={(e) => setWrap(Math.max(1, Math.round(Number(e.target.value) || 1)))}
                      className="input h-8 w-20 font-mono text-xs"
                    />
                  </Field>
                )}
                {wrap > 0 && (
                  <Field label="Newline">
                    <Segmented value={newline} onChange={(v) => setNewline(v)} options={[{ v: "lf", label: "LF" }, { v: "crlf", label: "CRLF" }]} />
                  </Field>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <Field label="Lenient">
              <Toggle checked={lenient} onChange={setLenient} label={lenient ? "ignore stray chars" : "strict"} />
            </Field>
            <Field label="Output as">
              <Segmented value={decOut} onChange={(v) => setDecOut(v)} options={[{ v: "text", label: "Text" }, { v: "hex", label: "Hex dump" }]} />
            </Field>
            {decOut === "text" && (
              <>
                <Field label="URL-decode">
                  <Toggle checked={urlDecode} onChange={setUrlDecode} label={urlDecode ? "on" : "off"} />
                </Field>
                <Field label="JSON (jq)">
                  <Segmented
                    value={jsonFormat}
                    onChange={(v) => setJsonFormat(v)}
                    options={[{ v: "off", label: "Off" }, { v: "pretty", label: "Pretty ." }, { v: "compact", label: "-c" }]}
                  />
                </Field>
                {jsonFormat !== "off" && (
                  <Field label="Sort keys">
                    <Toggle checked={jsonSort} onChange={setJsonSort} label={jsonSort ? "-S" : "off"} />
                  </Field>
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* size diff */}
      {diff && chars && <SizeBar op={op} diff={diff} chars={chars} />}
      {note && (
        <p className="flex items-center gap-1.5 px-1 font-mono text-xs text-warn">
          <Info size={13} className="shrink-0" /> {note}
        </p>
      )}

      {/* io grid */}
      <SplitPane
        id="base64-studio"
        defaultRatio={0.5}
        minFirst={260}
        minSecond={260}
        collapsible="both"
        firstLabel="input"
        secondLabel="output"
        stackBelow="lg"
        gap={12}
        first={
          <div className="panel registered flex flex-col">
            <div className="flex items-center justify-between border-b border-edge px-3 py-2">
              <span className="readout">Input</span>
              {input && (
                <button onClick={() => setInput("")} className="inline-flex items-center gap-1 font-mono text-xs text-faint hover:text-danger">
                  <X size={12} /> Clear
                </button>
              )}
            </div>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              spellCheck={false}
              placeholder={op === "encode" ? (encIn === "hex" ? "Paste hex bytes, e.g. 48 65 6c 6c 6f…" : "Paste or type text to encode…") : "Paste Base64 (or a data: URI) to decode…"}
              className="min-h-[260px] flex-1 resize-y bg-transparent p-3 font-mono text-sm leading-relaxed text-ink outline-none placeholder:text-faint"
            />
          </div>
        }
        second={
          <div className={cn("panel registered flex flex-col", error && "border-danger/50")}>
            <div className="flex items-center justify-between border-b border-edge px-3 py-2">
              <span className="readout">Output</span>
              <CopyButton value={output} label="Copy result" onCopied={() => trackToolComplete("base64", "copy")} />
            </div>
            {error ? (
              <div className="flex min-h-[260px] flex-1 items-center justify-center p-6">
                <div className="flex max-w-sm items-start gap-2 text-sm text-danger">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                  <span className="font-mono">{error}</span>
                </div>
              </div>
            ) : (
              <textarea
                value={output}
                readOnly
                spellCheck={false}
                placeholder="Result appears here…"
                className="min-h-[260px] flex-1 resize-y select-all bg-transparent p-3 font-mono text-sm leading-relaxed text-ink outline-none placeholder:text-faint"
              />
            )}
            {op === "decode" && decOut === "text" && (
              <div className="px-3 py-2"><OpenResultIn value={output} targets={["json", "schema"]} /></div>
            )}
          </div>
        }
      />
    </div>
  );
}

/* ----------------------------------------------------------------- size bar */

function SizeBar({
  op,
  diff,
  chars,
}: {
  op: string;
  diff: ReturnType<typeof sizeDiff>;
  chars: { in: number; out: number };
}) {
  const grew = diff.delta > 0;
  const same = diff.delta === 0;
  const tone = same ? "text-muted" : grew ? "text-warn" : "text-positive";
  const inLabel = op === "encode" ? "source" : "Base64";
  const outLabel = op === "encode" ? "Base64" : "decoded";
  const deltaStr = same ? "no change" : `${grew ? "+" : "−"}${formatBytes(Math.abs(diff.delta))}`;
  const pctStr = `${grew ? "+" : diff.pct < 0 ? "−" : ""}${Math.abs(diff.pct).toFixed(1)}%`;
  const cfmt = (n: number) => `${n.toLocaleString()} char${n === 1 ? "" : "s"}`;
  return (
    <div className="panel flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 readout tabular">
      <span className="flex items-center gap-2">
        <span className="text-faint">{inLabel}</span>
        <span className="text-ink">{formatBytes(diff.inBytes)}</span>
        <span className="text-faint">·</span>
        <span className="text-ink">{cfmt(chars.in)}</span>
        <ArrowRight size={12} className="text-faint" />
        <span className="text-faint">{outLabel}</span>
        <span className="text-ink">{formatBytes(diff.outBytes)}</span>
        <span className="text-faint">·</span>
        <span className="text-ink">{cfmt(chars.out)}</span>
      </span>
      <span className={cn("flex items-center gap-2", tone)}>
        <span>{deltaStr}</span>
        <span>·</span>
        <span>{pctStr}</span>
        <span>·</span>
        <span>×{diff.ratio.toFixed(3)}</span>
      </span>
    </div>
  );
}

/* --------------------------------------------------------------- controls */

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="readout">{label}</span>
      {children}
    </label>
  );
}

function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { v: T; label: string }[];
}) {
  return (
    <div className="inline-flex h-8 items-center rounded-[var(--radius-sm)] border border-edge bg-base p-0.5">
      {options.map((o) => (
        <button
          key={o.v}
          onClick={() => onChange(o.v)}
          className={cn(
            "h-full rounded-[calc(var(--radius-sm)-2px)] px-2.5 font-mono text-xs transition-colors",
            o.v === value ? "bg-accent text-on-accent" : "text-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      role="switch"
      aria-checked={checked}
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-[var(--radius-sm)] border px-2.5 font-mono text-xs transition-colors",
        checked ? "border-accent text-accent" : "border-edge text-muted hover:text-ink",
      )}
    >
      <span className={cn("inline-block h-3 w-3 rounded-full border", checked ? "border-accent bg-accent" : "border-edge")} />
      {label}
    </button>
  );
}
