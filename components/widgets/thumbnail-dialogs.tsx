"use client";
/**
 * The Thumbnail Studio's dialogs: Export (size, format, a file-size ceiling, overlay and photo-only variants, the
 * clipboard, a ZIP of every cover), the video frame grabber, and the feed preview that shows a cover at the sizes
 * a viewer actually meets it.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Clipboard, Download, FolderArchive, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { EXPORT_TYPES, copyCover, download, exportCover, exportName, exportScales, exportZip, type ExportOptions, type ExportType } from "@/lib/tools/media/thumbnail/io";
import type { Cover, Project } from "@/lib/tools/media/thumbnail/model";
import { renderCover, type Env, type RenderMode } from "@/lib/tools/media/thumbnail/render";
import { BTN, Check, ICON_BTN, Range, Seg } from "./thumbnail-parts";

export function Modal({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-scrim p-3 sm:p-6" onClick={onClose} role="presentation">
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} className={cn("panel shadow-dialog my-auto flex w-full flex-col gap-4 p-4 sm:p-5", wide ? "max-w-3xl" : "max-w-xl")} data-thumb-dialog>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
          <button type="button" className={ICON_BTN} onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const mb = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(2)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
/** The ceiling YouTube applied to custom thumbnails for years; still the safe target. */
const TWO_MB = 2 * 1024 * 1024;

export function ExportDialog({ project, cover, index, env, picture, onClose }: { project: Project; cover: Cover; index: number; env: Env; picture: { w: number; h: number } | null; onClose: () => void }) {
  const scales = exportScales(cover);
  const [scale, setScale] = useState(() => (Math.max(cover.w, cover.h) < 1920 && scales.some((s) => s.scale === 1.5) ? 1.5 : 1));
  const [type, setType] = useState<ExportType>("image/jpeg");
  const [quality, setQuality] = useState(94);
  const [fit, setFit] = useState(true);
  const [mode, setMode] = useState<RenderMode>("full");
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState("");
  const proof = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => proof.current && renderCover(proof.current, cover, env, { scale: Math.min(1, 560 / Math.max(cover.w, cover.h)), mode }));
    return () => cancelAnimationFrame(id);
  }, [cover, env, mode]);
  const options: ExportOptions = { scale, type, quality: quality / 100, mode, maxBytes: fit && type !== "image/png" ? TWO_MB : undefined };
  const enlarged = picture ? Math.max((cover.w * scale) / picture.w, (cover.h * scale) / picture.h) * (cover.photo.zoom / 100) : 0;
  const run = async (label: string, work: () => Promise<string>) => {
    setBusy(label);
    setResult("");
    try {
      setResult(await work());
    } catch (e) {
      setResult(e instanceof Error && e.message ? `${e.message} Try a smaller size.` : "The export failed. Try a smaller size.");
    } finally {
      setBusy("");
    }
  };
  const save = () =>
    run("Rendering…", async () => {
      const { blob, quality: q, fitted } = await exportCover(cover, env, options);
      const name = exportName(cover, index, options);
      download(blob, name);
      const lowered = options.maxBytes && Math.round(q * 100) < quality ? ` · quality lowered to ${Math.round(q * 100)}% to fit 2 MB` : "";
      return `${name} · ${mb(blob.size)}${lowered}${fitted ? "" : " · still over 2 MB: choose a smaller size"}`;
    });
  const copy = () =>
    run("Copying…", async () => {
      await copyCover(cover, env, scale);
      return "Copied to the clipboard as a PNG.";
    });
  const zip = () =>
    run("Rendering 0…", async () => {
      const blob = await exportZip(project, env, options, (done, total) => setBusy(`Rendering ${Math.min(done + 1, total)} of ${total}…`));
      download(blob, `thumbnails-${project.covers.length}-covers.zip`);
      return `${project.covers.length} covers in one ZIP · ${mb(blob.size)}`;
    });
  return (
    <Modal title={`Export “${cover.name}”`} onClose={onClose} wide>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="checker flex min-h-40 items-center justify-center rounded-[var(--radius-sm)] border border-edge p-2">
          <canvas ref={proof} className="block max-h-[46vh] max-w-full rounded-[2px]" />
        </div>
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-[12px] text-muted">
            Size
            <select className="input !font-sans" value={scale} onChange={(e) => setScale(Number(e.target.value))} data-thumb-export-size>
              {scales.map((s) => (
                <option key={s.scale} value={s.scale}>
                  {s.w} × {s.h} · {s.label}
                </option>
              ))}
            </select>
          </label>
          <Seg<ExportType> label="Format" value={type} options={EXPORT_TYPES.map(([t, name]) => [t, name] as const)} onChange={setType} />
          <Seg<RenderMode>
            label="What to export"
            value={mode}
            options={[
              ["full", "Cover", "The finished cover"],
              ["overlay", "Overlay", "Text, layers and shading on a transparent background, without the photo"],
              ["photo", "Photo", "The graded photo with its shading, without text or layers"],
            ]}
            onChange={setMode}
          />
          {type !== "image/png" && <Range label="Quality" value={quality} min={60} max={100} suffix="%" reset={94} onChange={setQuality} />}
          {type !== "image/png" && <Check label="Keep the file under 2 MB" checked={fit} onChange={setFit} />}
          <p className="text-[11.5px] leading-relaxed text-faint">
            {mode === "overlay" ? (type === "image/jpeg" ? "An overlay needs transparency, so it is saved as PNG." : "Text, layers and shading on a transparent canvas, to lay over another frame.") : enlarged > 1.05 ? `The photo is enlarged ${enlarged.toFixed(1)}× at this size; text and shapes stay sharp.` : picture ? "The photo covers this size at the current crop." : "Text and shapes are drawn fresh at this size, so they stay sharp."}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={cn(BTN, "h-9 bg-accent px-3.5 font-medium text-on-accent hover:bg-[var(--color-accent-hover)]")} disabled={!!busy} onClick={save} data-thumb-download>
          <Download size={14} /> Download
        </button>
        <button type="button" className={cn(BTN, "h-9")} disabled={!!busy} onClick={copy}>
          <Clipboard size={14} /> Copy image
        </button>
        {project.covers.length > 1 && (
          <button type="button" className={cn(BTN, "h-9")} disabled={!!busy} onClick={zip} data-thumb-zip>
            <FolderArchive size={14} /> All {project.covers.length} covers (ZIP)
          </button>
        )}
        <p role="status" className="min-w-0 flex-1 text-[12px] text-muted" data-thumb-export-result>
          {busy || result}
        </p>
      </div>
    </Modal>
  );
}

