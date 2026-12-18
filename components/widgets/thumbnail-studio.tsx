"use client";
/**
 * Thumbnail Studio: covers for videos, shorts and posts, designed in the browser. A cover is a photo (or a
 * gradient) with a colour look, depth and light, under a stack of text, badge, image and shape layers that are
 * dragged, resized and rotated on the preview. The work autosaves in this browser, saves to one project file and
 * exports as JPG, PNG or WebP. Nothing is uploaded.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { parseAsString, useQueryStates } from "nuqs";
import { ArrowDown, ArrowUp, BadgeCheck, CircleAlert, Columns2, Copy, Download, Eye, EyeOff, FilePlus2, Film, FolderOpen, Grid3x3, Image as ImageIcon, ImagePlus, Info, Layers, Link2, Lock, LockOpen, Palette, Plus, Redo2, RotateCw, Save, Shapes, SlidersHorizontal, Smartphone, Sparkles, Trash2, Type, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useUnsavedWork } from "@/lib/unsaved-work";
import { coverChecks, palette as photoPalette, safeZones, type Check as CoverCheck } from "@/lib/tools/media/thumbnail/analysis";
import { FONTS, JP_FONT, loadCustomFont, loadFont, needsJapanese } from "@/lib/tools/media/thumbnail/fonts";
import { FONT_TYPES, IMAGE_TYPES, autosave, clearAutosave, download, fileSlug, grabVideoFrame, importImage, loadAutosave, openProjectFile, projectFile, type Asset, type Opened } from "@/lib/tools/media/thumbnail/io";
import { LOOKS } from "@/lib/tools/media/thumbnail/looks";
import { FORMATS, MAX_COVERS, MAX_LAYERS, MAX_SIDE, MIN_SIDE, PHRASES, PREFECTURES, SHAPES, TEMPLATES, applyTemplate, badgeLayer, currentCover, formatOf, ideasFor, imageLayer, layerTitle, resizeCover, shapeLayer, starterCover, starterProject, textLayer, updateCover, updateLayer, usedFonts, type Cover, type Layer, type Project, type ShapeKind } from "@/lib/tools/media/thumbnail/model";
import { createEnv, photoOverflow, renderCover, type Box } from "@/lib/tools/media/thumbnail/render";
import { ExportDialog, FeedPreview, FrameGrabDialog } from "./thumbnail-dialogs";
import { BTN, BTN_ON, ColorPanel, DepthPanel, ICON_BTN, LINK, LayerInspector, PhotoPanel, Section, StudioContext, type Edit } from "./thumbnail-parts";

/** Decoded pictures and the graded-photo cache live outside React: they are large, and only the canvas reads them. */
const ENV = createEnv();
const ASSETS = new Map<string, Asset>();

interface History {
  project: Project;
  past: Project[];
  future: Project[];
}
interface Meta {
  kind: Asset["kind"];
  name: string;
  w: number;
  h: number;
}
type Tab = "design" | "layers" | "photo" | "color" | "depth";
type Compare = "off" | "split" | "original";
interface Drag {
  kind: "move" | "resize" | "rotate" | "pan";
  id: string;
  px: number;
  py: number;
  rect: DOMRect;
  layer: Layer | null;
  box: Box | null;
  photo: Cover["photo"];
  token: string;
}

const uid = (prefix: string) => `${prefix}${Math.random().toString(36).slice(2, 9)}`;
/** The time of an edit, for folding a slider drag into one undo step. Only ever called from event handlers. */
const stamp = () => Date.now();
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const TABS: readonly (readonly [Tab, string, typeof Layers])[] = [
  ["design", "Design", Sparkles],
  ["layers", "Layers", Layers],
  ["photo", "Photo", ImageIcon],
  ["color", "Colour", Palette],
  ["depth", "Depth", SlidersHorizontal],
];

function CoverThumb({ cover, tick }: { cover: Cover; tick: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => ref.current && renderCover(ref.current, cover, ENV, { scale: 240 / Math.max(cover.w, cover.h) }));
    return () => cancelAnimationFrame(id);
  }, [cover, tick]);
  return <canvas ref={ref} className="block h-full w-full object-contain" />;
}

