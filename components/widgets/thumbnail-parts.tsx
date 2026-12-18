"use client";
/**
 * The Thumbnail Studio's panels: the small controls they share (slider, colour field, segmented choice) and the
 * inspector for each kind of layer, the photo, the colour grade and depth. Pure presentation: every change goes
 * back to the studio as a function over the cover or the layer, with a token so a slider drag is one undo step.
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AlignCenter, AlignLeft, AlignRight, ArrowLeftRight, ChevronDown, Crosshair, FlipHorizontal2, FlipVertical2, Pipette, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { FONTS, familyOf, fontName } from "@/lib/tools/media/thumbnail/fonts";
import { HUE_BANDS, LOOK_GROUPS, LOOKS, SPLIT_PAIRS, TONE_CONTROLS, defaultGrade, lookById, type Grade } from "@/lib/tools/media/thumbnail/looks";
import { BACKDROPS, BADGE_PALETTE, BADGE_TEXTS, BLENDS, DEPTH_CONTROLS, DEPTH_SETS, FINISHES, SHAPES, defaultDepth, depthPreset, depthPresetIndex, type BadgeLayer, type Blend, type Cover, type ImageLayer, type Layer, type ShapeLayer, type TextLayer } from "@/lib/tools/media/thumbnail/model";
import { lookTile, type Box, type Env } from "@/lib/tools/media/thumbnail/render";

export const BTN = "inline-flex h-8 items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-edge bg-surface px-2.5 text-[12.5px] text-ink transition-colors hover:border-edge-bright hover:bg-raised disabled:pointer-events-none disabled:opacity-40";
export const BTN_ON = "border-accent bg-accent-soft text-accent";
export const ICON_BTN = "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-edge bg-surface text-muted transition-colors hover:border-edge-bright hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-40";
export const LINK = "text-[12px] text-accent underline decoration-dotted underline-offset-2 hover:decoration-solid disabled:opacity-40";
const FIELD = "h-8 w-full min-w-0 rounded-[var(--radius-sm)] border border-edge bg-base px-2 font-mono text-[12px] text-ink outline-none hover:border-edge-bright focus:border-accent";

/** What the panels share without passing it through every prop: colours found in the photo, and uploaded font names. */
export const StudioContext = createContext<{ palette: string[]; customFonts: Record<string, string> }>({ palette: [], customFonts: {} });

export type Edit<T> = (fn: (v: T) => T, token?: string) => void;

export function Section({ title, hint, open = true, action, children }: { title: string; hint?: string; open?: boolean; action?: ReactNode; children: ReactNode }) {
  return (
    <details open={open} className="group border-t border-edge first:border-t-0">
      <summary className="flex cursor-pointer list-none items-center gap-2 py-2.5 [&::-webkit-details-marker]:hidden">
        <ChevronDown size={14} className="shrink-0 text-faint transition-transform group-[&:not([open])]:-rotate-90" />
        <span className="text-[13px] font-medium text-ink">{title}</span>
        {hint && <span className="truncate text-[11.5px] text-faint">{hint}</span>}
        {action && (
          <span className="ml-auto" onClick={(e) => e.preventDefault()}>
            {action}
          </span>
        )}
      </summary>
      <div className="flex flex-col gap-3 pb-3.5">{children}</div>
    </details>
  );
}

export function Range({ label, value, min, max, step = 1, suffix = "", reset, onChange, disabled }: { label: string; value: number; min: number; max: number; step?: number; suffix?: string; reset?: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1", disabled && "opacity-45")}>
      <span className="flex items-baseline justify-between gap-2 text-[12px] text-muted">
        <span className="truncate">{label}</span>
        <span className="tabular font-mono text-[11px] text-faint">
          {Math.round(value * 10) / 10}
          {suffix}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        title={reset === undefined ? undefined : "Double-click to reset"}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={reset === undefined ? undefined : () => onChange(reset)}
        className="h-4 w-full accent-[var(--accent)]"
      />
    </label>
  );
}

export function Num({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[12px] text-muted">
      {label}
      <input
        type="number"
        className={FIELD}
        min={min}
        max={max}
        value={Math.round(value)}
        onChange={(e) => {
          if (e.target.value !== "" && Number.isFinite(e.target.valueAsNumber)) onChange(Math.min(max, Math.max(min, e.target.valueAsNumber)));
        }}
      />
    </label>
  );
}

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };

export function Color({ label, value, onChange, disabled }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const { palette } = useContext(StudioContext);
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [dropper, setDropper] = useState(false);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active && "EyeDropper" in window) setDropper(true);
    });
    return () => {
      active = false;
    };
  }, []);
  const commit = (text: string) => {
    let v = text.trim().replace(/^#/, "");
    if (/^[a-f0-9]{3}$/i.test(v)) v = [...v].map((c) => c + c).join("");
    if (/^[a-f0-9]{6}$/i.test(v)) onChange("#" + v.toLowerCase());
  };
  const pick = async () => {
    try {
      const ctor = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper;
      if (ctor) onChange((await new ctor().open()).sRGBHex.toLowerCase());
    } catch {
      /* Cancelled. */
    }
  };
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", disabled && "pointer-events-none opacity-45")}>
      <span className="text-[12px] text-muted">{label}</span>
      <div className="flex h-8 items-center gap-1 rounded-[var(--radius-sm)] border border-edge bg-base pl-1 pr-0.5 hover:border-edge-bright">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value.toLowerCase())} aria-label={label} className="h-6 w-7 shrink-0 cursor-pointer border-0 bg-transparent p-0" />
        <input
          type="text"
          spellCheck={false}
          maxLength={7}
          aria-label={`${label} hex code`}
          value={draft ?? value.toUpperCase()}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setDraft(e.target.value);
            if (/^#?[a-f0-9]{6}$/i.test(e.target.value.trim())) commit(e.target.value);
          }}
          onBlur={(e) => {
            commit(e.target.value);
            setDraft(null);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="h-full w-full min-w-0 bg-transparent font-mono text-[11.5px] text-ink outline-none"
        />
        {(palette.length > 0 || dropper) && (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} title="Colours from the photo" className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] text-faint hover:bg-raised hover:text-ink", open && "bg-raised text-ink")}>
            <Pipette size={13} />
          </button>
        )}
      </div>
      {open && (
        <div className="flex flex-wrap items-center gap-1">
          {palette.map((hex) => (
            <button key={hex} type="button" title={`${hex.toUpperCase()} · from the photo`} onClick={() => onChange(hex)} className="h-5 w-5 rounded-[3px] border border-edge hover:border-accent" style={{ background: hex }} />
          ))}
          {["#fffdf5", "#0a1622", "#ffcd60", "#e0201b"].map((hex) => (
            <button key={hex} type="button" title={hex.toUpperCase()} onClick={() => onChange(hex)} className="h-5 w-5 rounded-full border border-edge hover:border-accent" style={{ background: hex }} />
          ))}
          {dropper && (
            <button type="button" onClick={pick} className={LINK}>
              Pick from screen
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Seg<T extends string>({ label, value, options, onChange }: { label?: string; value: T; options: readonly (readonly [T, ReactNode, string?])[]; onChange: (v: T) => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {label && <span className="text-[12px] text-muted">{label}</span>}
      <div role="group" aria-label={label} className="flex h-8 rounded-[var(--radius-sm)] border border-edge bg-base p-0.5">
        {options.map(([v, node, title]) => (
          <button key={v} type="button" title={title} aria-pressed={v === value} onClick={() => onChange(v)} className={cn("flex min-w-0 flex-1 items-center justify-center gap-1 rounded-[3px] px-1.5 text-[12px] text-muted hover:text-ink", v === value && "bg-accent text-on-accent hover:text-on-accent")}>
            {node}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-ink">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-3.5 w-3.5 accent-[var(--accent)]" />
      {label}
    </label>
  );
}

function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[12px] text-muted">
      {label}
      <select className={cn(FIELD, "font-sans")} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, name]) => (
          <option key={v} value={v}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

const Two = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-2 gap-x-3 gap-y-3">{children}</div>;
const Chips = ({ children, label }: { children: ReactNode; label: string }) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
    {children}
  </div>
);
const CHIP = "inline-flex h-7 items-center gap-1.5 rounded-full border border-edge bg-surface px-2.5 text-[12px] text-ink hover:border-edge-bright hover:bg-raised";

// ── Fonts ─────────────────────────────────────────────────────────────────────────────────────────────────────

function FontPicker({ value, sample, onChange, onUpload }: { value: string; sample: string; onChange: (id: string) => void; onUpload: () => void }) {
  const { customFonts } = useContext(StudioContext);
  const [open, setOpen] = useState(false);
  const word = (sample.trim().split("\n")[0] || "Headline").slice(0, 14);
  const fonts: [string, string, string][] = [...Object.entries(customFonts).map(([id, name]): [string, string, string] => [`custom:${id}`, name, "Your font file."]), ...FONTS.map((f): [string, string, string] => [f.id, f.name, f.note])];
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12px] text-muted">Font</span>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={cn(BTN, "h-10 justify-between px-3")}>
        <span className="truncate text-[19px] leading-none" style={{ fontFamily: `${familyOf(value)}, sans-serif` }}>
          {word}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-faint">
          {fontName(value, customFonts)}
          <ChevronDown size={13} className={cn("transition-transform", open && "rotate-180")} />
        </span>
      </button>
      {open && (
        <div className="grid max-h-72 grid-cols-2 gap-1.5 overflow-y-auto rounded-[var(--radius-sm)] border border-edge bg-base p-1.5">
          {fonts.map(([id, name, note]) => (
            <button key={id} type="button" title={note} aria-pressed={id === value} onClick={() => onChange(id)} className={cn("flex min-w-0 flex-col items-start gap-1 rounded-[var(--radius-sm)] border border-edge bg-surface px-2 py-1.5 text-left hover:border-edge-bright", id === value && BTN_ON)}>
              <span className="w-full truncate text-[18px] leading-tight text-ink" style={{ fontFamily: `${familyOf(id)}, sans-serif` }}>
                {word}
              </span>
              <span className="w-full truncate text-[10.5px] text-faint">{name}</span>
            </button>
          ))}
          <button type="button" onClick={onUpload} className="col-span-2 flex h-9 items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-dashed border-edge text-[12px] text-muted hover:border-accent hover:text-accent">
            <Upload size={13} /> Use your own font file (TTF, OTF, WOFF)
          </button>
        </div>
      )}
    </div>
  );
}

// ── Layer inspectors ──────────────────────────────────────────────────────────────────────────────────────────

function ShadowControls({ layer, edit, unit }: { layer: Layer; edit: Edit<Layer>; unit: number }) {
  const s = layer.shadow;
  const set = (p: Partial<Layer["shadow"]>, token: string) => edit((l) => ({ ...l, shadow: { ...l.shadow, ...p } }), token);
  return (
    <Section title="Shadow & glow" hint={s.opacity ? `${s.opacity}%` : "off"} open={false}>
      <Chips label="Shadow presets">
        {(
          [
            ["None", { opacity: 0 }],
            ["Soft", { color: "#000c1a", opacity: 57, blur: 14 * unit, dx: 0, dy: 5 * unit }],
            ["Hard", { color: "#000000", opacity: 90, blur: 0, dx: 5 * unit, dy: 5 * unit }],
            ["Long", { color: "#000c1a", opacity: 70, blur: 22 * unit, dx: 0, dy: 16 * unit }],
            ["Glow", { color: "#ffffff", opacity: 90, blur: 24 * unit, dx: 0, dy: 0 }],
            ["Neon", { color: "#00cffe", opacity: 100, blur: 28 * unit, dx: 0, dy: 0 }],
          ] as const
        ).map(([name, p]) => (
          <button key={name} type="button" className={CHIP} onClick={() => set(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "number" ? Math.round(v) : v])), "")}>
            {name}
          </button>
        ))}
      </Chips>
      <Two>
        <Color label="Colour" value={s.color} onChange={(color) => set({ color }, "sh-color")} />
        <Range label="Strength" value={s.opacity} min={0} max={100} suffix="%" onChange={(opacity) => set({ opacity }, "sh-op")} />
        <Range label="Softness" value={s.blur} min={0} max={Math.round(80 * unit)} onChange={(blur) => set({ blur }, "sh-blur")} />
        <Range label="Down" value={s.dy} min={Math.round(-40 * unit)} max={Math.round(40 * unit)} reset={0} onChange={(dy) => set({ dy }, "sh-dy")} />
        <Range label="Across" value={s.dx} min={Math.round(-40 * unit)} max={Math.round(40 * unit)} reset={0} onChange={(dx) => set({ dx }, "sh-dx")} />
      </Two>
    </Section>
  );
}