const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;

export function FrameGrabDialog({ onClose, onUse }: { onClose: () => void; onUse: (video: HTMLVideoElement, name: string, as: "photo" | "layer") => Promise<void> }) {
  const [file, setFile] = useState<{ url: string; name: string } | null>(null);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const [size, setSize] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const url = file?.url;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const seek = (t: number) => {
    const v = video.current;
    if (!v) return;
    v.pause();
    v.currentTime = Math.min(Math.max(0, t), Math.max(0, (v.duration || 0) - 0.01));
  };
  const use = async (as: "photo" | "layer") => {
    const v = video.current;
    if (!v || !file || !v.videoWidth) return;
    setBusy(true);
    try {
      v.pause();
      await onUse(v, `${file.name.replace(/\.[^.]+$/, "")} @ ${clock(v.currentTime)}`, as);
      onClose();
    } catch {
      setProblem("That frame could not be read. Try another moment.");
      setBusy(false);
    }
  };
  return (
    <Modal title="Frame from a video" onClose={onClose} wide>
      {!file ? (
        <label className="flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius)] border border-dashed border-edge-bright bg-base p-6 text-center hover:border-accent">
          <span className="text-[14px] font-medium text-ink">Choose a video file</span>
          <span className="max-w-sm text-[12px] leading-relaxed text-muted">MP4, MOV or WebM that this browser can play. The file is read on this device; scrub to the moment you want and take it as the cover photo at the video&apos;s own resolution.</span>
          <input
            type="file"
            accept="video/*,.mkv,.mov,.mp4,.webm"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setFile({ url: URL.createObjectURL(f), name: f.name });
            }}
            data-thumb-video-input
          />
        </label>
      ) : (
        <>
          <video
            ref={video}
            src={file.url}
            muted
            playsInline
            controls
            preload="auto"
            className="max-h-[52vh] w-full rounded-[var(--radius-sm)] bg-black"
            onLoadedMetadata={(e) => {
              setLength(e.currentTarget.duration || 0);
              setSize(`${e.currentTarget.videoWidth} × ${e.currentTarget.videoHeight}`);
            }}
            onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
            onSeeked={(e) => setTime(e.currentTarget.currentTime)}
            onError={() => setProblem("This browser cannot play that video. Convert it to MP4 (H.264) first, or take a screenshot and drop it on the preview.")}
          />
          <input type="range" min={0} max={length || 1} step={0.01} value={time} onChange={(e) => seek(Number(e.target.value))} aria-label="Position in the video" className="w-full accent-[var(--accent)]" />
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                [-1, "−1 s"],
                [-1 / 30, "−1 frame"],
                [1 / 30, "+1 frame"],
                [1, "+1 s"],
              ] as const
            ).map(([d, name]) => (
              <button key={name} type="button" className={BTN} onClick={() => seek((video.current?.currentTime ?? 0) + d)}>
                {d < 0 ? <ChevronLeft size={13} /> : null}
                {name}
                {d > 0 ? <ChevronRight size={13} /> : null}
              </button>
            ))}
            <span className="tabular ml-1 font-mono text-[12px] text-muted">
              {clock(time)} / {clock(length)}
              {size && ` · ${size}`}
            </span>
          </div>
          {problem && <p className="text-[12.5px] text-danger">{problem}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={cn(BTN, "h-9 bg-accent px-3.5 font-medium text-on-accent hover:bg-[var(--color-accent-hover)]")} disabled={busy || !!problem} onClick={() => use("photo")} data-thumb-use-frame>
              Use this frame as the photo
            </button>
            <button type="button" className={cn(BTN, "h-9")} disabled={busy || !!problem} onClick={() => use("layer")}>
              Add it as an image layer
            </button>
            <button type="button" className={cn(BTN, "h-9")} onClick={() => setFile(null)}>
              Another video
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

/** The cover at the sizes a feed shows it, on a light and a dark page, with stand-in title lines. */
export function FeedPreview({ board, cover, painted }: { board: React.RefObject<HTMLCanvasElement | null>; cover: Cover; painted: number }) {
  const small = useRef<(HTMLCanvasElement | null)[]>([]);
  const tall = cover.h > cover.w * 1.2;
  const widths = tall ? [150, 96] : [320, 168, 120];
  useEffect(() => {
    const src = board.current;
    if (!src || !src.width) return;
    for (const cv of small.current) {
      if (!cv) continue;
      const w = Number(cv.dataset.w) * 2;
      cv.width = w;
      cv.height = Math.round((w * src.height) / src.width);
      const c = cv.getContext("2d")!;
      c.imageSmoothingQuality = "high";
      c.drawImage(src, 0, 0, cv.width, cv.height);
    }
  }, [board, painted, cover.w, cover.h]);
  return (
    <div className="grid gap-3 sm:grid-cols-2" data-thumb-feed>
      {(["#ffffff", "#0f0f0f"] as const).map((page, row) => (
        <div key={page} className="flex flex-wrap items-start gap-4 rounded-[var(--radius)] border border-edge p-3" style={{ background: page }}>
          {widths.map((w, i) => {
            const at = row * widths.length + i;
            return (
              <div key={w} className="flex flex-col gap-1.5" style={{ width: w }}>
                <div className="relative overflow-hidden" style={{ borderRadius: tall ? 10 : 8 }}>
                  <canvas
                    ref={(el) => {
                      small.current[at] = el;
                    }}
                    data-w={w}
                    className="block w-full"
                  />
                  {!tall && <span className="absolute bottom-1 right-1 rounded-[3px] bg-black/80 px-1 text-[10px] font-medium leading-4 text-white">1:23:45</span>}
                </div>
                <span className="h-2 w-[92%] rounded-full" style={{ background: page === "#ffffff" ? "#d9d9d9" : "#3a3a3a" }} />
                <span className="h-2 w-[60%] rounded-full" style={{ background: page === "#ffffff" ? "#e6e6e6" : "#2a2a2a" }} />
                <span className="text-[10px]" style={{ color: page === "#ffffff" ? "#777" : "#999" }}>
                  {w} px wide
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