export function ThumbnailStudioWidget() {
  const [hist, setHist] = useState<History>(() => ({ project: starterProject(), past: [], future: [] }));
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("design");
  const [compare, setCompare] = useState<Compare>("off");
  const [split, setSplit] = useState(50);
  const [guides, setGuides] = useState(false);
  const [feed, setFeed] = useState(false);
  const [picking, setPicking] = useState(false);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [painted, setPainted] = useState(0);
  const [tick, setTick] = useState(0);
  const [meta, setMeta] = useState<Record<string, Meta>>({});
  const [colors, setColors] = useState<string[]>([]);
  const [checks, setChecks] = useState<CoverCheck[]>([]);
  const [toast, setToast] = useState("");
  const [exporting, setExporting] = useState(false);
  const [grabbing, setGrabbing] = useState(false);
  const [ready, setReady] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [snap, setSnap] = useState<{ x?: number; y?: number } | null>(null);
  const [place, setPlace] = useState("");
  const [scene, setScene] = useState("Journey");
  const [custom, setCustom] = useState<{ w: string; h: string } | null>(null);
  const [seed] = useQueryStates({ i: parseAsString, sub: parseAsString, look: parseAsString, f: parseAsString });

  const root = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLCanvasElement>(null);
  const original = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const lastEdit = useRef({ token: "", time: 0 });
  const toastTimer = useRef(0);
  const photoInput = useRef<HTMLInputElement>(null);
  const layerInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const fontInput = useRef<HTMLInputElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);

  const project = hist.project;
  const cover = currentCover(project);
  const coverIndex = project.covers.indexOf(cover);
  const layer = cover.layers.find((l) => l.id === selected) ?? null;
  const unit = Math.min(cover.w, cover.h) / 720;
  const picture = cover.photo.asset ? (meta[cover.photo.asset] ?? null) : null;
  const customFonts = Object.fromEntries(Object.entries(meta).filter(([, m]) => m.kind === "font").map(([id, m]) => [id, m.name]));
  const dirty = hist.past.length > 0;

  useUnsavedWork(saveFailed && dirty ? "This browser could not autosave the covers. Save the project file first." : null);

  const say = (message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 4200);
  };

  // ── History ────────────────────────────────────────────────────────────────────────────────────────────────

  /** Apply a change. Calls that share a token within a moment (a slider drag, typing) are one undo step. */
  const commit = (fn: (p: Project) => Project, token = "") => {
    const now = stamp();
    const merge = token !== "" && lastEdit.current.token === token && (token.startsWith("!") || now - lastEdit.current.time < 700);
    lastEdit.current = { token, time: now };
    setHist((h) => {
      const next = fn(h.project);
      if (next === h.project) return h;
      return { project: next, past: merge ? h.past : [...h.past, h.project].slice(-80), future: [] };
    });
  };
  const editCover: Edit<Cover> = (fn, token) => commit((p) => updateCover(p, p.current, fn), token);
  const editLayer = (id: string, fn: (l: Layer) => Layer, token?: string) => editCover((c) => updateLayer(c, id, fn), token);
  const undo = () => {
    lastEdit.current = { token: "", time: 0 };
    setHist((h) => (h.past.length ? { project: h.past[h.past.length - 1], past: h.past.slice(0, -1), future: [h.project, ...h.future] } : h));
  };
  const redo = () => {
    lastEdit.current = { token: "", time: 0 };
    setHist((h) => (h.future.length ? { project: h.future[0], past: [...h.past, h.project], future: h.future.slice(1) } : h));
  };

  // ── Assets ─────────────────────────────────────────────────────────────────────────────────────────────────

  const register = (assets: Asset[]) => setMeta((m) => ({ ...m, ...Object.fromEntries(assets.map((a) => [a.id, { kind: a.kind, name: a.name, w: a.w, h: a.h }])) }));
  const adopt = async (opened: Opened) => {
    ASSETS.clear();
    ENV.images.clear();
    ENV.stages.clear();
    for (const a of opened.assets) ASSETS.set(a.id, a);
    for (const [id, pic] of opened.pics) ENV.images.set(id, pic);
    for (const a of opened.assets)
      if (a.kind === "font") {
        try {
          await loadCustomFont(a.id, await a.blob.arrayBuffer());
        } catch {
          /* The layer falls back to a bundled face. */
        }
      }
    setMeta(Object.fromEntries(opened.assets.map((a) => [a.id, { kind: a.kind, name: a.name, w: a.w, h: a.h }])));
    setTick((t) => t + 1);
  };
  const readImages = async (files: File[]): Promise<string[]> => {
    const ids: string[] = [];
    for (const file of files) {
      try {
        const id = uid("a");
        const got = await importImage(id, file, file.name || "Pasted image");
        ASSETS.set(id, got.asset);
        ENV.images.set(id, got.pic);
        register([got.asset]);
        ids.push(id);
      } catch {
        say("That image could not be opened. Use a JPG, PNG, WebP or AVIF file.");
      }
    }
    return ids;
  };
  const setPhoto = (id: string) => {
    editCover((c) => ({ ...c, photo: { ...c.photo, asset: id, zoom: 100, x: 0, y: 0 } }));
    setTab("photo");
  };
  const addImageLayers = (ids: string[]) => {
    if (!ids.length) return;
    if (cover.layers.length + ids.length > MAX_LAYERS) return say(`A cover holds up to ${MAX_LAYERS} layers.`);
    const made = ids.map((asset, i) => {
      const a = ASSETS.get(asset);
      const size = Math.round(Math.min(cover.w * 0.42, a ? (cover.h * 0.6 * a.w) / a.h : cover.w * 0.42));
      return imageLayer(uid("l"), Math.round(cover.w / 2 + i * 30 * unit), Math.round(cover.h / 2 + i * 24 * unit), asset, size);
    });
    editCover((c) => ({ ...c, layers: [...c.layers, ...made] }));
    setSelected(made[made.length - 1].id);
    setTab("layers");
  };
  /** A dropped or pasted picture becomes the photo of a cover that has none, and a layer otherwise. */
  const takeImages = async (files: File[], as: "auto" | "photo" | "layer") => {
    const ids = await readImages(files.filter((f) => f.type.startsWith("image/")));
    if (!ids.length) return;
    if (as === "photo" || (as === "auto" && !cover.photo.asset)) {
      setPhoto(ids[0]);
      addImageLayers(ids.slice(1));
    } else addImageLayers(ids);
  };
  const takeFont = async (file: File) => {
    try {
      const id = uid("f");
      await loadCustomFont(id, await file.arrayBuffer());
      const asset: Asset = { id, kind: "font", name: file.name.replace(/\.[^.]+$/, ""), blob: file, w: 0, h: 0 };
      ASSETS.set(id, asset);
      register([asset]);
      if (layer && (layer.kind === "text" || layer.kind === "badge")) editLayer(layer.id, (l) => (l.kind === "text" || l.kind === "badge" ? { ...l, font: `custom:${id}` } : l));
      setTick((t) => t + 1);
      say(`${asset.name} added. It is saved inside the project file.`);
    } catch {
      say("That file is not a font this browser can use. Try a TTF, OTF, WOFF or WOFF2.");
    }
  };

  // ── Start-up: the autosave, then anything the link asks for ───────────────────────────────────────────────

  useEffect(() => {
    let active = true;
    (async () => {
      let opened: Opened | null = null;
      try {
        opened = await loadAutosave();
      } catch {
        /* No storage here (private window): start fresh. */
      }
      if (!active) return;
      if (opened) {
        await adopt(opened);
        if (!active) return;
        setHist({ project: opened.project, past: [], future: [] });
      }
      const format = FORMATS.find((f) => f.id === seed.f);
      const look = LOOKS.find((l) => l.id === seed.look);
      if (seed.i !== null || seed.sub !== null || format || look)
        commit((p) =>
          updateCover(p, p.current, (c0) => {
            let c = format ? resizeCover(c0, format.w, format.h) : c0;
            if (look) c = { ...c, grade: { ...c.grade, look: look.id, mix: 100 } };
            return {
              ...c,
              layers: c.layers.map((l) => (l.kind !== "text" ? l : l.role === "headline" && seed.i !== null ? { ...l, text: seed.i.slice(0, 200) } : l.role === "subtitle" && seed.sub !== null ? { ...l, text: seed.sub.slice(0, 200) } : l)),
            };
          }),
        );
      setReady(true);
    })();
    return () => {
      active = false;
    };
    // Runs once: the link's parameters seed the first cover and are not followed afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready) return;
    const id = window.setTimeout(() => {
      autosave(project, ASSETS).then(
        () => setSaveFailed(false),
        () => setSaveFailed(true),
      );
    }, 900);
    return () => window.clearTimeout(id);
  }, [project, ready]);

  // Fonts: every bundled Latin face once (the picker shows them all), Japanese when a text needs it.
  useEffect(() => {
    let active = true;
    Promise.all(FONTS.filter((f) => f.id !== JP_FONT).map((f) => loadFont(f.id))).then(() => active && setTick((t) => t + 1));
    return () => {
      active = false;
    };
  }, []);
  const wantsJapanese = usedFonts(project).has(JP_FONT) || project.covers.some((c) => c.layers.some((l) => (l.kind === "text" || l.kind === "badge") && needsJapanese(l.text)));
  useEffect(() => {
    if (!wantsJapanese) return;
    let active = true;
    loadFont(JP_FONT).then((ok) => ok && active && setTick((t) => t + 1));
    return () => {
      active = false;
    };
  }, [wantsJapanese]);

  // ── Painting ──────────────────────────────────────────────────────────────────────────────────────────────

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (!board.current) return;
      const drawn = renderCover(board.current, cover, ENV, { mode: compare === "original" ? "original" : "full" });
      if (compare === "split" && original.current) renderCover(original.current, cover, ENV, { mode: "original" });
      if (compare !== "original") setBoxes(drawn);
      setPainted((n) => n + 1);
    });
    return () => cancelAnimationFrame(id);
  }, [cover, tick, compare]);

  // The colours in the photo and the pre-export checks, a moment after the last change.
  useEffect(() => {
    const id = window.setTimeout(() => {
      const scale = 200 / Math.max(cover.w, cover.h);
      const cv = document.createElement("canvas");
      renderCover(cv, cover, ENV, { scale, mode: "photo" });
      const c = cv.getContext("2d", { willReadFrequently: true });
      if (!c) return;
      const px = c.getImageData(0, 0, cv.width, cv.height);
      setColors(photoPalette(px));
      setChecks(coverChecks(cover, renderCover(cv, cover, ENV, { scale }), px));
    }, 350);
    return () => window.clearTimeout(id);
  }, [cover, tick]);

  // ── Covers ────────────────────────────────────────────────────────────────────────────────────────────────

  const showCover = (id: string) => {
    lastEdit.current = { token: "", time: 0 };
    setHist((h) => ({ ...h, project: { ...h.project, current: id } }));
    setSelected(null);
    setPicking(false);
  };
  const addCover = () => {
    if (project.covers.length >= MAX_COVERS) return say(`A project holds up to ${MAX_COVERS} covers.`);
    const made = starterCover(uid("c"), project.covers.length, cover.w, cover.h);
    commit((p) => ({ covers: [...p.covers, { ...made, name: `Cover ${p.covers.length + 1}` }], current: made.id }));
    setSelected(null);
  };
  const duplicateCover = () => {
    if (project.covers.length >= MAX_COVERS) return say(`A project holds up to ${MAX_COVERS} covers.`);
    const id = uid("c");
    const copy: Cover = { ...cover, id, name: `${cover.name} copy`, layers: cover.layers.map((l) => ({ ...l, id: uid("l") })) };
    commit((p) => ({ covers: [...p.covers.slice(0, coverIndex + 1), copy, ...p.covers.slice(coverIndex + 1)], current: id }));
    setSelected(null);
  };
  const deleteCover = () => {
    if (project.covers.length < 2) return;
    commit((p) => {
      const covers = p.covers.filter((c) => c.id !== p.current);
      return { covers, current: covers[Math.max(0, coverIndex - 1)].id };
    });
    setSelected(null);
    say("Cover removed. Undo brings it back.");
  };
  const moveCover = (by: number) =>
    commit((p) => {
      const to = coverIndex + by;
      if (to < 0 || to >= p.covers.length) return p;
      const covers = [...p.covers];
      [covers[coverIndex], covers[to]] = [covers[to], covers[coverIndex]];
      return { ...p, covers };
    });
  const setFrame = (w: number, h: number, all: boolean) => {
    commit((p) => ({ ...p, covers: p.covers.map((c) => (all || c.id === p.current ? resizeCover(c, w, h) : c)) }));
    setCustom(null);
  };
  const toAll = (what: "grade" | "depth") => {
    commit((p) => ({ ...p, covers: p.covers.map((c) => (what === "grade" ? { ...c, grade: cover.grade } : { ...c, depth: { ...cover.depth } })) }));
    say(what === "grade" ? "Colour applied to every cover." : "Depth applied to every cover.");
  };
  /** Carry the selected text's look (not its words or place) to the texts with the same role on every cover. */
  const styleToAll = () => {
    if (!layer || layer.kind !== "text" || !layer.role) return;
    const ratio = layer.size / Math.min(cover.w, cover.h);
    commit((p) => ({
      ...p,
      covers: p.covers.map((c) => ({
        ...c,
        layers: c.layers.map((l) => (l.kind === "text" && l.role === layer.role && l.id !== layer.id ? { ...l, font: layer.font, size: Math.round(ratio * Math.min(c.w, c.h)), tracking: layer.tracking, leading: layer.leading, upper: layer.upper, slant: layer.slant, fill: layer.fill, gradient: layer.gradient, stroke: layer.stroke, extrude: layer.extrude, backdrop: layer.backdrop, shadow: layer.shadow } : l)),
      })),
    }));
    say(`Every ${layer.role} now uses this style. Each cover kept its words.`);
  };

  // ── Layers ────────────────────────────────────────────────────────────────────────────────────────────────

  const addLayer = (made: Layer) => {
    if (cover.layers.length >= MAX_LAYERS) return say(`A cover holds up to ${MAX_LAYERS} layers. Remove one to add another.`);
    editCover((c) => ({ ...c, layers: [...c.layers, made] }));
    setSelected(made.id);
    setTab("layers");
    setCompare("off");
  };
  const addText = () => {
    const n = cover.layers.filter((l) => l.kind === "text").length;
    addLayer(textLayer(uid("l"), Math.round(cover.w / 2), Math.round(Math.min(cover.h * 0.9, cover.h * 0.5 + n * 40 * unit)), { size: Math.round(64 * unit), shadow: { color: "#000c1a", opacity: 57, blur: Math.round(14 * unit), dx: 0, dy: Math.round(5 * unit) } }));
  };
  const addBadge = () => addLayer(badgeLayer(uid("l"), Math.round(cover.w * 0.5), Math.round(cover.h * 0.5), { size: Math.round(82 * unit), text: cover.layers.some((l) => l.kind === "badge") ? "NEW" : "8K" }));
  const addShape = (kind: ShapeKind) => addLayer(shapeLayer(uid("l"), Math.round(cover.w / 2), Math.round(cover.h / 2), kind, Math.round(260 * unit), Math.round((kind === "rect" ? 120 : 200) * unit)));
  const removeLayer = (id: string) => {
    editCover((c) => ({ ...c, layers: c.layers.filter((l) => l.id !== id) }));
    setSelected(null);
  };
  const duplicateLayer = (id: string) => {
    const src = cover.layers.find((l) => l.id === id);
    if (!src) return;
    addLayer({ ...src, id: uid("l"), x: Math.round(src.x + 24 * unit), y: Math.round(src.y + 24 * unit), locked: false });
  };
  const reorder = (id: string, by: number) =>
    editCover((c) => {
      const from = c.layers.findIndex((l) => l.id === id);
      const to = clamp(from + by, 0, c.layers.length - 1);
      if (from < 0 || from === to) return c;
      const layers = [...c.layers];
      layers.splice(to, 0, layers.splice(from, 1)[0]);
      return { ...c, layers };
    });
  const select = (id: string | null) => {
    setSelected(id);
    if (id) {
      setTab("layers");
      setCompare("off");
    }
  };
  const setRoleText = (role: "headline" | "subtitle", text: string) => {
    const has = cover.layers.some((l) => l.kind === "text" && l.role === role);
    if (has) return editCover((c) => ({ ...c, layers: c.layers.map((l) => (l.kind === "text" && l.role === role ? { ...l, text, visible: true } : l)) }));
    const head = cover.layers.find((l) => l.kind === "text" && l.role === "headline");
    const made = textLayer(uid("l"), head?.x ?? Math.round(cover.w / 2), Math.round(head ? head.y + (head.kind === "text" ? head.size * 0.72 : 60) : cover.h * 0.2), { role, text, upper: true, size: Math.round((role === "headline" ? 130 : 36) * unit), align: head?.kind === "text" ? head.align : "center", tracking: role === "subtitle" ? 5 : 3, font: role === "headline" ? "saira" : "dm-sans" });
    editCover((c) => ({ ...c, layers: [...c.layers, made] }));
  };

  // ── Project file ──────────────────────────────────────────────────────────────────────────────────────────

  const saveProject = async () => {
    try {
      download(await projectFile(project, ASSETS), `${fileSlug(project.covers[0].name)}.thumbnail.json`);
      say(`${project.covers.length} cover${project.covers.length === 1 ? "" : "s"} saved with their pictures and fonts. Open the file here to keep editing.`);
    } catch {
      say("The project is too large to save in one file. Try smaller pictures.");
    }
  };
  const openProject = async (file: File) => {
    if (dirty && !window.confirm("Opening a project replaces the covers on screen. Continue?")) return;
    try {
      const opened = await openProjectFile(await file.text());
      await adopt(opened);
      lastEdit.current = { token: "", time: 0 };
      setHist({ project: opened.project, past: [], future: [] });
      setSelected(null);
      say(opened.converted ? "Converted from a SUIRARI project. Positions are matched as closely as the layouts allow; photos that were built into the old page are replaced by gradients." : "Project opened.");
    } catch {
      say("This file is not a thumbnail project. Choose a .thumbnail.json or a .suirari.json file.");
    }
  };
  const newProject = () => {
    if (dirty && !window.confirm("Start over with six fresh covers? The covers on screen are removed from this browser.")) return;
    ENV.stages.clear();
    lastEdit.current = { token: "", time: 0 };
    setHist({ project: starterProject(formatOf(cover) ?? FORMATS[0]), past: [], future: [] });
    setSelected(null);
    clearAutosave().catch(() => {});
  };
  const copyLink = async () => {
    const q = new URLSearchParams();
    const head = cover.layers.find((l) => l.kind === "text" && l.role === "headline");
    const sub = cover.layers.find((l) => l.kind === "text" && l.role === "subtitle");
    if (head?.kind === "text") q.set("i", head.text);
    if (sub?.kind === "text") q.set("sub", sub.text);
    if (cover.grade.look !== "natural") q.set("look", cover.grade.look);
    const format = formatOf(cover);
    if (format && format.id !== "youtube") q.set("f", format.id);
    try {
      await navigator.clipboard.writeText(`${location.origin}${location.pathname}?${q}`);
      say("Link copied. It carries this cover's words, look and format; photos stay on your device.");
    } catch {
      say("The browser would not copy the link.");
    }
  };

  // ── The preview: drag, resize, rotate, pan, pick ──────────────────────────────────────────────────────────

  const startDrag = (e: ReactPointerEvent<HTMLElement>, kind: Drag["kind"], id: string) => {
    if (!e.isPrimary || e.button !== 0 || !stage.current) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { kind, id, px: e.clientX, py: e.clientY, rect: stage.current.getBoundingClientRect(), layer: cover.layers.find((l) => l.id === id) ?? null, box: boxes.find((b) => b.id === id) ?? null, photo: cover.photo, token: `!${kind}${e.timeStamp}` };
    if (kind !== "pan") select(id);
  };
  const moveDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const k = cover.w / d.rect.width;
    const dx = (e.clientX - d.px) * k;
    const dy = (e.clientY - d.py) * k;
    if (d.kind === "pan") {
      const over = photoOverflow({ ...cover, photo: d.photo }, ENV);
      if (!over) return;
      const x = over.dx > 1 ? clamp(Math.round(d.photo.x - (dx * 200) / over.dx), -100, 100) : d.photo.x;
      const y = over.dy > 1 ? clamp(Math.round(d.photo.y - (dy * 200) / over.dy), -100, 100) : d.photo.y;
      return editCover((c) => ({ ...c, photo: { ...c.photo, x, y } }), d.token);
    }
    const { layer: from, box } = d;
    if (!from || !box) return;
    if (d.kind === "move") {
      let nx = dx;
      let ny = dy;
      const lines: { x?: number; y?: number } = {};
      if (!e.altKey) {
        // Snap the drawn box: its centre to the frame's centre, its edges to the margins.
        const reach = 7 * k;
        const mx = cover.w * 0.042;
        const my = cover.h * 0.06;
        const tryX: [number, number][] = [
          [box.cx, cover.w / 2],
          [box.cx - box.w / 2, mx],
          [box.cx + box.w / 2, cover.w - mx],
        ];
        const tryY: [number, number][] = [
          [box.cy, cover.h / 2],
          [box.cy - box.h / 2, my],
          [box.cy + box.h / 2, cover.h - my],
        ];
        if (!box.rotation) {
          for (const [at, to] of tryX)
            if (Math.abs(at + dx - to) < reach) {
              nx = to - at;
              lines.x = to;
              break;
            }
          for (const [at, to] of tryY)
            if (Math.abs(at + dy - to) < reach) {
              ny = to - at;
              lines.y = to;
              break;
            }
        }
      }
      setSnap(lines.x !== undefined || lines.y !== undefined ? lines : null);
      return editLayer(d.id, (l) => ({ ...l, x: Math.round(from.x + nx), y: Math.round(from.y + ny) }), d.token);
    }
    const cx = d.rect.left + box.cx / k;
    const cy = d.rect.top + box.cy / k;
    if (d.kind === "rotate") {
      let a = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90;
      a = ((a + 540) % 360) - 180;
      if (e.shiftKey) a = Math.round(a / 15) * 15;
      else for (const s of [-180, -90, -45, 0, 45, 90, 180]) if (Math.abs(a - s) < 3) a = s;
      return editLayer(d.id, (l) => ({ ...l, rotation: Math.round(a) }), d.token);
    }
    const ratio = clamp(Math.hypot(e.clientX - cx, e.clientY - cy) / Math.max(4, Math.hypot(d.px - cx, d.py - cy)), 0.05, 20);
    editLayer(
      d.id,
      (l) => {
        if (l.kind === "text" && from.kind === "text") return { ...l, size: clamp(Math.round(from.size * ratio), 8, 1200), maxWidth: from.maxWidth ? Math.round(clamp(from.maxWidth * ratio, 40, MAX_SIDE)) : 0 };
        if (l.kind === "badge" && from.kind === "badge") return { ...l, size: clamp(Math.round(from.size * ratio), 12, 800) };
        if (l.kind === "image" && from.kind === "image") return { ...l, size: clamp(Math.round(from.size * ratio), 10, MAX_SIDE * 2) };
        if (l.kind === "shape" && from.kind === "shape") return { ...l, w: clamp(Math.round(from.w * ratio), 4, MAX_SIDE * 2), h: Math.round(from.h * ratio) };
        return l;
      },
      d.token,
    );
  };
  const endDrag = () => {
    drag.current = null;
    setSnap(null);
  };
  const stageDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!stage.current) return;
    if (picking) {
      const r = stage.current.getBoundingClientRect();
      editCover((c) => ({ ...c, depth: { ...c.depth, focusX: clamp(Math.round(((e.clientX - r.left) / r.width) * 100), 0, 100), focusY: clamp(Math.round(((e.clientY - r.top) / r.height) * 100), 0, 100) } }));
      return setPicking(false);
    }
    if (tab === "photo" && cover.photo.asset) return startDrag(e, "pan", "");
    setSelected(null);
  };

  // ── Keys and the clipboard ────────────────────────────────────────────────────────────────────────────────

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (exporting || grabbing) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable || (el.tagName === "INPUT" && !["range", "checkbox", "color", "file"].includes((el as HTMLInputElement).type)));
      const inside = !!root.current && (root.current.contains(document.activeElement) || document.activeElement === document.body);
      if (!inside) return;
      if (mod && k === "s") {
        e.preventDefault();
        return void saveProject();
      }
      if (typing) return;
      if (mod && (k === "z" || k === "y")) {
        e.preventDefault();
        return k === "y" || e.shiftKey ? redo() : undo();
      }
      if (k === "escape") {
        if (picking) return setPicking(false);
        return setSelected(null);
      }
      if (!layer) return;
      const step = e.shiftKey ? 10 : 1;
      const dir = ({ arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] } as Record<string, [number, number]>)[k];
      if (dir) {
        e.preventDefault();
        return editLayer(layer.id, (l) => ({ ...l, x: l.x + dir[0], y: l.y + dir[1] }), `nudge${layer.id}`);
      }
      if (mod && k === "d") {
        e.preventDefault();
        return duplicateLayer(layer.id);
      }
      if (k === "delete" || k === "backspace") {
        e.preventDefault();
        return removeLayer(layer.id);
      }
      if (k === "]") return reorder(layer.id, mod ? 99 : 1);
      if (k === "[") return reorder(layer.id, mod ? -99 : -1);
    };
    const paste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (!files.length || !root.current) return;
      e.preventDefault();
      void takeImages(files, "auto");
    };
    window.addEventListener("keydown", key);
    document.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("paste", paste);
    };
  });

  // ── Render ────────────────────────────────────────────────────────────────────────────────────────────────

  const editSelected: Edit<Layer> = (fn, token) => layer && editLayer(layer.id, fn, token);
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  const zones = safeZones(cover);
  const format = formatOf(cover);
  const selBox = boxes.find((b) => b.id === selected);
  const handle = "absolute h-3.5 w-3.5 rounded-full border-2 border-white bg-[var(--color-accent-fill)] shadow-[0_0_0_1px_rgba(0,0,0,.45)]";

  return (
    <StudioContext.Provider value={{ palette: colors, customFonts }}>
      <div ref={root} className="flex flex-col gap-3" data-thumbnail-studio data-ready={ready ? "true" : undefined}>
        {/* Top bar */}
        <div className="panel flex flex-wrap items-center gap-x-3 gap-y-2 p-2">
          <div className="flex items-center gap-1">
            <button type="button" className={ICON_BTN} onClick={undo} disabled={!hist.past.length} title="Undo (⌘/Ctrl Z)" aria-label="Undo" data-thumb-undo>
              <Undo2 size={15} />
            </button>
            <button type="button" className={ICON_BTN} onClick={redo} disabled={!hist.future.length} title="Redo (⌘/Ctrl Shift Z)" aria-label="Redo" data-thumb-redo>
              <Redo2 size={15} />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <button type="button" className={BTN} onClick={() => photoInput.current?.click()}>
              <ImageIcon size={14} /> Photo
            </button>
            <button type="button" className={BTN} onClick={() => setGrabbing(true)} title="Take a frame from a video file" data-thumb-grab>
              <Film size={14} /> Video frame
            </button>
            <span className="mx-0.5 h-5 w-px bg-edge" />
            <button type="button" className={BTN} onClick={addText} data-thumb-add="text">
              <Type size={14} /> Text
            </button>
            <button type="button" className={BTN} onClick={addBadge} data-thumb-add="badge">
              <BadgeCheck size={14} /> Badge
            </button>
            <button type="button" className={BTN} onClick={() => layerInput.current?.click()}>
              <ImagePlus size={14} /> Image
            </button>
            <button type="button" className={BTN} onClick={() => addShape("rect")} data-thumb-add="shape">
              <Shapes size={14} /> Shape
            </button>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-1">
            <span className={cn("mr-1 text-[11.5px]", saveFailed ? "text-warn" : "text-faint")} title={saveFailed ? "Storage is unavailable or full in this browser" : "The covers are kept in this browser between visits"}>
              {saveFailed ? "Not autosaved" : ready && dirty ? "Autosaved here" : ""}
            </span>
            <button type="button" className={BTN} onClick={newProject} title="Start over with fresh covers" data-thumb-new>
              <FilePlus2 size={14} /> New
            </button>
            <button type="button" className={BTN} onClick={() => projectInput.current?.click()} title="Open a saved project">
              <FolderOpen size={14} /> Open
            </button>
            <button type="button" className={BTN} onClick={saveProject} title="Download the editable project (⌘/Ctrl S)" data-thumb-save>
              <Save size={14} /> Save
            </button>
            <button type="button" className={cn(BTN, "bg-accent px-3 font-medium text-on-accent hover:bg-[var(--color-accent-hover)]")} onClick={() => setExporting(true)} data-thumb-export>
              <Download size={14} /> Export
            </button>
          </div>
          <input ref={photoInput} type="file" accept={IMAGE_TYPES} hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void takeImages(f, "photo"); }} data-thumb-photo-input />
          <input ref={layerInput} type="file" accept={IMAGE_TYPES} hidden multiple onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void takeImages(f, "layer"); }} data-thumb-layer-input />
          <input
            ref={replaceInput}
            type="file"
            accept={IMAGE_TYPES}
            hidden
            onChange={async (e) => {
              const f = [...(e.target.files ?? [])];
              e.target.value = "";
              const [id] = await readImages(f.slice(0, 1));
              if (id && layer?.kind === "image") editLayer(layer.id, (l) => (l.kind === "image" ? { ...l, asset: id } : l));
            }}
          />
          <input ref={fontInput} type="file" accept={FONT_TYPES} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void takeFont(f); }} />
          <input ref={projectInput} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void openProject(f); }} data-thumb-project-input />
        </div>

        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_23.5rem]">
          {/* Preview column */}
          <div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-3">
            <div className="panel flex flex-col gap-2 p-2">
              <div className="flex flex-wrap items-center gap-1">
                <button type="button" className={cn(BTN, guides && BTN_ON)} aria-pressed={guides} onClick={() => setGuides((g) => !g)} title="Thirds, margins and the areas the platform draws over" data-thumb-guides>
                  <Grid3x3 size={14} /> Guides
                </button>
                <button type="button" className={cn(BTN, compare === "split" && BTN_ON)} aria-pressed={compare === "split"} onClick={() => setCompare((c) => (c === "split" ? "off" : "split"))} title="The untouched photo beside the edit" data-thumb-split>
                  <Columns2 size={14} /> Before / after
                </button>
                <button type="button" className={cn(BTN, compare === "original" && BTN_ON)} aria-pressed={compare === "original"} onClick={() => setCompare((c) => (c === "original" ? "off" : "original"))} title="The cropped photo without any edits">
                  <Eye size={14} /> Original
                </button>
                <button type="button" className={cn(BTN, feed && BTN_ON)} aria-pressed={feed} onClick={() => setFeed((f) => !f)} title="The cover at the sizes a feed shows it" data-thumb-feed-toggle>
                  <Smartphone size={14} /> Feed sizes
                </button>
                <span className="tabular ml-auto font-mono text-[11.5px] text-faint" data-thumb-size>
                  {cover.w} × {cover.h}
                  {format ? ` · ${format.name}` : ""}
                </span>
              </div>
              <div
                className="flex items-center justify-center rounded-[var(--radius-sm)] bg-raised p-2"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void takeImages([...e.dataTransfer.files], "auto");
                }}
              >
                <div ref={stage} className={cn("relative touch-none select-none overflow-hidden rounded-[2px] shadow-pop", picking ? "cursor-crosshair" : tab === "photo" && cover.photo.asset ? "cursor-grab" : "")} style={{ aspectRatio: `${cover.w} / ${cover.h}`, width: `min(100%, calc(70vh * ${cover.w / cover.h}))` }} onPointerDown={stageDown} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} data-thumb-stage>
                  <canvas ref={board} className="absolute inset-0 block h-full w-full" aria-label={`Preview of ${cover.name}, ${cover.w} by ${cover.h}`} data-thumb-board />
                  {compare === "split" && (
                    <>
                      <canvas ref={original} className="pointer-events-none absolute inset-0 block h-full w-full" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
                      <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,.35)]" style={{ left: `${split}%` }} />
                      <span className="pointer-events-none absolute left-2 top-2 rounded-[3px] bg-black/70 px-1.5 py-0.5 text-[11px] text-white">Original</span>
                      <span className="pointer-events-none absolute right-2 top-2 rounded-[3px] bg-black/70 px-1.5 py-0.5 text-[11px] text-white">Edited</span>
                      <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} onPointerDown={(e) => e.stopPropagation()} aria-label="Before and after divider" className="absolute inset-x-0 bottom-2 z-10 mx-auto w-[94%] accent-white" />
                    </>
                  )}
                  {guides && (
                    <div className="pointer-events-none absolute inset-0" aria-hidden>
                      <div className="absolute inset-0" style={{ backgroundImage: "linear-gradient(to right,rgba(255,255,255,.55) 1px,transparent 1px),linear-gradient(to bottom,rgba(255,255,255,.55) 1px,transparent 1px)", backgroundSize: "33.3333% 33.3333%" }} />
                      <div className="absolute border border-dashed border-[#ffefae]/80" style={{ inset: "6% 4.2%" }} />
                      {zones.map((z) => (
                        <div key={z.name} className="absolute flex items-center justify-center bg-black/45 text-center text-[10px] leading-tight text-white/90" style={{ left: `${z.x0 * 100}%`, top: `${z.y0 * 100}%`, width: `${(z.x1 - z.x0) * 100}%`, height: `${(z.y1 - z.y0) * 100}%` }}>
                          {z.name}
                        </div>
                      ))}
                    </div>
                  )}
                  {snap?.x !== undefined && <div className="pointer-events-none absolute inset-y-0 w-px bg-[#ff3ea5]" style={{ left: pct(snap.x, cover.w) }} />}
                  {snap?.y !== undefined && <div className="pointer-events-none absolute inset-x-0 h-px bg-[#ff3ea5]" style={{ top: pct(snap.y, cover.h) }} />}
                  {compare === "off" &&
                    !picking &&
                    boxes.map((b) => {
                      const l = cover.layers.find((x) => x.id === b.id);
                      if (!l || l.locked) return null;
                      const on = b.id === selected;
                      return (
                        <div
                          key={b.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`Move ${layerTitle(l, cover)}`}
                          onPointerDown={(e) => startDrag(e, "move", b.id)}
                          onFocus={() => setSelected(b.id)}
                          className={cn("absolute cursor-move outline-offset-2 hover:outline hover:outline-1 hover:outline-white/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white", on && "outline outline-2 outline-white [box-shadow:0_0_0_1px_rgba(0,0,0,.5)]")}
                          style={{ left: pct(b.cx, cover.w), top: pct(b.cy, cover.h), width: pct(Math.max(b.w, 16 * unit), cover.w), height: pct(Math.max(b.h, 16 * unit), cover.h), transform: `translate(-50%,-50%) rotate(${b.rotation}deg)` }}
                          data-thumb-box={b.id}
                          data-kind={l.kind}
                        >
                          {on && (
                            <>
                              <span className={cn(handle, "-bottom-2 -right-2 cursor-nwse-resize")} onPointerDown={(e) => startDrag(e, "resize", b.id)} title="Drag to resize" data-thumb-handle="resize" />
                              <span className={cn(handle, "-top-7 left-1/2 flex -translate-x-1/2 cursor-grab items-center justify-center")} onPointerDown={(e) => startDrag(e, "rotate", b.id)} title="Drag to rotate (Shift: 15° steps)" data-thumb-handle="rotate" />
                            </>
                          )}
                        </div>
                      );
                    })}
                  {picking && (
                    <div className="pointer-events-none absolute inset-0 flex items-end justify-center pb-3">
                      <span className="rounded-full bg-black/75 px-3 py-1 text-[12px] text-white">Click the subject to set the focus point</span>
                    </div>
                  )}
                  {(picking || tab === "depth") && compare === "off" && <span className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.6)]" style={{ left: `${cover.depth.focusX}%`, top: `${cover.depth.focusY}%` }} />}
                </div>
              </div>
              {toast && (
                <p role="status" className="rounded-[var(--radius-sm)] bg-accent-soft px-2.5 py-1.5 text-[12.5px] text-ink" data-thumb-toast>
                  {toast}
                </p>
              )}
            </div>

            {feed && <FeedPreview board={board} cover={cover} painted={painted} />}

            {/* Cover strip */}
            <div className="panel flex flex-col gap-2 p-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="readout mr-1">Covers</span>
                <input type="text" className="input h-8 !w-44 !py-0 !font-sans" maxLength={60} value={cover.name} onChange={(e) => editCover((c) => ({ ...c, name: e.target.value }), "name")} aria-label="Cover name" placeholder="Cover name" data-thumb-name />
                <button type="button" className={ICON_BTN} onClick={() => moveCover(-1)} disabled={coverIndex === 0} title="Move earlier" aria-label="Move cover earlier">
                  <ArrowUp size={14} className="-rotate-90" />
                </button>
                <button type="button" className={ICON_BTN} onClick={() => moveCover(1)} disabled={coverIndex === project.covers.length - 1} title="Move later" aria-label="Move cover later">
                  <ArrowDown size={14} className="-rotate-90" />
                </button>
                <button type="button" className={BTN} onClick={duplicateCover} data-thumb-dup-cover>
                  <Copy size={13} /> Duplicate
                </button>
                <button type="button" className={BTN} onClick={deleteCover} disabled={project.covers.length < 2}>
                  <Trash2 size={13} /> Delete
                </button>
                <span className="ml-auto text-[11.5px] text-faint">
                  {coverIndex + 1} of {project.covers.length}
                </span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1" data-thumb-strip>
                {project.covers.map((c, i) => (
                  <button key={c.id} type="button" onClick={() => showCover(c.id)} aria-pressed={c.id === cover.id} aria-label={c.name} className="group flex w-32 shrink-0 flex-col gap-1 text-left" data-thumb-cover={c.id}>
                    <span className={cn("flex h-[72px] w-32 items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-edge bg-raised group-hover:border-edge-bright", c.id === cover.id && "outline outline-2 outline-offset-1 outline-[var(--accent)]")}>
                      <CoverThumb cover={c} tick={tick} />
                    </span>
                    <span className={cn("w-full truncate text-[11.5px] text-muted", c.id === cover.id && "font-medium text-accent")}>
                      {String(i + 1).padStart(2, "0")} · {c.name || "Untitled"}
                    </span>
                  </button>
                ))}
                <button type="button" onClick={addCover} className="flex h-[72px] w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] border border-dashed border-edge text-[11.5px] text-muted hover:border-accent hover:text-accent" data-thumb-add-cover>
                  <Plus size={15} /> Cover
                </button>
              </div>
            </div>

            {/* Checks */}
            <div className="panel flex flex-col gap-1.5 p-3" data-thumb-checks>
              <span className="readout">Before you export</span>
              {checks.length === 0 ? (
                <p className="text-[12.5px] text-positive">Nothing to flag: the words stand clear of the picture and of the platform&apos;s own buttons.</p>
              ) : (
                checks.map((c, i) => (
                  <button key={i} type="button" disabled={!c.layer} onClick={() => c.layer && select(c.layer)} className={cn("flex items-start gap-2 text-left text-[12.5px] leading-relaxed", c.level === "warn" ? "text-warn" : "text-muted", c.layer && "hover:underline")}>
                    {c.level === "warn" ? <CircleAlert size={14} className="mt-0.5 shrink-0" /> : <Info size={14} className="mt-0.5 shrink-0" />}
                    {c.text}
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Tools column */}
          <div className="panel flex min-w-0 flex-col p-2.5">
            <div role="tablist" aria-label="Editing tools" className="mb-1 grid grid-cols-5 gap-1 rounded-[var(--radius-sm)] bg-raised p-1">
              {TABS.map(([id, name, Icon]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setTab(id); if (id !== "depth") setPicking(false); }} className={cn("flex h-11 flex-col items-center justify-center gap-0.5 rounded-[3px] text-[11px] text-muted hover:text-ink", tab === id && "bg-surface font-medium text-ink shadow-pop")} data-thumb-tab={id}>
                  <Icon size={15} />
                  {name}
                </button>
              ))}
            </div>

            {tab === "design" && (
              <div className="flex flex-col">
                <Section title="Frame" hint={format?.hint ?? "custom size"}>
                  <div role="group" aria-label="Format" className="grid grid-cols-2 gap-1.5">
                    {FORMATS.map((f) => (
                      <button key={f.id} type="button" aria-pressed={f.w === cover.w && f.h === cover.h} title={`${f.hint} · ${f.w} × ${f.h}`} onClick={() => setFrame(f.w, f.h, false)} className={cn(BTN, "h-10 justify-start gap-2 px-2", f.w === cover.w && f.h === cover.h && BTN_ON)} data-thumb-format={f.id}>
                        <span className="flex h-6 w-7 shrink-0 items-center justify-center">
                          <span className="block rounded-[2px] border border-current" style={{ width: f.w >= f.h ? 24 : (24 * f.w) / f.h, height: f.w >= f.h ? (24 * f.h) / f.w : 24 }} />
                        </span>
                        <span className="truncate">{f.name}</span>
                      </button>
                    ))}
                    <button type="button" className={cn(BTN, "h-10", (custom || !format) && BTN_ON)} onClick={() => setCustom(custom ? null : { w: String(cover.w), h: String(cover.h) })}>
                      Custom size…
                    </button>
                  </div>
                  {custom && (
                    <form
                      className="flex items-end gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const w = Math.round(Number(custom.w));
                        const h = Math.round(Number(custom.h));
                        if (w >= MIN_SIDE && h >= MIN_SIDE && w <= MAX_SIDE && h <= MAX_SIDE) setFrame(w, h, false);
                        else say(`Each side takes ${MIN_SIDE} to ${MAX_SIDE} pixels.`);
                      }}
                    >
                      <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] text-muted">
                        Width
                        <input className="input h-8 !py-0" inputMode="numeric" value={custom.w} onChange={(e) => setCustom({ ...custom, w: e.target.value })} />
                      </label>
                      <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] text-muted">
                        Height
                        <input className="input h-8 !py-0" inputMode="numeric" value={custom.h} onChange={(e) => setCustom({ ...custom, h: e.target.value })} />
                      </label>
                      <button type="submit" className={BTN}>
                        Apply
                      </button>
                    </form>
                  )}
                  {project.covers.some((c) => c.w !== cover.w || c.h !== cover.h) && (
                    <button type="button" className={LINK + " self-start"} onClick={() => setFrame(cover.w, cover.h, true)}>
                      Use {cover.w} × {cover.h} for all {project.covers.length} covers
                    </button>
                  )}
                  <p className="text-[11.5px] leading-relaxed text-faint">Changing the frame keeps every layer in the same relative place and scales it to suit the new shape. Duplicate a cover first to keep both shapes.</p>
                </Section>
                <Section title="Layout" hint="headline, subtitle, badge">
                  <div role="group" aria-label="Layouts" className="grid grid-cols-4 gap-1.5">
                    {TEMPLATES.map((t) => (
                      <button key={t.id} type="button" title={t.name} onClick={() => editCover((c) => applyTemplate(c, t))} className="flex flex-col items-center gap-1 rounded-[var(--radius-sm)] border border-edge bg-surface p-1.5 hover:border-edge-bright hover:bg-raised" data-thumb-template={t.id}>
                        <span className="relative block h-9 w-full rounded-[2px] bg-raised">
                          <span className="absolute h-1.5 rounded-full bg-ink/75" style={{ width: "46%", top: `${t.y * 100 - 8}%`, left: t.align === "left" ? "8%" : t.align === "right" ? "46%" : "27%" }} />
                          <span className="absolute h-1 rounded-full bg-ink/35" style={{ width: "30%", top: `${t.y * 100 + (t.subGap < 0 ? -22 : 12)}%`, left: t.align === "left" ? "8%" : t.align === "right" ? "62%" : "35%" }} />
                          <span className="absolute h-1.5 w-2.5 rounded-[1px] bg-accent" style={{ top: "10%", left: t.badge[0] > 0.5 ? "78%" : "8%" }} />
                        </span>
                        <span className="w-full truncate text-center text-[10.5px] text-muted">{t.name}</span>
                      </button>
                    ))}
                  </div>
                </Section>
                <Section title="Write a headline">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex min-w-0 flex-col gap-1 text-[12px] text-muted">
                      Place or topic
                      <input type="text" className="input h-8 !py-0 !font-sans" maxLength={30} placeholder="Tokyo" value={place} onChange={(e) => setPlace(e.target.value)} />
                    </label>
                    <label className="flex min-w-0 flex-col gap-1 text-[12px] text-muted">
                      Scene
                      <select className="input h-8 !py-0 !font-sans" value={scene} onChange={(e) => setScene(e.target.value)}>
                        {Object.keys(PHRASES).map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ideasFor(scene, place).map((idea) => (
                      <button key={idea} type="button" className="inline-flex h-7 items-center rounded-full border border-edge bg-surface px-2.5 text-[12px] text-ink hover:border-edge-bright hover:bg-raised" onClick={() => setRoleText("headline", idea)} data-thumb-idea>
                        {idea}
                      </button>
                    ))}
                  </div>
                  <label className="flex min-w-0 flex-col gap-1 text-[12px] text-muted">
                    Location subtitle
                    <select
                      className="input h-8 !py-0 !font-sans"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) setRoleText("subtitle", `JAPAN / ${e.target.value.toUpperCase()}`);
                      }}
                    >
                      <option value="">Japan / choose a prefecture…</option>
                      {PREFECTURES.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </label>
                </Section>
                <Section title="Share the setup" open={false}>
                  <button type="button" className={BTN} onClick={copyLink}>
                    <Link2 size={14} /> Copy a link to these words and look
                  </button>
                  <p className="text-[11.5px] leading-relaxed text-faint">The link carries the headline, the subtitle, the look and the format. For everything else, including photos, save the project file and send that.</p>
                </Section>
                <p className="border-t border-edge pt-3 text-[11.5px] leading-relaxed text-faint">Arrow keys nudge the selected layer (Shift: 10 px), Delete removes it, ⌘/Ctrl D duplicates, [ and ] change the order, Alt turns snapping off while dragging. Everything is drawn on this device.</p>
              </div>
            )}

            {tab === "layers" && (
              <div className="flex flex-col">
                <div className="flex flex-wrap gap-1.5 py-2">
                  <button type="button" className={BTN} onClick={addText}>
                    <Type size={13} /> Text
                  </button>
                  <button type="button" className={BTN} onClick={addBadge}>
                    <BadgeCheck size={13} /> Badge
                  </button>
                  <button type="button" className={BTN} onClick={() => layerInput.current?.click()}>
                    <ImagePlus size={13} /> Image
                  </button>
                  {SHAPES.map(([kind, name]) => (
                    <button key={kind} type="button" className={cn(BTN, "px-2 text-[11.5px]")} onClick={() => addShape(kind)} title={`Add ${name.toLowerCase()}`}>
                      {name}
                    </button>
                  ))}
                </div>
                <div className="flex flex-col gap-1 pb-2" data-thumb-layers>
                  {cover.layers.length === 0 && <p className="py-2 text-[12.5px] text-muted">No layers yet. Add text, a badge, an image or a shape; drag it on the preview to place it.</p>}
                  {[...cover.layers].reverse().map((l) => (
                    <div key={l.id} className={cn("flex items-center gap-1 rounded-[var(--radius-sm)] border border-edge pl-2 pr-1", l.id === selected ? "border-accent bg-accent-soft" : "bg-surface", !l.visible && "opacity-55")}>
                      <button type="button" className="flex h-8 min-w-0 flex-1 items-center gap-2 text-left text-[12.5px] text-ink" aria-pressed={l.id === selected} onClick={() => select(l.id === selected ? null : l.id)} data-thumb-layer={l.id}>
                        {l.kind === "text" ? <Type size={13} className="shrink-0 text-faint" /> : l.kind === "badge" ? <BadgeCheck size={13} className="shrink-0 text-faint" /> : l.kind === "image" ? <ImageIcon size={13} className="shrink-0 text-faint" /> : <Shapes size={13} className="shrink-0 text-faint" />}
                        <span className="truncate">{layerTitle(l, cover)}</span>
                        {l.kind === "text" && l.role && <span className="shrink-0 rounded-full bg-raised px-1.5 text-[10px] text-faint">{l.role}</span>}
                      </button>
                      <button type="button" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] text-faint hover:bg-raised hover:text-ink" title={l.locked ? "Unlock" : "Lock in place"} aria-label={l.locked ? "Unlock layer" : "Lock layer"} onClick={() => editLayer(l.id, (x) => ({ ...x, locked: !x.locked }))}>
                        {l.locked ? <Lock size={13} /> : <LockOpen size={13} />}
                      </button>
                      <button type="button" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] text-faint hover:bg-raised hover:text-ink" title={l.visible ? "Hide" : "Show"} aria-label={l.visible ? "Hide layer" : "Show layer"} onClick={() => editLayer(l.id, (x) => ({ ...x, visible: !x.visible }))}>
                        {l.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                      </button>
                    </div>
                  ))}
                </div>
                {layer ? (
                  <>
                    <div className="flex flex-wrap items-center gap-1 border-t border-edge py-2">
                      <button type="button" className={ICON_BTN} title="Bring forward ( ] )" aria-label="Bring forward" disabled={cover.layers[cover.layers.length - 1] === layer} onClick={() => reorder(layer.id, 1)}>
                        <ArrowUp size={14} />
                      </button>
                      <button type="button" className={ICON_BTN} title="Send backward ( [ )" aria-label="Send backward" disabled={cover.layers[0] === layer} onClick={() => reorder(layer.id, -1)}>
                        <ArrowDown size={14} />
                      </button>
                      <button type="button" className={BTN} onClick={() => duplicateLayer(layer.id)}>
                        <Copy size={13} /> Duplicate
                      </button>
                      <button type="button" className={BTN} onClick={() => removeLayer(layer.id)} data-thumb-delete-layer>
                        <Trash2 size={13} /> Delete
                      </button>
                      <button type="button" className={ICON_BTN} title="Reset rotation" aria-label="Reset rotation" disabled={!layer.rotation} onClick={() => editSelected((l) => ({ ...l, rotation: 0 }))}>
                        <RotateCw size={14} />
                      </button>
                    </div>
                    <LayerInspector layer={layer} box={selBox} cover={cover} edit={editSelected} onUploadFont={() => fontInput.current?.click()} onReplaceImage={() => replaceInput.current?.click()} />
                    {layer.kind === "text" && layer.role && project.covers.length > 1 && (
                      <button type="button" className={cn(BTN, "mt-2")} onClick={styleToAll}>
                        Use this {layer.role} style on all {project.covers.length} covers
                      </button>
                    )}
                  </>
                ) : (
                  <p className="border-t border-edge pt-3 text-[12px] leading-relaxed text-faint">Select a layer here or on the preview to edit it. The list runs from the top of the stack down.</p>
                )}
              </div>
            )}

            {tab === "photo" && <PhotoPanel cover={cover} edit={editCover} picture={picture} onPick={() => photoInput.current?.click()} onGrab={() => setGrabbing(true)} onRemove={() => editCover((c) => ({ ...c, photo: { ...c.photo, asset: null, zoom: 100, x: 0, y: 0 } }))} />}
            {tab === "color" && <ColorPanel cover={cover} env={ENV} tick={tick} edit={editCover} onApplyAll={() => toAll("grade")} covers={project.covers.length} />}
            {tab === "depth" && <DepthPanel cover={cover} edit={editCover} picking={picking} onPick={() => { setPicking((p) => !p); setCompare("off"); }} onApplyAll={() => toAll("depth")} covers={project.covers.length} />}
          </div>
        </div>

        {exporting && <ExportDialog project={project} cover={cover} index={coverIndex} env={ENV} picture={picture} onClose={() => setExporting(false)} />}
        {grabbing && (
          <FrameGrabDialog
            onClose={() => setGrabbing(false)}
            onUse={async (video, name, as) => {
              const id = uid("a");
              const got = await grabVideoFrame(id, video, name);
              ASSETS.set(id, got.asset);
              ENV.images.set(id, got.pic);
              register([got.asset]);
              if (as === "photo") setPhoto(id);
              else addImageLayers([id]);
            }}
          />
        )}
      </div>
    </StudioContext.Provider>
  );
}