function Placement({ layer, box, cover, edit }: { layer: Layer; box: Box | undefined; cover: Cover; edit: Edit<Layer> }) {
  const margin = Math.round(cover.w * 0.042);
  const marginY = Math.round(cover.h * (cover.h > cover.w ? 0.07 : 0.06));
  // Move the layer so its drawn box (not its anchor) lands on the edge, the centre or the far edge.
  const snap = (axis: "x" | "y", where: 0 | 1 | 2) => {
    if (!box) return;
    const a = (box.rotation * Math.PI) / 180;
    const half = axis === "x" ? (Math.abs(box.w * Math.cos(a)) + Math.abs(box.h * Math.sin(a))) / 2 : (Math.abs(box.w * Math.sin(a)) + Math.abs(box.h * Math.cos(a))) / 2;
    const size = axis === "x" ? cover.w : cover.h;
    const m = axis === "x" ? margin : marginY;
    const target = where === 0 ? m + half : where === 1 ? size / 2 : size - m - half;
    const delta = Math.round(target - (axis === "x" ? box.cx : box.cy));
    edit((l) => ({ ...l, [axis]: l[axis] + delta }));
  };
  return (
    <Section title="Position" hint={`${Math.round(layer.x)}, ${Math.round(layer.y)}`} open={false}>
      <div className="grid grid-cols-6 gap-1">
        {(["Left", "Centre", "Right"] as const).map((n, i) => (
          <button key={n} type="button" className={cn(BTN, "px-0 text-[11.5px]")} disabled={!box} onClick={() => snap("x", i as 0 | 1 | 2)}>
            {n}
          </button>
        ))}
        {(["Top", "Middle", "Bottom"] as const).map((n, i) => (
          <button key={n} type="button" className={cn(BTN, "px-0 text-[11.5px]")} disabled={!box} onClick={() => snap("y", i as 0 | 1 | 2)}>
            {n}
          </button>
        ))}
      </div>
      <Two>
        <Num label="X" value={layer.x} min={-cover.w} max={cover.w * 2} onChange={(x) => edit((l) => ({ ...l, x }), "pos-x")} />
        <Num label="Y" value={layer.y} min={-cover.h} max={cover.h * 2} onChange={(y) => edit((l) => ({ ...l, y }), "pos-y")} />
        <Range label="Rotation" value={layer.rotation} min={-180} max={180} suffix="°" reset={0} onChange={(rotation) => edit((l) => ({ ...l, rotation }), "rot")} />
        <Range label="Opacity" value={layer.opacity} min={0} max={100} suffix="%" reset={100} onChange={(opacity) => edit((l) => ({ ...l, opacity }), "op")} />
        <Select<Blend> label="Blend" value={layer.blend} options={BLENDS} onChange={(blend) => edit((l) => ({ ...l, blend }))} />
      </Two>
    </Section>
  );
}

function TextInspector({ layer, cover, edit, onUploadFont }: { layer: TextLayer; cover: Cover; edit: Edit<Layer>; onUploadFont: () => void }) {
  const up = (p: Partial<TextLayer>, token = "") => edit((l) => (l.kind === "text" ? { ...l, ...p } : l), token);
  const unit = Math.min(cover.w, cover.h) / 720;
  const finish = FINISHES.findIndex((f) => JSON.stringify(f.set) === JSON.stringify({ fill: layer.fill, gradient: layer.gradient, stroke: layer.stroke, extrude: layer.extrude, shadow: layer.shadow }));
  return (
    <>
      <Section title="Words">
        <textarea className="input min-h-[68px] resize-y !font-sans !text-[14px]" rows={2} maxLength={600} placeholder="Enter your text" value={layer.text} onChange={(e) => up({ text: e.target.value }, "text")} data-thumb-text />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Check label="Uppercase" checked={layer.upper} onChange={(upper) => up({ upper })} />
          <label className="flex items-center gap-1.5 text-[12px] text-muted">
            Role
            <select className={cn(FIELD, "h-7 w-auto font-sans")} value={layer.role} onChange={(e) => up({ role: e.target.value as TextLayer["role"] })} title="Templates and headline ideas address the headline and the subtitle">
              <option value="headline">Headline</option>
              <option value="subtitle">Subtitle</option>
              <option value="">Free text</option>
            </select>
          </label>
        </div>
      </Section>
      <Section title="Type">
        <FontPicker value={layer.font} sample={layer.upper ? layer.text.toUpperCase() : layer.text} onChange={(font) => up({ font })} onUpload={onUploadFont} />
        <Two>
          <Range label="Size" value={layer.size} min={8} max={Math.round(Math.min(cover.w, cover.h) * 0.7)} onChange={(size) => up({ size }, "size")} />
          <Range label="Letter spacing" value={layer.tracking} min={-8} max={40} step={0.5} reset={0} onChange={(tracking) => up({ tracking }, "track")} />
          <Range label="Line height" value={layer.leading} min={60} max={200} suffix="%" reset={108} onChange={(leading) => up({ leading }, "lead")} />
          <Range label="Slant" value={layer.slant} min={-20} max={20} suffix="°" reset={0} onChange={(slant) => up({ slant }, "slant")} />
          <Seg<TextLayer["align"]>
            label="Align"
            value={layer.align}
            options={[
              ["left", <AlignLeft key="l" size={14} />, "Left"],
              ["center", <AlignCenter key="c" size={14} />, "Centre"],
              ["right", <AlignRight key="r" size={14} />, "Right"],
            ]}
            onChange={(align) => up({ align })}
          />
          <Range label={layer.maxWidth ? "Fit within" : "Fit within · off"} value={layer.maxWidth} min={0} max={cover.w} step={10} reset={0} onChange={(maxWidth) => up({ maxWidth }, "fit")} />
        </Two>
        <p className="text-[11.5px] leading-relaxed text-faint">Fit within shrinks long lines to that width instead of letting them run off the frame. Press Enter in the text for a new line.</p>
      </Section>
      <Section title="Colour & finish" hint={finish >= 0 ? FINISHES[finish].name : "Custom"}>
        <div role="group" aria-label="Lettering finishes" className="grid grid-cols-4 gap-1.5">
          {FINISHES.map((f, i) => (
            <button key={f.name} type="button" aria-pressed={i === finish} onClick={() => up({ ...f.set, shadow: { ...f.set.shadow, blur: Math.round(f.set.shadow.blur * unit), dy: Math.round(f.set.shadow.dy * unit) } })} title={f.name} className={cn("flex h-12 flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] border border-edge bg-[#1b2c3a] px-1 hover:border-edge-bright", i === finish && "outline outline-2 outline-offset-1 outline-[var(--accent)]")}>
              <span className="h-3 w-9 rounded-full" style={{ background: f.chip, boxShadow: f.set.stroke.width ? `0 0 0 1.5px ${f.set.stroke.color}` : undefined }} />
              <span className="w-full truncate text-center text-[10px] leading-none text-white/85">{f.name}</span>
            </button>
          ))}
        </div>
        <Two>
          <Color label="Fill" value={layer.fill} onChange={(fill) => up({ fill }, "fill")} />
          <Color label="Gradient end" value={layer.gradient.to} onChange={(to) => up({ gradient: { ...layer.gradient, to, on: true } }, "grad")} />
          <Check label="Gradient" checked={layer.gradient.on} onChange={(on) => up({ gradient: { ...layer.gradient, on } })} />
          <Seg<TextLayer["gradient"]["dir"]>
            value={layer.gradient.dir}
            options={[
              ["vertical", "↓", "Top to bottom"],
              ["horizontal", "→", "Left to right"],
              ["diagonal", "↘", "Corner to corner"],
            ]}
            onChange={(dir) => up({ gradient: { ...layer.gradient, dir, on: true } })}
          />
          <Color label="Outline" value={layer.stroke.color} onChange={(color) => up({ stroke: { ...layer.stroke, color } }, "stroke-c")} />
          <Range label="Outline width" value={layer.stroke.width} min={0} max={Math.round(24 * unit)} reset={0} onChange={(width) => up({ stroke: { ...layer.stroke, width } }, "stroke-w")} />
          <Color label="3D edge" value={layer.extrude.color} onChange={(color) => up({ extrude: { ...layer.extrude, color } }, "ex-c")} />
          <Range label="3D depth" value={layer.extrude.depth} min={0} max={Math.round(24 * unit)} reset={0} onChange={(depth) => up({ extrude: { ...layer.extrude, depth } }, "ex-d")} />
        </Two>
      </Section>
      <Section title="Backdrop" hint={layer.backdrop.opacity ? `${layer.backdrop.opacity}%` : "off"} open={false}>
        <Two>
          <Color label="Colour" value={layer.backdrop.color} onChange={(color) => up({ backdrop: { ...layer.backdrop, color, opacity: layer.backdrop.opacity || 80 } }, "bd-c")} />
          <Range label="Opacity" value={layer.backdrop.opacity} min={0} max={100} suffix="%" onChange={(opacity) => up({ backdrop: { ...layer.backdrop, opacity } }, "bd-o")} />
          <Range label="Padding" value={layer.backdrop.pad} min={0} max={Math.round(80 * unit)} onChange={(pad) => up({ backdrop: { ...layer.backdrop, pad } }, "bd-p")} />
          <Range label="Corners" value={layer.backdrop.radius} min={0} max={Math.round(80 * unit)} onChange={(radius) => up({ backdrop: { ...layer.backdrop, radius } }, "bd-r")} />
        </Two>
      </Section>
    </>
  );
}

function BadgeInspector({ layer, cover, edit, onUploadFont }: { layer: BadgeLayer; cover: Cover; edit: Edit<Layer>; onUploadFont: () => void }) {
  const up = (p: Partial<BadgeLayer>, token = "") => edit((l) => (l.kind === "badge" ? { ...l, ...p } : l), token);
  return (
    <>
      <Section title="Badge">
        <input type="text" className="input !font-sans !text-[14px]" maxLength={40} value={layer.text} onChange={(e) => up({ text: e.target.value }, "badge-text")} aria-label="Badge text" />
        <Chips label="Badge texts">
          {BADGE_TEXTS.map((t) => (
            <button key={t} type="button" className={cn(CHIP, t === layer.text && BTN_ON)} onClick={() => up({ text: t })}>
              {t}
            </button>
          ))}
        </Chips>
        <FontPicker value={layer.font} sample={layer.text} onChange={(font) => up({ font })} onUpload={onUploadFont} />
        <Range label="Size" value={layer.size} min={16} max={Math.round(Math.min(cover.w, cover.h) * 0.4)} onChange={(size) => up({ size }, "size")} />
      </Section>
      <Section title="Colours">
        <div role="group" aria-label="Badge colour combinations" className="grid grid-cols-8 gap-1.5">
          {BADGE_PALETTE.map(([name, ink, paper]) => (
            <button key={name} type="button" title={name} aria-label={`${name} badge`} aria-pressed={!layer.clear && layer.ink === ink && layer.paper === paper} onClick={() => up({ ink, paper, clear: false })} className="h-8 rounded-[var(--radius-sm)] border border-edge text-[11px] font-bold aria-pressed:outline aria-pressed:outline-2 aria-pressed:outline-offset-1 aria-pressed:outline-[var(--accent)]" style={{ color: ink, background: paper }}>
              Aa
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)] items-end gap-1.5">
          <Color label="Lettering" value={layer.ink} onChange={(ink) => up({ ink }, "b-ink")} />
          <button type="button" className={ICON_BTN} title="Swap colours" aria-label="Swap lettering and plate colours" onClick={() => up({ ink: layer.paper, paper: layer.ink })}>
            <ArrowLeftRight size={14} />
          </button>
          <Color label="Plate" value={layer.paper} disabled={layer.clear} onChange={(paper) => up({ paper }, "b-paper")} />
        </div>
        <Check label="No plate, letters only" checked={layer.clear} onChange={(clear) => up({ clear })} />
        <Two>
          <Range label="Corners" value={layer.radius} min={0} max={100} suffix="%" disabled={layer.clear} onChange={(radius) => up({ radius }, "b-r")} />
          <Range label="Outline" value={layer.outline.width} min={0} max={16} reset={0} onChange={(width) => up({ outline: { ...layer.outline, width } }, "b-ow")} />
          <Color label="Outline colour" value={layer.outline.color} onChange={(color) => up({ outline: { ...layer.outline, color } }, "b-oc")} />
        </Two>
      </Section>
    </>
  );
}

function ImageInspector({ layer, cover, edit, onReplace }: { layer: ImageLayer; cover: Cover; edit: Edit<Layer>; onReplace: () => void }) {
  const up = (p: Partial<ImageLayer>, token = "") => edit((l) => (l.kind === "image" ? { ...l, ...p } : l), token);
  return (
    <Section title="Image">
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={BTN} onClick={onReplace}>
          <Upload size={13} /> Replace image
        </button>
        <button type="button" className={cn(BTN, layer.flipH && BTN_ON)} aria-pressed={layer.flipH} onClick={() => up({ flipH: !layer.flipH })} title="Mirror left to right">
          <FlipHorizontal2 size={14} />
        </button>
        <button type="button" className={cn(BTN, layer.flipV && BTN_ON)} aria-pressed={layer.flipV} onClick={() => up({ flipV: !layer.flipV })} title="Flip top to bottom">
          <FlipVertical2 size={14} />
        </button>
      </div>
      <Two>
        <Range label="Width" value={layer.size} min={10} max={Math.round(cover.w * 1.5)} onChange={(size) => up({ size }, "size")} />
        <Range label="Corners" value={layer.radius} min={0} max={50} suffix="%" reset={0} onChange={(radius) => up({ radius }, "i-r")} />
        <Color label="Border" value={layer.border.color} onChange={(color) => up({ border: { ...layer.border, color } }, "i-bc")} />
        <Range label="Border width" value={layer.border.width} min={0} max={40} reset={0} onChange={(width) => up({ border: { ...layer.border, width } }, "i-bw")} />
      </Two>
      <p className="text-[11.5px] leading-relaxed text-faint">A cut-out with a transparent background (PNG or WebP) keeps its shape, and its shadow follows it. Corners at 50% make a square picture a circle.</p>
    </Section>
  );
}

function ShapeInspector({ layer, cover, edit }: { layer: ShapeLayer; cover: Cover; edit: Edit<Layer> }) {
  const up = (p: Partial<ShapeLayer>, token = "") => edit((l) => (l.kind === "shape" ? { ...l, ...p } : l), token);
  const line = layer.shape === "line" || layer.shape === "arrow";
  return (
    <Section title="Shape">
      <Chips label="Shape kind">
        {SHAPES.map(([kind, name]) => (
          <button key={kind} type="button" className={cn(CHIP, kind === layer.shape && BTN_ON)} onClick={() => up({ shape: kind, h: kind === "line" || kind === "arrow" ? 0 : layer.h || Math.round(layer.w * 0.6), stroke: { ...layer.stroke, width: kind === "line" || kind === "arrow" ? layer.stroke.width || 10 : layer.stroke.width } })}>
            {name}
          </button>
        ))}
      </Chips>
      <Two>
        <Range label={line ? "Length" : "Width"} value={layer.w} min={4} max={Math.round(cover.w * 1.5)} onChange={(w) => up({ w }, "s-w")} />
        {!line && <Range label="Height" value={layer.h} min={4} max={Math.round(cover.h * 1.5)} onChange={(h) => up({ h }, "s-h")} />}
        {!line && <Color label="Fill" value={layer.fill} onChange={(fill) => up({ fill }, "s-f")} />}
        {!line && <Range label="Fill opacity" value={layer.fillOpacity} min={0} max={100} suffix="%" onChange={(fillOpacity) => up({ fillOpacity }, "s-fo")} />}
        <Color label={line ? "Colour" : "Outline"} value={layer.stroke.color} onChange={(color) => up({ stroke: { ...layer.stroke, color } }, "s-sc")} />
        <Range label={line ? "Thickness" : "Outline width"} value={layer.stroke.width} min={line ? 1 : 0} max={80} onChange={(width) => up({ stroke: { ...layer.stroke, width } }, "s-sw")} />
        {layer.shape === "rect" && <Range label="Corners" value={layer.radius} min={0} max={50} suffix="%" reset={0} onChange={(radius) => up({ radius }, "s-r")} />}
      </Two>
    </Section>
  );
}

export function LayerInspector({ layer, box, cover, edit, onUploadFont, onReplaceImage }: { layer: Layer; box: Box | undefined; cover: Cover; edit: Edit<Layer>; onUploadFont: () => void; onReplaceImage: () => void }) {
  const unit = Math.min(cover.w, cover.h) / 720;
  return (
    <div className="flex flex-col" data-thumb-inspector={layer.kind}>
      {layer.kind === "text" && <TextInspector layer={layer} cover={cover} edit={edit} onUploadFont={onUploadFont} />}
      {layer.kind === "badge" && <BadgeInspector layer={layer} cover={cover} edit={edit} onUploadFont={onUploadFont} />}
      {layer.kind === "image" && <ImageInspector layer={layer} cover={cover} edit={edit} onReplace={onReplaceImage} />}
      {layer.kind === "shape" && <ShapeInspector layer={layer} cover={cover} edit={edit} />}
      <ShadowControls layer={layer} edit={edit} unit={unit} />
      <Placement layer={layer} box={box} cover={cover} edit={edit} />
    </div>
  );
}

// ── Photo ─────────────────────────────────────────────────────────────────────────────────────────────────────

export function PhotoPanel({ cover, edit, picture, onPick, onGrab, onRemove }: { cover: Cover; edit: Edit<Cover>; picture: { name: string; w: number; h: number } | null; onPick: () => void; onGrab: () => void; onRemove: () => void }) {
  const p = cover.photo;
  const up = (patch: Partial<Cover["photo"]>, token = "") => edit((c) => ({ ...c, photo: { ...c.photo, ...patch } }), token);
  const enlarged = picture ? (Math.max(cover.w / picture.w, cover.h / picture.h) * p.zoom) / 100 : 0;
  return (
    <div className="flex flex-col">
      <Section title="Picture" hint={picture ? `${picture.w} × ${picture.h}` : "gradient backdrop"}>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={cn(BTN, "bg-accent text-on-accent hover:bg-[var(--color-accent-hover)]")} onClick={onPick} data-thumb-pick>
            <Upload size={13} /> {picture ? "Replace photo" : "Choose a photo"}
          </button>
          <button type="button" className={BTN} onClick={onGrab}>
            Frame from a video
          </button>
          {picture && (
            <button type="button" className={BTN} onClick={onRemove}>
              Remove
            </button>
          )}
        </div>
        {picture ? (
          <>
            <p className="truncate text-[11.5px] text-faint" title={picture.name}>
              {picture.name}
              {enlarged > 1.02 && ` · enlarged ${enlarged.toFixed(1)}× at the design size`}
            </p>
            <Range label="Zoom" value={p.zoom} min={100} max={400} suffix="%" reset={100} onChange={(zoom) => up({ zoom }, "zoom")} />
            <Two>
              <Range label="Left or right" value={p.x} min={-100} max={100} reset={0} onChange={(x) => up({ x }, "px")} />
              <Range label="Up or down" value={p.y} min={-100} max={100} reset={0} onChange={(y) => up({ y }, "py")} />
            </Two>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Check label="Mirror" checked={p.flip} onChange={(flip) => up({ flip })} />
              <button type="button" className={LINK} onClick={() => up({ zoom: 100, x: 0, y: 0, flip: false })}>
                Reset crop
              </button>
            </div>
            <p className="text-[11.5px] leading-relaxed text-faint">With this tab open, drag the picture on the preview to reframe it. Drop a file on the preview or paste a copied image at any time.</p>
          </>
        ) : (
          <p className="text-[11.5px] leading-relaxed text-faint">Drop a JPG, PNG, WebP or AVIF on the preview, paste a copied image, or pull a frame out of a video file. Until then the cover uses the gradient below, and every look and depth control already works on it.</p>
        )}
      </Section>
      <Section title="Backdrop gradient" hint={picture ? "hidden behind the photo" : undefined} open={!picture}>
        <div role="group" aria-label="Backdrop gradients" className="grid grid-cols-6 gap-1.5">
          {BACKDROPS.map(([name, b]) => (
            <button key={name} type="button" title={name} aria-label={name} aria-pressed={b.top === p.backdrop.top && b.mid === p.backdrop.mid && b.bottom === p.backdrop.bottom} onClick={() => up({ backdrop: { ...b } })} className="h-9 rounded-[var(--radius-sm)] border border-edge aria-pressed:outline aria-pressed:outline-2 aria-pressed:outline-offset-1 aria-pressed:outline-[var(--accent)]" style={{ background: `linear-gradient(180deg,${b.top},${b.mid} ${b.horizon}%,${b.bottom})` }} />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Color label="Top" value={p.backdrop.top} onChange={(top) => up({ backdrop: { ...p.backdrop, top } }, "bk-t")} />
          <Color label="Middle" value={p.backdrop.mid} onChange={(mid) => up({ backdrop: { ...p.backdrop, mid } }, "bk-m")} />
          <Color label="Bottom" value={p.backdrop.bottom} onChange={(bottom) => up({ backdrop: { ...p.backdrop, bottom } }, "bk-b")} />
        </div>
        <Range label="Horizon" value={p.backdrop.horizon} min={5} max={95} suffix="%" reset={50} onChange={(horizon) => up({ backdrop: { ...p.backdrop, horizon } }, "bk-h")} />
      </Section>
    </div>
  );
}

// ── Colour ────────────────────────────────────────────────────────────────────────────────────────────────────

function LookTile({ cover, env, look, tick, active, onPick }: { cover: Cover; env: Env; look: string; tick: number; active: boolean; onPick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { photo, w, h } = cover;
  useEffect(() => {
    const id = requestAnimationFrame(() => ref.current && lookTile(ref.current, cover, env, look));
    return () => cancelAnimationFrame(id);
    // The tile depends on the crop alone, not on the layers or the grade.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo, w, h, look, tick, env]);
  return (
    <button type="button" aria-pressed={active} onClick={onPick} data-look={look} className="group flex min-w-0 flex-col gap-1 text-left">
      <canvas ref={ref} className={cn("block w-full rounded-[var(--radius-sm)] border border-edge group-hover:border-edge-bright", active && "outline outline-2 outline-offset-1 outline-[var(--accent)]")} style={{ aspectRatio: `${w} / ${h}` }} />
      <span className={cn("w-full truncate text-[11px] text-muted", active && "font-medium text-accent")}>{lookById(look).name}</span>
    </button>
  );
}

export function ColorPanel({ cover, env, tick, edit, onApplyAll, covers }: { cover: Cover; env: Env; tick: number; edit: Edit<Cover>; onApplyAll: () => void; covers: number }) {
  const g = cover.grade;
  const up = (patch: Partial<Grade>, token = "") => edit((c) => ({ ...c, grade: { ...c.grade, ...patch } }), token);
  const current = lookById(g.look);
  const [group, setGroup] = useState<string | null>(null);
  const [band, setBand] = useState(5);
  const shown = group ?? current.group;
  const adjusted = HUE_BANDS.filter((_, i) => g.bands.slice(i * 3, i * 3 + 3).some(Boolean)).length;
  const setBandValue = (k: number, v: number) => up({ bands: g.bands.map((x, i) => (i === band * 3 + k ? v : x)) }, `band${band}${k}`);
  return (
    <div className="flex flex-col">
      <Section
        title="Looks"
        hint={`${current.group} / ${current.name}`}
        action={
          <button type="button" className={LINK} onClick={() => edit((c) => ({ ...c, grade: defaultGrade() }))}>
            Reset colour
          </button>
        }
      >
        <Chips label="Look collections">
          {LOOK_GROUPS.map((name) => (
            <button key={name} type="button" aria-pressed={name === shown} onClick={() => setGroup(name)} data-look-group={name} className={cn(CHIP, "h-6 px-2 text-[11.5px]", name === shown && BTN_ON)}>
              {name}
            </button>
          ))}
        </Chips>
        <div className={cn("grid gap-x-2 gap-y-2.5", cover.h > cover.w ? "grid-cols-5" : "grid-cols-3")}>
          {LOOKS.filter((l) => l.group === shown).map((l) => (
            <LookTile key={l.id} cover={cover} env={env} look={l.id} tick={tick} active={l.id === g.look} onPick={() => up({ look: l.id, mix: 100 })} />
          ))}
        </div>
        <Range label="Look strength" value={g.mix} min={0} max={100} suffix="%" reset={100} disabled={g.look === "natural"} onChange={(mix) => up({ mix }, "mix")} />
      </Section>
      <Section title="Tone & colour">
        <Two>
          {TONE_CONTROLS.map((t) => (
            <Range key={t.key} label={t.label} value={g[t.key]} min={t.min} max={t.max} reset={0} onChange={(v) => up({ [t.key]: v }, t.key)} />
          ))}
        </Two>
      </Section>
      <Section title="Colour mixer" hint={adjusted ? `${adjusted} adjusted` : "8 colours"} open={false}>
        <p className="text-[11.5px] leading-relaxed text-faint">Choose a colour in the frame, then shift only that range. Neighbouring colours blend gradually.</p>
        <div role="group" aria-label="Colour to adjust" className="flex gap-1.5">
          {HUE_BANDS.map(([name, , paint], i) => (
            <button key={name} type="button" title={name} aria-label={name} aria-pressed={i === band} onClick={() => setBand(i)} className={cn("relative h-7 flex-1 rounded-[var(--radius-sm)] border border-edge", i === band && "outline outline-2 outline-offset-1 outline-[var(--accent)]")} style={{ background: paint }}>
              {g.bands.slice(i * 3, i * 3 + 3).some(Boolean) && <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full border border-surface bg-ink" />}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[12.5px] font-medium text-ink">{HUE_BANDS[band][0]}</span>
          <button type="button" className={LINK} disabled={!adjusted} onClick={() => up({ bands: new Array(24).fill(0) })}>
            Reset all eight
          </button>
        </div>
        <Range label="Hue" value={g.bands[band * 3]} min={-60} max={60} suffix="°" reset={0} onChange={(v) => setBandValue(0, v)} />
        <Range label="Saturation" value={g.bands[band * 3 + 1]} min={-100} max={100} reset={0} onChange={(v) => setBandValue(1, v)} />
        <Range label="Brightness" value={g.bands[band * 3 + 2]} min={-100} max={100} reset={0} onChange={(v) => setBandValue(2, v)} />
      </Section>
      <Section title="Shadow & highlight tints" hint={g.darkAmount || g.brightAmount ? "on" : "off"} open={false}>
        <Chips label="Tint pairs">
          {SPLIT_PAIRS.map(([name, lo, hi]) => (
            <button key={name} type="button" className={cn(CHIP, (g.darkAmount > 0 || g.brightAmount > 0) && g.darkTone === lo && g.brightTone === hi && BTN_ON)} onClick={() => up({ darkTone: lo, brightTone: hi, darkAmount: 43, brightAmount: 38 })}>
              <i className="h-3 w-3 rounded-full" style={{ background: `linear-gradient(135deg,${lo} 50%,${hi} 50%)` }} />
              {name}
            </button>
          ))}
        </Chips>
        <Two>
          <Color label="Shadows" value={g.darkTone} onChange={(darkTone) => up({ darkTone, darkAmount: g.darkAmount || 40 }, "dt")} />
          <Color label="Highlights" value={g.brightTone} onChange={(brightTone) => up({ brightTone, brightAmount: g.brightAmount || 40 }, "bt")} />
          <Range label="Shadow tint" value={g.darkAmount} min={0} max={100} reset={0} onChange={(darkAmount) => up({ darkAmount }, "da")} />
          <Range label="Light tint" value={g.brightAmount} min={0} max={100} reset={0} onChange={(brightAmount) => up({ brightAmount }, "ba")} />
        </Two>
      </Section>
      {covers > 1 && (
        <button type="button" className={cn(BTN, "mt-1")} onClick={onApplyAll}>
          Use this colour on all {covers} covers
        </button>
      )}
      <p className="mt-2 text-[11.5px] leading-relaxed text-faint">Colour changes the photo only. Text, images and badges keep their own colours.</p>
    </div>
  );
}

// ── Depth & light ─────────────────────────────────────────────────────────────────────────────────────────────

export function DepthPanel({ cover, edit, picking, onPick, onApplyAll, covers }: { cover: Cover; edit: Edit<Cover>; picking: boolean; onPick: () => void; onApplyAll: () => void; covers: number }) {
  const d = cover.depth;
  const up = (patch: Partial<Cover["depth"]>, token = "") => edit((c) => ({ ...c, depth: { ...c.depth, ...patch } }), token);
  const preset = depthPresetIndex(d);
  return (
    <div className="flex flex-col">
      <Section
        title="Depth presets"
        hint={preset >= 0 ? DEPTH_SETS[preset][0] : "Custom"}
        action={
          <button type="button" className={LINK} onClick={() => edit((c) => ({ ...c, depth: defaultDepth() }))}>
            Reset depth
          </button>
        }
      >
        <div role="group" aria-label="Depth presets" className="grid grid-cols-3 gap-1.5">
          {DEPTH_SETS.map(([name, hint], i) => (
            <button key={name} type="button" title={hint} aria-pressed={i === preset} onClick={() => edit((c) => ({ ...c, depth: depthPreset(i, c.depth) }))} className={cn(BTN, "px-1.5 text-[12px]", i === preset && BTN_ON)}>
              {name}
            </button>
          ))}
        </div>
        <p className="text-[11.5px] leading-relaxed text-faint">{preset >= 0 ? DEPTH_SETS[preset][1] : "Adjust the sliders below or choose a preset. The colour look stays in place."}</p>
      </Section>
      <Section title="Light & lens">
        <Two>
          {DEPTH_CONTROLS.map((c) => (
            <Range key={c.key} label={c.label} value={d[c.key]} min={c.min} max={c.max} reset={defaultDepth()[c.key]} onChange={(v) => up({ [c.key]: v }, c.key)} />
          ))}
        </Two>
      </Section>
      <Section title="Focus point" hint={`${Math.round(d.focusX)}%, ${Math.round(d.focusY)}%`}>
        <button type="button" className={cn(BTN, picking && BTN_ON)} aria-pressed={picking} onClick={onPick} data-thumb-focus>
          <Crosshair size={14} /> {picking ? "Click the preview… (Esc cancels)" : "Set on the preview"}
        </button>
        <Two>
          <Range label="Horizontal" value={d.focusX} min={0} max={100} suffix="%" reset={50} onChange={(focusX) => up({ focusX }, "fx")} />
          <Range label="Vertical" value={d.focusY} min={0} max={100} suffix="%" reset={53} onChange={(focusY) => up({ focusY }, "fy")} />
        </Two>
        <p className="text-[11.5px] leading-relaxed text-faint">The light, the mist, the vignette and the edge blur are centred here. Aim at the subject.</p>
      </Section>
      {covers > 1 && (
        <button type="button" className={cn(BTN, "mt-1")} onClick={onApplyAll}>
          Use this depth on all {covers} covers
        </button>
      )}
    </div>
  );
}
