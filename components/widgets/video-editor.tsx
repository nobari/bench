"use client";

import { trackToolComplete } from "@/lib/tool-analytics";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { normalizeObscure } from "@/lib/tools/video/obscure";
import { AlertTriangle, ArrowUpDown, Camera, Clock, FileText, ImageIcon, ChevronDown, ChevronRight, ChevronUp, GripVertical, LayoutGrid, List, Sparkles, Clapperboard, Crop, Download, FolderOpen, Gauge, Heart, Loader, Maximize2, Minimize2, Music, Pause, Play, Plus, Repeat, Save, Scissors, SkipBack, SkipForward, SlidersHorizontal, Smartphone, Square, StepBack, StepForward, Trash2, Type, Upload, Volume2, VolumeX, Keyboard, Search, Shuffle, X, ZoomIn } from "lucide-react";
import { makeRoomForAll, makeRoomForTransition, newShort, timelineDuration as shortTimelineDuration, type EditorMode, type Short } from "@/lib/tools/video/project";
import { DEFAULT_SHORT_SECONDS, MIN_SHORT_SECONDS, SHORTS_FOLDER, clampShort, seamCandidates, seamScore, shortBytes, shortChecks, shortFileName, shortPostText, shortProject, shortStem, shortTemplate, shortTemplateProject, shortsFromMoments, suggestWindows, titlesIntoShort, viewFor } from "@/lib/tools/video/short-mode";
import { scoreMoments as scoreShortMoments } from "@/lib/tools/video/intro";
import { ShortsPanel, type SeamState } from "@/components/widgets/short-mode-panel";
import { ShortMusicBlock, WaveBars } from "@/components/widgets/short-music";
import { LIKE_LABELS, beatsOfSong, clearLanes, cycleLike, describeFill, describeLibrary, describeRegions, fillPool, fillProject, fillSettings, regionLabel, removeSongs, seededRng, setFill as setFillOf, setSongPrefs as setSongPrefsOf, songLibrary } from "@/lib/tools/video/music-fill";
import { SHORT_FADE_IN, SHORT_FADE_OUT, carryThrough, continueTrack, musicForNewShortAt, placeShortMusic, shortMusicOf, slipTrack, songTrack, songsOf, trimTrackEnd, trimTrackStart, spreadToAll } from "@/lib/tools/video/short-music";
import { peakBins, peaksOf } from "@/lib/tools/video/waveform";
import { SafeGhost } from "@/components/widgets/shorts-parts";
import { carryKeys, describeKeys, keyAround, keyFor, keyIndexAt, keysFromSamples, layoutSteps, movedKey, removeKeyAt, setKey, smoothKeys, sortKeys, thinKeys, windowInPicture, zoomedKey } from "@/lib/tools/video/window-keys";
import { ROAD_CONFIDENCE, greyOf, vanishingPoint } from "@/lib/tools/video/road";
import { framed, pictureAspect, reframeAt } from "@/lib/tools/video/reframe";
import { scanMotionTrack } from "@/lib/tools/video/engine";
import { TITLE_ENTER_NAMES, TITLE_ENTERS, TITLE_EXIT_NAMES, TITLE_EXITS, type TitleEnter, type TitleExit } from "@/lib/tools/video/project";
import { TITLE_PRESETS, applyTitlePreset, copyTitlesToShorts } from "@/lib/tools/video/title-tools";
import { beatPeriod, cutToBeats, nearestBeat, punchIns, slowStretch, timelineBeats } from "@/lib/tools/video/beat-tools";
import { analyseBeats } from "@/lib/tools/video/beats";
import { decodeMono } from "@/lib/tools/video/engine";
import { DEFAULT_EXPORT, NEUTRAL_GRADE, NEUTRAL_TRANSFORM, TITLE_ALIGNS, TITLE_FAMILIES, TITLE_FONTS, TITLE_POSITIONS, TITLE_SHADOWS, TITLE_WEIGHTS, TRANSITIONS, addTransitionAt, appendMusic, applyAudioTo, applyGradeTo, applyTransitionToAll, clipAt, crossfades, dbToGain, effectiveMusicEnd, estimateExport, exportRange, fmtTime, musicGainAt, musicLength, newId, newProject, newTitle, orderRecordings, placeClips, planExport, removeRange, reorderMusic, setTransition, splitClip, timelineDuration, titleLanes, transitionAt, transitionWindows, CLIP_SPEEDS, canMergeWithNext, clipLength, clipSpeed, groupOf, sourceTimeAt, mergeWithNext, moveClip, unjoin, updateClip, visibleCuts, type Clip, type MediaRef, type MusicTrack, type Project, type ProxyHeight, type Title, type TitleFont, isFileLutKind, FILE_LUT_KINDS, type FileLutKind, type LutKind, type MathLutKind, type TitleAlign, type TitlePosition, type TitleShadow, type Transition, type TransitionKind, type ExportTags, type IntroSettings, type IntroCard, DEFAULT_CARD, cardSettings, hasCard, reorderClip, parseTime, type SteadyLights, STEADY_FRAMES, clampMusicStart, musicUnused, musicBetween, type FillOrder, type FillSettings, type SongPrefs, describeWhere, nameSome, whereSummary, type MediaWhere, exportFingerprint, SOUND_MODES, SOUND_LABELS, soundLevels, applySoundLevels, soundState, type SoundMode, type SoundLevels, FRAMES, FRAME_LABELS, MAX_REFRAME_ZOOM, MIN_CLIP_SPEED, MAX_CLIP_SPEED, type Frame, type Layout, LAYOUT_BACKGROUNDS, type LayoutBackground, type ReframeKey, type SoundRegion, type RegionPreset, REGION_PRESETS, MIN_REGION_SECONDS, MAX_REGION_RAMP, regionPreset, newRegion, clampSpan, fitSpan, moveSpan, tidySpans, cameraGainAt, regionMusicGain, type Span, type Zoom, DEFAULT_ZOOM, MAX_ZOOM_EASE, newZoom, zoomAt, resolveZooms, anchorZooms, zoomLabel, describeZooms, MIN_INTRO_SPEED, MAX_INTRO_SPEED, MIN_INTRO_ZOOM, MAX_INTRO_ZOOM, OPENINGS, DEFAULT_OPENING, type OpeningKind, orderClipsBy, clipOrderReport, recordingKey, type ClipOrderBy } from "@/lib/tools/video/project";
import { readRecordedAt } from "@/lib/tools/video/recorded-at";
import { gainToReach, YOUTUBE_LUFS, type Loudness } from "@/lib/tools/video/loudness";
import { drawTransition } from "@/lib/tools/video/transitions";
import { buildDlogLut, deriveLut, fetchOfficialLut, lutToCube, parseCube, type Lut3D } from "@/lib/tools/video/lut";
import { fmtBytes, fmtDuration, fmtMs, type ExportProgress, type SpeedPriors, type StepProgress } from "@/lib/tools/video/progress";
import { buildProxy, drawOverlays, encoderSupport, exportProject, fixLevel, FrameComposer, MAX_AUDIBLE_SPEED, measureFile, measureLoudness, MIN_AUDIBLE_SPEED, probe, probeKeyframes, renderFrame, renderSceneThumbs, scanMoments, scanMotion, Steadier, type ExportFault, type ExportManifest, type PartStore, type JoinInfo } from "@/lib/tools/video/engine";
import { INTRO_STYLES, addSceneAt, buildIntro, describeIntro, drawIntroFx, hasIntro, introCandidates, introFrameAt, introLength, introRegion, introStyle, introStyleFor, mainClips, moveScene, reorderScene, pickMoments, removeIntro, removeScene, restyleIntro, sceneSecondsFor, scoreMoments, setSceneSeconds, shiftAfterIntro, styledGrade, sceneFootage, minSceneSeconds, introBlendAt } from "@/lib/tools/video/intro";
import { ProjectStore, hasFileSystemAccess, AUTOSAVE_FILE, FRAMES_DIR, PROJECT_FILE, PROXY_DIR } from "@/lib/tools/video/store";
import { cn } from "@/lib/utils";
import { LookPicker } from "./video-look-picker";
import { DEFAULT_STOPS, cutOutStops, stillRuns, stillThreshold, stopKey, stopsOnTimeline, stopsTotal, type Still, type StopScan } from "@/lib/tools/video/stops";
import { parseArtSource, parseTemplateImport, videoTemplate, type LabelsImport } from "@/lib/tools/video/template";
import { artTypeOf, fileArt, loadArt, logoBitmap, type LabelArtMap, type LoadedArt } from "@/lib/tools/video/label-art";
import { LABEL_ENTERS, LABEL_LOOPS, MAX_ART_BYTES, MIN_LABEL_SECONDS, artBytes, artKey, labelBox, labelName, labelSource, newLabel, normalizeLabel, uniqueArtName, withLabels, type Label, type LabelArt, type LabelEnter, type LabelLoop } from "@/lib/tools/video/project";
import { labelsIntoShort } from "@/lib/tools/video/short-mode";
import { useUnsavedWork } from "@/lib/unsaved-work";
import { useKeepAwake } from "@/lib/keep-awake";
import { audioBytesFor, isSpaceError, joinMode, joinNeed, partNeed, roomAdvice, SpaceStop } from "@/lib/tools/video/space";
import { describeBrowser, exportReport, reportFileName, type ReportInput } from "@/lib/tools/video/export-report";
import pkg from "@/package.json";
import { PART_SECONDS } from "@/lib/tools/video/engine";
import { GHOST, INPUT, PRIMARY, RANGE, SEL } from "./video-styles";
import { ExportDone, ExportFiles, ExportRun, ExportSummary, PHASE_LABEL, Preflight, PresetsRow, Section, type DoneResult, type ExportJobView, type FileEntry, type FixState, type ResumableView, type RunEvent, type Skip, ExportReview } from "./video-export";
import { applyPreset, matchPreset } from "@/lib/tools/video/export-presets";
import { frameAspect, outputSize, sizeText } from "@/lib/tools/video/reframe";
import { preflight, preflightBlocks } from "@/lib/tools/video/preflight";
import { applyRepair, planRepair } from "@/lib/tools/video/check";
import { diagnose, type DoctorDepth, type DoctorProgress, type DoctorReport, type Finding, type FixKind } from "@/lib/tools/video/doctor";
import { allTicked, reviewProject } from "@/lib/tools/video/review";
import { SplitPane } from "@/components/ui/split-pane";
import { useFocusMode } from "@/lib/focus-mode";
import { defaultSpeeds } from "@/lib/tools/video/progress";

/** A key hint at the end of a button label. */
const Key = ({ k }: { k: string }) => <kbd className="ml-auto rounded border border-edge px-1 font-mono text-[10px] leading-4 text-faint max-sm:hidden">{k}</kbd>;
const LANE_COLORS = ["#8a8f99", "#5ab3d6", "#d9a400"];
const POSITION_NAMES: Record<TitlePosition, string> = { tl: "Top left", tc: "Top centre", tr: "Top right", ml: "Middle left", mc: "Centre", mr: "Middle right", bl: "Bottom left", bc: "Bottom centre", br: "Bottom right" };
const KIND_LABELS: Record<Title["kind"], string> = { intro: "Intro", title: "Title", lowerThird: "Lower third", hook: "Hook", caption: "Caption", words: "Word by word", badge: "Part badge", place: "Place & date", cta: "Call to action", counter: "Counter" };
/** The Picture section's one layout control: which panes fill a vertical, square or portrait frame. */
const LAYOUT_CHOICES: { id: string; label: string; layout: Layout | null }[] = [
  { id: "fill", label: "The window fills the frame", layout: null },
  { id: "fit-blur", label: "Whole picture over a blurred copy", layout: { kind: "fit", background: "blur" } },
  { id: "fit-black", label: "Whole picture over black", layout: { kind: "fit", background: "black" } },
  { id: "stack-top", label: "Whole picture above the window", layout: { kind: "stack", wideAt: "top" } },
  { id: "stack-bottom", label: "Whole picture below the window", layout: { kind: "stack", wideAt: "bottom" } },
];
const layoutChoice = (l: Layout | null | undefined) => (!l || l.kind === "fill" ? "fill" : l.kind === "fit" ? (l.background === "blur" || !l.background ? "fit-blur" : "fit-black") : l.wideAt === "bottom" ? "stack-bottom" : "stack-top");
/** The five bar styles a short's zoomed-out (letterboxed) frame can wear, named for the Shorts-tab Framing picker. */
const BAR_LABELS: Record<LayoutBackground, string> = { blur: "Blurred copy", edge: "Edge stretch", mirror: "Mirror", black: "Black", colour: "Colour" };
const DEFAULT_PREVIEW_HEIGHT: ProxyHeight = 0;
const fmtDb = (v: number) => (v <= -60 ? "off" : `${v > 0 ? "+" : ""}${v} dB`);
const describeLoudness = (r: Loudness) => (r.integrated === null ? "silent" : `${r.integrated.toFixed(1)} LUFS · peaks ${r.peakDb.toFixed(1)} dBFS`);
/** The export panel's one-line account of which clips and tracks sit at the mode's levels. */
function describeSoundState(st: ReturnType<typeof soundState>, levels: SoundLevels): string {
  const clips = st.clipsAt + st.clipsOff + st.clipsOther, music = st.musicAt + st.musicOff + st.musicOther;
  if (!clips && !music) return "No clips or music yet.";
  const part = (at: number, off: number, other: number, total: number, level: number, what: string) => {
    if (!total) return `no ${what}`;
    const bits = [`${at} of ${total} ${what} at ${fmtDb(level)}`];
    if (other) bits.push(`${other} at another level`);
    if (off) bits.push(`${off} off`);
    return bits.join(", ");
  };
  return `${part(st.clipsAt, st.clipsOff, st.clipsOther, clips, levels.camera, "clips")} · ${part(st.musicAt, st.musicOff, st.musicOther, music, levels.music, "tracks")}.`;
}
const toHex = (c: string) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : "#ffffff");
type Tab = "trim" | "intro" | "transform" | "colour" | "audio" | "titles" | "shorts" | "export";
const TABS: [Tab, string, typeof Scissors][] = [
  ["trim", "Trim", Scissors],
  ["intro", "Intro", Sparkles],
  ["transform", "Crop", Crop],
  ["colour", "Colour", SlidersHorizontal],
  ["audio", "Audio", Volume2],
  ["titles", "Titles", Type],
  ["shorts", "Shorts", Smartphone],
  ["export", "Export", Download],
];

/** A running job; the export fields (progress, output, pause, faults, parts) are what the run view shows. */
interface Job extends ExportJobView {
  kind: "proxy" | "export" | "frame" | "intro" | "stops" | "loudness" | "fix" | "check" | "shorts" | "beats";
  fraction: number;
  message?: string;
  abort: AbortController;
}

/**
 * Speeds measured by earlier exports on this machine, per source→output profile,
 * so the next export's estimates start from experience rather than a guess.
 */
const SPEEDS_KEY = "bench:video:export-speeds:v1";
type LearnedSpeeds = Omit<SpeedPriors, "label"> & { at: number };
function loadPriors(profile: string, describe: string): SpeedPriors | undefined {
  try {
    const all = JSON.parse(localStorage.getItem(SPEEDS_KEY) ?? "{}") as Record<string, LearnedSpeeds>;
    const got = all[profile];
    // How fast the browser closes a file depends on the machine, not the codec: the newest figure from any profile serves.
    const closeFrom = Object.values(all).filter((x) => x.closeBytesPerS).sort((a, b) => b.at - a.at)[0];
    if (!got && !closeFrom) return undefined;
    const { at, ...rest } = got ?? { at: closeFrom!.at };
    return { ...(closeFrom ? { closeBytesPerS: closeFrom.closeBytesPerS } : {}), ...rest, label: got ? `your last ${describe} export (${new Date(at).toLocaleDateString()})` : `an earlier export (${new Date(closeFrom!.at).toLocaleDateString()})` };
  } catch {
    return undefined;
  }
}
function savePriors(profile: string, measured: SpeedPriors) {
  try {
    const all = JSON.parse(localStorage.getItem(SPEEDS_KEY) ?? "{}") as Record<string, LearnedSpeeds>;
    // Keep what this run measured; earlier values stand in for kinds it did not exercise (no copy spans this time, say).
    all[profile] = { ...all[profile], ...measured, at: Date.now() };
    localStorage.setItem(SPEEDS_KEY, JSON.stringify(all));
  } catch {
    /* no storage (private window): the next export starts from the defaults again */
  }
}

/** The shortcut list behind the ? key. */
const SHORTCUTS: [string, string][] = [
  ["Space", "Play or pause"],
  ["Space (held)", "Double the preview speed while held"],
  ["Control (held)", "Skim the cuts: 3 s before and after each"],
  ["← / →", "Step one frame (⇧ for a second)"],
  ["↑ / ↓", "Jump to the previous or next cut"],
  ["Home / End", "Start or end of the timeline"],
  ["Q / W", "Trim the clip under the playhead to start or end here"],
  ["C", "Split the clip at the playhead"],
  ["X", "Cut out a stretch: press at its start, again at its end — removes it (across clips) and closes the gap"],
  ["A", "Grab a stretch into the intro: press at its start, again at its end (pause or seek takes the default length)"],
  ["J", "Merge or join the selected clip with the next (⇧J unjoins it from the previous)"],
  ["[ / ]", "Move the selected clip earlier or later"],
  ["I / O", "Short mode: start or end the short at the playhead (a new short when there is none)"],
  ["N", "A new short at the playhead"],
  ["L", "Loop the short in Short mode, else the export range or the whole timeline"],
  [", / .", "Short mode: the short's start a frame earlier or later (⇧ for its end, ⌥ for a second)"],
  ["K", "Key the window here (⇧K deletes the key here)"],
  ["Z", "Zoom in on the part at the playhead (to the next cut when it is near, else 4 s)"],
  ["⌥ ← / →", "The previous or next window key"],
  ["M", "Mute the preview"],
  ["S", "Save a thumbnail of the frame (⇧S full-size JPEG, ⌥S PNG)"],
  ["⌫", "Delete the selected clip or transition"],
  ["⌘Z", "Undo"],
  ["⌘S", "Save the project"],
  ["T", "Timeline summary in full screen"],
  ["Esc", "Clear the selection; leave full screen or close a dialog"],
  ["⌘ + wheel", "Zoom the timeline around the pointer"],
  ["⌥ + drag", "Scrub without snapping to cuts"],
  ["?", "This list"],
];
/** Scrubbing snaps to a cut this close (pixels); hold Alt to scrub freely. */
const SNAP_PX = 6;
/** How much of a song "Listen" in the song library plays, seconds. */
const LISTEN_SECONDS = 20;
/** Timeline zoom range (× the fit-to-width scale). */
const ZOOM_MAX = 40;

/** Pointer handlers for a button that fires once on press and keeps firing while held (keyboard activation fires once). */
function useRepeat(fn: (shift: boolean) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => stop, [stop]);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const shift = e.shiftKey;
      fn(shift);
      const tick = () => {
        fn(shift);
        timer.current = setTimeout(tick, 60);
      };
      timer.current = setTimeout(tick, 350);
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onClick: (e: React.MouseEvent) => {
      if (e.detail === 0) fn(e.shiftKey);
    },
  };
}
type Picker = { showDirectoryPicker(opts?: { id?: string; mode?: "read" | "readwrite" }): Promise<FileSystemDirectoryHandle> };
const NOTIFY_KEY = "bench:video:notify";
/** A progress notification that replaces itself (same tag, silent), for a tab the user is not looking at. */
function notifyProgress(title: string, p: ExportProgress, final?: { body: string; failed?: boolean }) {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    if (final) {
      new Notification(title, { body: final.body, tag: "bench-export-progress", silent: false });
      return;
    }
    const pct = Math.max(0, Math.min(1, p.fraction));
    const bar = "▓".repeat(Math.round(pct * 20)).padEnd(20, "░");
    const phase = p.phase === "video" && p.span?.kind === "copy" ? "Copying video" : PHASE_LABEL[p.phase];
    const finish = new Date(p.startedAt + p.elapsedMs + p.pausedMs + p.etaMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    new Notification(title, { body: `${bar} ${(pct * 100).toFixed(1)}%\n${phase} · about ${fmtDuration(p.etaMs)} left · done around ${finish}`, tag: "bench-export-progress", silent: true });
  } catch {
    /* no notifications */
  }
}
/** Get the user's attention: the tab title, a notification when allowed, and two short beeps. */
function alertUser(title: string, body: string) {
  document.title = `⚠️ ${title} · Bench`;
  try {
    if ("Notification" in window && Notification.permission === "granted") new Notification(title, { body, tag: "bench-export-space" });
  } catch {
    /* no notifications */
  }
  try {
    const ctx = new AudioContext();
    for (const at of [0, 0.25]) {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.2);
    }
    setTimeout(() => void ctx.close(), 800);
  } catch {
    /* no audio */
  }
}
/** Holding Control skims the cuts: this many seconds before and after each one. */
const SKIM_S = 3;
/** What a navigation would abandon while a job runs. */
const JOB_WORK: Record<Job["kind"], string> = {
  export: "An export is running in the video editor; leaving now would abandon it.",
  proxy: "Proxies are still rendering in the video editor; leaving now would abandon them.",
  frame: "A frame is still being saved in the video editor.",
  intro: "The intro is still being made in the video editor; leaving now would abandon it.",
  stops: "The scan for stops is still running in the video editor; leaving now would abandon it.",
  loudness: "A loudness measurement is running in the video editor; leaving now would abandon it.",
  fix: "A fixed copy of a file is being written in the video editor; leaving now would abandon it.",
  check: "A file's index is being checked or repaired in the video editor.",
  shorts: "Shorts are being planned in the video editor; leaving now would abandon it.",
  beats: "The music's beats are being analysed in the video editor; leaving now would abandon it.",
};
/** Which export sections are open, remembered per browser. */
const SECTIONS_KEY = "bench:video:export-sections";
/** Holding Space this long (or the first key repeat) switches the preview to double speed instead of toggling play. */
const HOLD_MS = 250;
/** Browsers refuse playback rates above 16× on a video element, and silence the sound above 4×. */
const MAX_PREVIEW_RATE = 16;
const PREVIEW_SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4, 8, 12, 16];
/** Tests can watch every frame time the export hands to the encoder (see window.__benchVideo.traceFrames). */
let frameTrace: ((timelineT: number) => void) | null = null;
/** Tests can shorten the parts and make the drive refuse writes (window.__benchVideo.exportOptions). */
const testExportOptions: { partSeconds?: number; joinMode?: "keep" | "remove"; failJoinAfter?: number; noParts?: boolean; refuseAfterBytes?: number; refuseFinalAfterBytes?: number; failDecode?: { media?: string; from: number; to?: number; times?: number; hardwareOnly?: boolean } } = {};
/** Tests: a writable that refuses like a full disk once this many bytes have gone through a run's writables (all of them, or the file alone). */
const testBytes = { all: 0, final: 0 };
const refusingAfter = (target: WritableStream<import("mediabunny").StreamTargetChunk>, limit: number, count: "all" | "final"): WritableStream<import("mediabunny").StreamTargetChunk> => {
  const writer = target.getWriter();
  return new WritableStream<import("mediabunny").StreamTargetChunk>({
    write: async (chunk) => {
      testBytes.all += chunk.data.byteLength;
      if (count === "final") testBytes.final += chunk.data.byteLength;
      if (testBytes[count] > limit) throw new DOMException("Test: the disk is full", "QuotaExceededError");
      await writer.write(chunk);
    },
    close: () => writer.close(),
    abort: (reason) => writer.abort(reason),
  });
};
const testWritable = (w: WritableStream<import("mediabunny").StreamTargetChunk>, final = false) => {
  if (final && testExportOptions.refuseFinalAfterBytes !== undefined) return refusingAfter(w, testExportOptions.refuseFinalAfterBytes, "final");
  return testExportOptions.refuseAfterBytes === undefined ? w : refusingAfter(w, testExportOptions.refuseAfterBytes, "all");
};

/** YouTube wants 1280×720 thumbnails under 2 MB; the frame is scaled to this height (never upscaled). */
const THUMB_HEIGHT = 720;
type FrameKind = "thumb" | "jpeg" | "png";
const FRAME_KINDS: Record<FrameKind, { label: string; note: string; height?: number; type: "image/jpeg" | "image/png"; quality?: number; ext: string }> = {
  thumb: { label: "YouTube thumbnail · JPEG", note: "1280×720-class, well under 2 MB (S)", height: THUMB_HEIGHT, type: "image/jpeg", quality: 0.92, ext: "jpg" },
  jpeg: { label: "Full size · JPEG", note: "source resolution, 95 % quality (Shift+S)", type: "image/jpeg", quality: 0.95, ext: "jpg" },
  png: { label: "Full size · PNG, lossless", note: "source resolution, large file (Alt+S)", type: "image/png", ext: "png" },
};
/** A filename-safe base from a recording's name (its extension and odd characters dropped). */
const clipBaseName = (name: string) => name.replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "") || "clip";
/** A short, filename-safe timestamp like 0m05s or 1h02m09s. */
const frameStamp = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return `${h ? `${h}h` : ""}${m}m${String(ss).padStart(2, "0")}s`;
};

function Slider({ label, value, min, max, step, onChange, format, reset }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format?: (v: number) => string; reset?: number }) {
  return (
    <label className="block text-[12.5px] text-muted">
      <span className="flex items-center justify-between">
        {label}
        <span className="font-mono tabular text-ink">{format ? format(value) : value}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} onDoubleClick={() => onChange(reset ?? ((min + max) / 2 === 0.5 ? 1 : 0))} title="Double-click to reset" className={cn(RANGE, "mt-1")} />
    </label>
  );
}

/** The weight of a small picture: bytes, then kB and MB to one decimal. */
const artSize = (n: number) => (n < 1024 ? `${n} bytes` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} kB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** A drag on a lane of spans (sound regions, zooms): the span moved or trimmed, or a new one being drawn. */
type SpanDrag = { id: string | null; kind: "move" | "from" | "to" | "draw"; startT: number; from: number; to: number; moved: boolean };
const unit01 = (v: number) => Math.min(1, Math.max(0, v));

export function VideoEditorWidget() {
  const [status, setStatus] = useState<string>("");
  const [store] = useState(() => new ProjectStore(setStatus));
  const [project, setProjectState] = useState<Project>(() => newProject());
  const [folder, setFolder] = useState<string | null>(null);
  const [recovered, setRecovered] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedMusic, setSelectedMusic] = useState<string | null>(null);
  const [selectedTitle, setSelectedTitle] = useState<string | null>(null);
  /** The incoming clip id of the selected cut's transition. */
  const [selectedTransition, setSelectedTransition] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("trim");
  const [playhead, setPlayhead] = useState(0);
  /** X arms a removal at this timeline time; a second X removes everything between it and the playhead. Null when unarmed. */
  const [cutStart, setCutStart] = useState<number | null>(null);
  /** A arms an intro-scene grab at this timeline time; a second A takes the span to the playhead, while a pause or a seek takes the default length. Null when unarmed. */
  const [grabStart, setGrabStart] = useState<number | null>(null);
  // Filled by an effect once the grab closures exist (they need the intro helpers defined later); the key handler, stepTo and the scrub read it, so it must exist this early.
  const grabActionsRef = useRef<{ grab: () => void; cancel: () => boolean; settle: () => boolean }>({ grab: () => {}, cancel: () => false, settle: () => false });
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);
  const pxRef = useRef(80);
  const scrollAfterZoomRef = useRef<number | null>(null);
  /** A scrub in progress on the ruler or lanes (pointer captured). */
  const scrubRef = useRef<{ pointerId: number } | null>(null);
  const hoverLineRef = useRef<HTMLDivElement>(null);
  const hoverLabelRef = useRef<HTMLSpanElement>(null);
  /** A clip being dragged along the video lane to a new place. */
  const clipDragRef = useRef<{ id: string; startX: number; moved: boolean; pointerId: number; before: string | null | undefined } | null>(null);
  const dropLineRef = useRef<HTMLDivElement>(null);
  const suppressClickRef = useRef(false);
  const [timeEdit, setTimeEdit] = useState<string | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  // The export views: set-up or the Files list; the file name when the user typed one; which sections are open.
  const [exportView, setExportView] = useState<"setup" | "files">("setup");
  // Focus mode (lib/focus-mode): only the preview, the tools and the timeline, filling the viewport.
  const { focus } = useFocusMode();
  const [exportName, setExportName] = useState<string | null>(null);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  /** How the last export ended, shown as a card until dismissed; the run's log; stretches skipped; the live frame. */
  const [done, setDone] = useState<DoneResult | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const eventsRef = useRef<RunEvent[]>([]);
  useEffect(() => {
    eventsRef.current = events;
  }, [events]);
  const [skipped, setSkipped] = useState<Skip[]>([]);
  const liveRef = useRef<HTMLCanvasElement | null>(null);
  const [liveAt, setLiveAt] = useState<number | null>(null);
  /** What the pre-flight needs from the machine: power, learned speeds. */
  const [onBattery, setOnBattery] = useState<boolean | null>(null);
  const [priors, setPriors] = useState<SpeedPriors | undefined>(undefined);
  /** Videos in the project folder besides the recordings, for the Files view. */
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  /** The mix's measured loudness, keyed to the sound state it was measured in; predicted after a level change. */
  const [loudness, setLoudness] = useState<{ fingerprint: string; result: Loudness; predicted?: boolean } | null>(null);
  const [fixFile, setFixFile] = useState<{ file: File; loudness: Loudness } | null>(null);
  const [fixTarget, setFixTarget] = useState(YOUTUBE_LUFS);
  const [fixed, setFixed] = useState<{ name: string; bytes: number; gainDb: number } | null>(null);
  const progressAt = useRef(0);
  useUnsavedWork(job ? JOB_WORK[job.kind] : null);
  useKeepAwake(!!job, "bench-video-job");
  const [support, setSupport] = useState<{ hevc: boolean; avc: boolean } | null>(null);
  const [logo, setLogo] = useState<ImageBitmap | null>(null);
  // Labels: their pictures once decoded (by source), the one being edited, a drag under way and the paste box.
  const [labelArt, setLabelArt] = useState<LabelArtMap>(() => new Map());
  const [artProblems, setArtProblems] = useState<Record<string, string>>({});
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  const [labelDrag, setLabelDrag] = useState<{ id: string; patch: Partial<Label> } | null>(null);
  const [labelPaste, setLabelPaste] = useState<string | null>(null);
  const labelInput = useRef<HTMLInputElement>(null);
  const labelArtRef = useRef<LabelArtMap>(new Map());
  const artLoading = useRef(new Set<string>());
  const labelBarRef = useRef<{ id: string; mode: "move" | "start" | "end"; x: number; start: number; duration: number; patch: Partial<Label> | null } | null>(null);
  const labelBoxRef = useRef<{ id: string; x: number; y: number; offsetX: number; offsetY: number; w: number; h: number; patch: Partial<Label> | null } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const graderRef = useRef<{ key: string; composer: FrameComposer } | null>(null);
  const steadyRef = useRef<Steadier | null>(null);
  const proxyUrls = useRef<Map<string, string>>(new Map());
  const fileInput = useRef<HTMLInputElement>(null);
  const musicInput = useRef<HTMLInputElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const [history, setHistory] = useState<Project[]>([]);
  const [timelineWidth, setTimelineWidth] = useState(800);
  const [seekToken, setSeekToken] = useState(0);
  // Bumped whenever files are (re)registered, so the preview tries again instead of staying blank.
  const [filesVersion, setFilesVersion] = useState(0);
  const [missingMedia, setMissingMedia] = useState<string[]>([]);
  /** Remembered files the browser will hand back only after a click (after a restart, say). */
  const [reconnectable, setReconnectable] = useState(0);
  // Preview transport: speed, looping (the export range when one is set), and a mute that silences clip audio and music.
  const [speed, setSpeed] = useState(1);
  // Holding Space doubles the speed for as long as it is held; a tap toggles play as before.
  const [boost, setBoost] = useState(false);
  const boostRef = useRef(false);
  const playingRef = useRef(false);
  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);
  /** A Space press in flight: a short tap toggles play, a hold doubles the speed until release. */
  const spaceRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; boosted: boolean; startedPlayback: boolean } | null>(null);
  // A hold doubles the set speed, up to the 16× that browsers allow a video element.
  const rate = Math.min(MAX_PREVIEW_RATE, speed * (boost ? 2 : 1));
  const rateRef = useRef(rate);
  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);
  // Holding Control skims the cuts: the last seconds of each clip and the first of the next, skipping the middle.
  const [skim, setSkim] = useState(false);
  const skimRef = useRef<{ startedPlayback: boolean; skipped: string | null } | null>(null);
  // The frame the video element last showed: at a speed the decoder cannot keep up with, the clock would run ahead of
  // the picture and the clip would seem to jump to the next one, so the rate is eased down to what is being shown.
  const shownRef = useRef<{ mediaTime: number; at: number } | null>(null);
  const [frameMenu, setFrameMenu] = useState(false);
  // Intro: styled scene thumbnails (object URLs by clip id), the picker's settings, and where "Preview intro" stops.
  const [thumbs, setThumbs] = useState<Map<string, string>>(() => new Map());
  const [introCount, setIntroCount] = useState(6);
  const [introScan, setIntroScan] = useState(true);
  // Drag-and-drop reordering of intro scenes: which scene is being dragged and where it would drop.
  const [sceneDrag, setSceneDrag] = useState<{ id: string; overId: string | null; after: boolean } | null>(null);
  // Intro scenes shown as a list (with details) or a compact grid of thumbnails; remembered per browser.
  const [introSceneView, setIntroSceneView] = useState<"list" | "grid">(() => {
    try {
      return localStorage.getItem("bench:introSceneView") === "grid" ? "grid" : "list";
    } catch {
      return "list";
    }
  });
  const stopAtRef = useRef<number | null>(null);
  const fxScratchRef = useRef<{ a: OffscreenCanvas; b: OffscreenCanvas; w: number; h: number } | null>(null);
  const projectRef = useRef<Project | null>(null);
  const [fsTimeline, setFsTimeline] = useState(true);
  const fsTimelineRef = useRef(true);
  useEffect(() => {
    fsTimelineRef.current = fsTimeline;
  }, [fsTimeline]);
  const [localFonts, setLocalFonts] = useState<string[] | null>(null);
  const listLocalFonts = async () => {
    const q = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts;
    if (!q) return setError("This browser can't list installed fonts (Chrome and Edge can). Type a family name instead.");
    try {
      const fonts = await q.call(window);
      setLocalFonts([...new Set(fonts.map((f) => f.family))].sort((a, b) => a.localeCompare(b)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const [loop, setLoop] = useState(false);
  // "Frames for an LLM": grab stills across the video — a few per clip, or one every so many minutes.
  const [llmMode, setLlmMode] = useState<"clip" | "interval">("clip");
  const [llmPerClip, setLlmPerClip] = useState(3);
  const [llmIntervalMin, setLlmIntervalMin] = useState(5);
  // Short mode: the short being worked on, the export's extra file, the phone ghost and the loop's seam.
  const [currentShort, setCurrentShort] = useState<string | null>(null);
  const [withoutMusic, setWithoutMusic] = useState(false);
  const [ghost, setGhost] = useState(true);
  const [seam, setSeam] = useState<SeamState | null>(null);
  // The window on the frame: the whole-picture view with the window drawn over it, a drag in progress, the key actions.
  const [windowView, setWindowView] = useState(false);
  const [snapBeats, setSnapBeats] = useState(true);
  // Steps: a key every so many seconds across the short, and a thumbnail per step (cached by recording and instant).
  const [stepSeconds, setStepSeconds] = useState(1);
  const stepThumbs = useRef(new Map<string, string>());
  const [stepThumbVersion, setStepThumbVersion] = useState(0);
  const [dragKey, setDragKey] = useState<ReframeKey | null>(null);
  const windowDragRef = useRef<{ startX: number; startY: number; key: ReframeKey; clipId: string; moved: boolean } | null>(null);
  const windowOverlayRef = useRef<HTMLDivElement>(null);
  const windowActionsRef = useRef<{ keyHere: () => void; removeKey: () => void; jumpKey: (dir: -1 | 1) => void }>({ keyHere: () => undefined, removeKey: () => undefined, jumpKey: () => undefined });
  const shortActionsRef = useRef<{ markIn: () => void; markOut: () => void; newAt: () => void; nudge: (end: "from" | "to", delta: number) => void }>({ markIn: () => undefined, markOut: () => undefined, newAt: () => undefined, nudge: () => undefined });
  /** The short being worked on, for handlers that run outside a render (a drop, a picker). */
  const activeShortRef = useRef<Short | null>(null);
  /** Each decoded song's waveform peaks (waveform.ts), by media id, for the timeline lane and the song strip. */
  const [songPeaks, setSongPeaks] = useState<Record<string, Float32Array>>({});
  const [previewMuted, setPreviewMuted] = useState(false);
  const loopRef = useRef(false);
  const previewMutedRef = useRef(false);
  useEffect(() => {
    loopRef.current = loop;
    previewMutedRef.current = previewMuted;
  }, [loop, previewMuted]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const musicBuffers = useRef<Map<string, AudioBuffer>>(new Map());
  const musicNodes = useRef<Map<string, { src: AudioBufferSourceNode; gain: GainNode }>>(new Map());
  const playheadRef = useRef(0);
  const previewRef = useRef(DEFAULT_PREVIEW_HEIGHT);
  // Second, silent video element for the clip on the other side of a transition.
  const altRef = useRef<HTMLVideoElement>(null);
  const scratchRef = useRef<{ a: OffscreenCanvas; b: OffscreenCanvas; s: OffscreenCanvas; w: number; h: number } | null>(null);
  const pendingUrls = useRef<Set<string>>(new Set());
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<{ w: number; h: number } | null>(null);
  /** Height of the lane column's horizontal scrollbar (0 with overlay scrollbars); the label column leaves that room. */
  const [scrollbarH, setScrollbarH] = useState(0);
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) setStage({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The editor fills the viewport below whatever sits above it (the site header and the page title); the row
  // split and the timeline share that height.
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const set = () => el.style.setProperty("--editor-top", `${Math.round(el.getBoundingClientRect().top + window.scrollY + 16)}px`);
    set();
    window.addEventListener("resize", set);
    return () => window.removeEventListener("resize", set);
  }, [focus]);
  const cubeInput = useRef<HTMLInputElement>(null);
  // DJI's own LUT file, fetched the first time a clip asks for it; both file-based conversions derive from it.
  const [fileLuts, setFileLuts] = useState<Partial<Record<FileLutKind, Lut3D>> | null>(null);
  // …or as soon as the Colour tab is open, whose look strip shows the frame through the file-based looks.
  const needsFileLut = tab === "colour" || project.clips.some((c) => isFileLutKind(c.grade.lut));
  const frameVideo = useCallback(() => videoRef.current, []);
  useEffect(() => {
    if (!needsFileLut || fileLuts) return;
    let active = true;
    fetchOfficialLut()
      .then((base) => {
        if (active) setFileLuts(Object.fromEntries(FILE_LUT_KINDS.map((kind) => [kind, deriveLut(base, kind)])));
      })
      .catch((e: Error) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [needsFileLut, fileLuts]);
  const customLut = useMemo(() => {
    try {
      return project.customLut ? parseCube(project.customLut.cube) : null;
    } catch {
      return null;
    }
  }, [project.customLut]);
  const loadCube = async (file: File, clipId: string) => {
    const cube = await file.text();
    try {
      const parsed = parseCube(cube);
      if (![17, 33, 65].includes(parsed.size)) throw new Error("size");
    } catch {
      return setError(`${file.name} is not a 3D .cube LUT this tool can read (17, 33 or 65 points).`);
    }
    setProject((p) => ({ ...p, customLut: { name: file.name, cube }, clips: p.clips.map((c) => (c.id === clipId ? { ...c, grade: { ...c.grade, lut: "custom" } } : c)) }));
    setStatus(`Loaded ${file.name}`);
  };
  // Clear-project dialog: forgetting is always in the browser only; deleting our own files from the folder is opt-in.
  const [clearOpen, setClearOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // Stops: the scan lives on the project; which ones the user unticked lives here, keyed to that scan.
  const [stopDefaults, setStopDefaults] = useState({ minSeconds: DEFAULT_STOPS.minSeconds, margin: DEFAULT_STOPS.margin });
  // The song library (Audio tab): the song whose placements light up on the lanes, and the one being listened to on its own.
  const [hoverSong, setHoverSong] = useState<string | null>(null);
  // Sound regions: the selected one (its settings in the Audio tab; Delete removes it) and a drag on the Sound lane.
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const regionDragRef = useRef<SpanDrag | null>(null);
  // Zooms: the selected one (its settings in the Crop tab; Delete removes it), a drag on the Zoom lane, "Pick the area" and the box being dragged on the picture.
  const [selectedZoom, setSelectedZoom] = useState<string | null>(null);
  const zoomDragRef = useRef<SpanDrag | null>(null);
  const [pickArea, setPickArea] = useState(true);
  const [dragZoom, setDragZoom] = useState<{ cx: number; cy: number; zoom: number } | null>(null);
  const zoomBoxRef = useRef<{ id: string; startX: number; startY: number; cx: number; cy: number; zoom: number; moved: boolean } | null>(null);
  const zoomActionsRef = useRef<{ addAtPlayhead: () => void }>({ addAtPlayhead: () => undefined });
  const [auditioning, setAuditioning] = useState<string | null>(null);
  const auditionRef = useRef<{ id: string; src: AudioBufferSourceNode; gain: GainNode } | null>(null);
  /** A landscape music track being dragged along its lane. */
  const musicMoveRef = useRef<{ id: string; start0: number; start: number; startX: number; moved: boolean; pointerId: number } | null>(null);
  // Progress notifications while the tab is hidden (and one when a job finishes); remembered per browser.
  const [notify, setNotify] = useState(true);
  const [notifyPermission, setNotifyPermission] = useState<NotificationPermission | "unsupported">("default");
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const v = localStorage.getItem(NOTIFY_KEY);
        if (v === "0") setNotify(false);
      } catch {
        /* storage unavailable */
      }
      setNotifyPermission("Notification" in window ? Notification.permission : "unsupported");
    });
  }, []);
  const setNotifySetting = (on: boolean) => {
    setNotify(on);
    try {
      localStorage.setItem(NOTIFY_KEY, on ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
    if (on && "Notification" in window && Notification.permission === "default") void Notification.requestPermission().then((perm) => setNotifyPermission(perm));
  };
  const notifyAt = useRef(0);
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const v = localStorage.getItem(SECTIONS_KEY);
        if (v) setOpenSections(JSON.parse(v) as Record<string, boolean>);
      } catch {
        /* storage unavailable or unreadable */
      }
    });
  }, []);
  const toggleSection = (id: string) =>
    setOpenSections((o) => {
      const next = { ...o, [id]: !o[id] };
      try {
        localStorage.setItem(SECTIONS_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  // Battery state, where the browser tells (Chrome does): a long export on battery deserves a word.
  useEffect(() => {
    type Battery = EventTarget & { charging: boolean };
    const nav = navigator as Navigator & { getBattery?: () => Promise<Battery> };
    if (!nav.getBattery) return;
    let battery: Battery | null = null;
    const update = () => setOnBattery(battery ? !battery.charging : null);
    let active = true;
    nav
      .getBattery()
      .then((b) => {
        if (!active) return;
        battery = b;
        b.addEventListener("chargingchange", update);
        update();
      })
      .catch(() => {});
    return () => {
      active = false;
      battery?.removeEventListener("chargingchange", update);
    };
  }, []);
  /** Every ten seconds while the tab is hidden, and on a phase change, replace the progress notification. */
  const maybeNotify = (title: string, p: ExportProgress) => {
    if (!notify || document.visibilityState === "visible") return;
    const now = p.startedAt + p.elapsedMs + p.pausedMs;
    if (now - notifyAt.current < 10000) return;
    notifyAt.current = now;
    notifyProgress(title, p);
  };
  /** The job is over: say so once, however the tab stands. */
  const notifyDone = (title: string, body: string, p?: ExportProgress) => {
    if (!notify || !p) return;
    notifyProgress(title, p, { body });
  };
  // Rendered preview: the real export at a small size on a chosen stretch, played in the preview box.
  const [previewOpts, setPreviewOpts] = useState<{ height: number; scope: "all" | "range" | "intro" | "around"; proxies: boolean }>({ height: 360, scope: "around", proxies: true });
  const [rendered, setRendered] = useState<{ url: string; width: number; height: number; from: number; to: number; proxies: boolean; bytes: number; ms: number } | null>(null);
  const renderedVideoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => () => {
    if (rendered) URL.revokeObjectURL(rendered.url);
  }, [rendered]);
  const [skippedStops, setSkippedStops] = useState<{ scannedAt: number; keys: string[] }>({ scannedAt: 0, keys: [] });
  const [clearFiles, setClearFiles] = useState(false);
  const [clearProxies, setClearProxies] = useState(false);
  const keepButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!clearOpen) return;
    keepButtonRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setClearOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clearOpen]);
  useEffect(() => {
    if (!shortcutsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShortcutsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcutsOpen]);
  const clearProject = async () => {
    setPlaying(false);
    store.cancelAutosave();
    const notes: string[] = [];
    if (folder && clearFiles) {
      const removed = await store.removeProjectFiles();
      if (removed.length) notes.push(`deleted ${removed.join(" and ")}`);
    }
    if (folder && clearProxies && (await store.removeProxies())) notes.push(`deleted ${PROXY_DIR}/`);
    await store.forget(project.id);
    for (const url of proxyUrls.current.values()) URL.revokeObjectURL(url);
    proxyUrls.current.clear();
    pendingUrls.current.clear();
    musicBuffers.current.clear();
    stopAudition();
    if (altRef.current) {
      altRef.current.removeAttribute("src");
      delete altRef.current.dataset.src;
    }
    setProjectState(newProject());
    setHistory([]);
    setFolder(null);
    setSelected(null);
    setSelectedMusic(null);
    setSelectedTitle(null);
    setSelectedTransition(null);
    setLogo(null);
    setSelectedLabel(null);
    setLabelDrag(null);
    setLabelPaste(null);
    setPlayhead(0);
    setError(null);
    setClearOpen(false);
    setClearFiles(false);
    setClearProxies(false);
    setStatus(`Project cleared${notes.length ? " — " + notes.join(", ") : ""}. Your recordings were not touched.`);
  };
  const selectedTransitionRef = useRef<string | null>(null);
  useEffect(() => {
    selectedTransitionRef.current = selectedTransition;
  }, [selectedTransition]);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFullscreen = () => {
    const el = previewBoxRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void el.requestFullscreen().catch(() => undefined);
  };

  const duration = timelineDuration(project);
  const placed = useMemo(() => placeClips(project.clips), [project.clips]);
  const windows = useMemo(() => transitionWindows(placed, project.media), [placed, project.media]);
  const selectedWindow = useMemo(() => windows.find((w) => w.incoming.id === selectedTransition) ?? null, [windows, selectedTransition]);
  const titleLaneOf = useMemo(() => titleLanes([...project.titles, ...(project.labels ?? [])]), [project.titles, project.labels]);
  /* ------------------------------------------------------------ Short mode: the shorts on this timeline */
  const shorts = useMemo(() => project.shorts ?? [], [project.shorts]);
  const shortMode = project.mode === "short";
  const activeShort = useMemo(() => shorts.find((x) => x.id === currentShort) ?? (shortMode ? (shorts[0] ?? null) : null), [shorts, currentShort, shortMode]);
  const shortIndex = activeShort ? shorts.indexOf(activeShort) + 1 : 0;
  useEffect(() => {
    activeShortRef.current = shortMode ? activeShort : null;
  });
  /** The music the timeline plays as this mode hears it: in Short mode the short's own tracks placed at the short, else the landscape lanes. */
  const timelineMusic = useMemo(() => (shortMode && activeShort ? placeShortMusic(activeShort, project.media) : project.music), [shortMode, activeShort, project.music, project.media]);
  /** Where that music is cut: the short's end in Short mode, the video's otherwise. */
  const musicEnd = shortMode && activeShort ? activeShort.to : duration;
  /** What the preview shows and a saved frame renders: the short's titles alone in Short mode, the landscape edit's otherwise. */
  const view = useMemo(() => viewFor(project, shortMode ? activeShort : null), [project, shortMode, activeShort]);
  /** What the landscape export renders: never a short's titles. */
  const landscape = useMemo(() => viewFor(project, null), [project]);
  // What the preview draws: the view, with a label that is being dragged where the drag has it.
  const drawnView = useMemo(() => (labelDrag && view.labels ? { ...view, labels: view.labels.map((l) => (l.id === labelDrag.id ? { ...l, ...labelDrag.patch } : l)) } : view), [view, labelDrag]);
  /** The frame the preview composes: the phone's in Short mode, else the export's. */
  const previewFrame = shortMode ? "9:16" : project.export.frame;
  const framedPreview = framed(previewFrame);
  /** The whole-picture view: the clip's own picture with the frame's window drawn over it, to place by hand. */
  /* Zooms (Zoom in project.ts): the selected one and, while Pick the area is on and the playhead is inside it, the one whose box the preview shows over the whole picture. */
  // Zooms are stored tied to their clip; resolve to absolute timeline spans for the lane, the preview punch and the Crop list.
  const zooms = useMemo(() => resolveZooms(project.zooms, placed), [project.zooms, placed]);
  const currentZoom = selectedZoom ? zooms.find((z) => z.id === selectedZoom) : undefined;
  const pickingZoom = !shortMode && pickArea && currentZoom && playhead >= currentZoom.from - 1e-6 && playhead <= currentZoom.to + 1e-6 ? currentZoom : null;
  const pickingZoomRef = useRef(pickingZoom);
  useEffect(() => {
    pickingZoomRef.current = pickingZoom;
  }, [pickingZoom]);
  const pictureView = (windowView && framedPreview) || !!pickingZoom;
  const spans = useMemo(() => planExport(landscape), [landscape]);
  const range = useMemo(() => exportRange(project), [project]);
  const rangeRef = useRef<{ from: number; to: number } | null>(null);
  useEffect(() => {
    rangeRef.current = range;
  }, [range]);
  /** The span the Loop button repeats: the short in Short mode, else the export range, else everything. */
  const loopSpan = useMemo(() => (shortMode && activeShort ? { from: activeShort.from, to: activeShort.to } : range), [shortMode, activeShort, range]);
  const loopSpanRef = useRef<{ from: number; to: number } | null>(null);
  useEffect(() => {
    loopSpanRef.current = loopSpan;
  }, [loopSpan]);
  const setRange = (r: { from: number; to: number } | null) => setProject((p) => ({ ...p, export: { ...p.export, range: r } }));
  const setTags = (patch: Partial<ExportTags>) => setProject((p) => ({ ...p, export: { ...p.export, tags: { ...p.export.tags, ...patch } } }));
  const setShorts = (fn: (list: Short[]) => Short[]) => setProject((p) => ({ ...p, shorts: fn(p.shorts ?? []) }));
  const updateShort = (id: string, patch: Partial<Short>) => setShorts((l) => l.map((x) => (x.id === id ? clampShort({ ...x, ...patch }, durationRef.current) : x)));
  // The active short's own framing: `null` clears it back to the project default; a patch builds a fit layout (the zoomed-out, bar-able kind).
  const setShortLayout = (patch: Partial<Layout> | null) => {
    if (!activeShort) return;
    if (patch === null) return updateShort(activeShort.id, { layout: null });
    const base: Layout = activeShort.layout ?? { kind: "fit", scale: 1, background: "blur" };
    updateShort(activeShort.id, { layout: { ...base, kind: "fit", ...patch } });
  };
  /** Which slice of the wide clip the vertical short shows: move its reframe window to the left (0), centre (0.5) or right (1) edge, as one static key per clip the short spans, keeping any zoom/height already set. */
  const setShortSide = (cx: number) => {
    if (!activeShort) return;
    const spanning = placeClips(project.clips).filter((c) => c.start < activeShort.to && c.end > activeShort.from);
    if (!spanning.length) return;
    const map = { ...(activeShort.reframe ?? {}) };
    for (const c of spanning) {
      const prev = (activeShort.reframe?.[c.id] ?? [])[0];
      map[c.id] = [{ t: prev?.t ?? c.in, cx, cy: prev?.cy ?? 0.5, zoom: prev?.zoom ?? 1 }];
    }
    updateShort(activeShort.id, { reframe: map });
  };
  /** A new short, in Short mode, selected: from the playhead for the default length unless both ends are given. */
  const addShortAt = (from: number, to?: number, name?: string): Short => {
    const end = to ?? from + DEFAULT_SHORT_SECONDS;
    // A new short defaults to the sound the landscape already plays under its span; only if there is none does it carry the previous short's song on.
    const music = musicForNewShortAt(from, end, false, projectRef.current?.music ?? [], projectRef.current?.shorts ?? [], projectRef.current?.media ?? {});
    const made = clampShort({ ...newShort(from, end, (projectRef.current?.shorts?.length ?? 0) + 1, name), music }, durationRef.current);
    setProject((p) => ({ ...p, mode: "short", shorts: [...(p.shorts ?? []), made] }));
    setCurrentShort(made.id);
    setTab("shorts");
    return made;
  };
  /** Work on a short: Short mode, the Shorts tab, and (for a click) the playhead at its start. */
  const selectShort = (id: string, jump = true) => {
    const x = (projectRef.current?.shorts ?? []).find((y) => y.id === id);
    if (!x) return;
    setCurrentShort(id);
    setProject((p) => (p.mode === "short" ? p : { ...p, mode: "short" }));
    if (jump) {
      stepTo(x.from);
      fitTimelineToShort(x.from, x.to);
    }
  };
  /** A short goes with its titles; the footage stays. */
  const removeShort = (id: string) => {
    setProject((p) => ({ ...p, shorts: (p.shorts ?? []).filter((x) => x.id !== id), titles: p.titles.filter((t) => t.short !== id) }));
    if (currentShort === id) setCurrentShort(null);
  };
  const duplicateShort = (id: string) => {
    setProject((p) => {
      const list = p.shorts ?? [];
      const i = list.findIndex((x) => x.id === id);
      if (i < 0) return p;
      const copy: Short = { ...list[i], id: newId(), name: `${list[i].name} copy`, exported: null, music: (list[i].music ?? []).map((m) => ({ ...m, id: newId() })) };
      const titles = p.titles.filter((t) => t.short === id).map((t) => ({ ...t, id: newId(), short: copy.id }));
      return { ...p, shorts: [...list.slice(0, i + 1), copy, ...list.slice(i + 1)], titles: [...p.titles, ...titles] };
    });
  };
  const moveShort = (id: string, dir: -1 | 1) =>
    setShorts((l) => {
      const i = l.findIndex((x) => x.id === id), j = i + dir;
      if (i < 0 || j < 0 || j >= l.length) return l;
      const next = [...l];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  /** Landscape or Short: Short mode with no short yet starts one at the playhead. */
  const setMode = (mode: EditorMode) => {
    if (mode === "short" && !(projectRef.current?.shorts ?? []).length) {
      addShortAt(playheadRef.current);
      return;
    }
    setProject((p) => ({ ...p, mode }));
    if (mode === "short") setTab("shorts");
    else if (tab === "shorts") setTab("trim");
  };
  const shortLength = (seconds: number) => {
    if (!activeShort) return;
    updateShort(activeShort.id, { to: activeShort.from + seconds });
  };
  const shortActions = {
    markIn: () => {
      const t = playheadRef.current, x = activeShort;
      if (!x || !shortMode) addShortAt(t);
      else updateShort(x.id, { from: Math.min(t, x.to - MIN_SHORT_SECONDS) });
    },
    markOut: () => {
      const t = playheadRef.current, x = activeShort;
      if (!x || !shortMode) addShortAt(Math.max(0, t - DEFAULT_SHORT_SECONDS), Math.max(MIN_SHORT_SECONDS, t));
      else updateShort(x.id, { to: Math.max(t, x.from + MIN_SHORT_SECONDS) });
    },
    newAt: () => void addShortAt(playheadRef.current),
    nudge: (end: "from" | "to", delta: number) => {
      const x = activeShort;
      if (!x || !shortMode) return;
      updateShort(x.id, end === "from" ? { from: Math.min(x.to - MIN_SHORT_SECONDS, x.from + delta) } : { to: Math.max(x.from + MIN_SHORT_SECONDS, x.to + delta) });
    },
  };
  useEffect(() => {
    shortActionsRef.current = shortActions;
  });
  const fingerprint = useMemo(() => exportFingerprint(project), [project]);
  /** Everything the sound mix depends on; a measurement is current while this is unchanged. */
  const audioKey = useMemo(
    () =>
      JSON.stringify({
        c: placed.map((c) => [c.media, c.in, c.out, c.gainDb, c.muted, c.speed ?? 1]),
        m: project.music.map((m) => [m.media, m.lane, m.start, m.in, m.out, m.gainDb, m.muted, m.fadeIn, m.fadeOut, m.keyframes]),
        r: range,
      }),
    [placed, project.music, range],
  );
  const levels = soundLevels(project);
  const soundSt = useMemo(() => soundState(project), [project]);
  const matchGain = loudness && loudness.result.integrated !== null ? gainToReach(loudness.result.integrated, loudness.result.peakDb) : 0;
  const fixGain = fixFile && fixFile.loudness.integrated !== null ? gainToReach(fixFile.loudness.integrated, fixFile.loudness.peakDb, fixTarget) : 0;

  /** Progress for the small jobs, at most four times a second. */
  const tick = (fraction: number, message?: string) => {
    const now = performance.now();
    if (now - progressAt.current < 250 && fraction < 1) return;
    progressAt.current = now;
    setJob((j) => (j ? { ...j, fraction: Math.max(0, Math.min(1, fraction)), message } : j));
  };
  const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
  /** Runs the export's sound mix over the export range and measures it. */
  const measureMix = async () => {
    if (!placed.length || job) return;
    const abort = new AbortController();
    const from = range?.from ?? 0, to = range?.to ?? duration;
    setJob({ kind: "loudness", label: "Measuring the mix", fraction: 0, abort });
    setError(null);
    try {
      const result = await measureLoudness({ project, getFile: (id) => store.getFile(id), sampleRate: 48000, from, to, signal: abort.signal, onProgress: (done, total) => tick(done / Math.max(1e-6, total), fmtTime(done)) });
      setLoudness({ fingerprint: audioKey, result });
    } catch (e) {
      if (!isAbort(e)) setError(e instanceof Error ? e.message : "The mix could not be measured.");
    } finally {
      setJob(null);
    }
  };
  /** Raises or lowers every clip and track together so the mix lands at YouTube's level, as far as the peaks allow. */
  const matchLevel = () => {
    if (!loudness || loudness.result.integrated === null) return;
    const g = gainToReach(loudness.result.integrated, loudness.result.peakDb);
    if (Math.abs(g) < 0.05) return;
    const r1 = (v: number) => Math.round(v * 10) / 10;
    setProject((p) => ({
      ...p,
      clips: p.clips.map((c) => (c.muted || c.gainDb <= -60 ? c : { ...c, gainDb: r1(c.gainDb + g) })),
      music: p.music.map((m) => (m.muted || m.gainDb <= -60 ? m : { ...m, gainDb: r1(m.gainDb + g), keyframes: m.keyframes.map((k) => ({ ...k, db: r1(k.db + g) })) })),
    }));
    setLoudness((l) => (l && l.result.integrated !== null ? { fingerprint: "", predicted: true, result: { ...l.result, integrated: l.result.integrated + g, peakDb: l.result.peakDb + g } } : l));
  };
  const loadFixFile = async (file: File) => {
    if (job) return;
    const abort = new AbortController();
    setJob({ kind: "loudness", label: `Measuring ${file.name}`, fraction: 0, abort });
    setFixed(null);
    setError(null);
    try {
      const result = await measureFile(file, { signal: abort.signal, onProgress: (done, total) => tick(done / Math.max(1e-6, total), fmtTime(done)) });
      setFixFile({ file, loudness: result });
    } catch (e) {
      if (!isAbort(e)) setError(`${file.name}: ${e instanceof Error ? e.message : "could not be read."}`);
    } finally {
      setJob(null);
    }
  };
  /** Writes a copy of the opened file with its sound at the target level into the project folder. */
  const runFix = async () => {
    if (!fixFile || fixFile.loudness.integrated === null || job) return;
    if (!store.hasFolder) return setError("Pick a project folder first — the fixed copy is written there.");
    const gainDb = gainToReach(fixFile.loudness.integrated, fixFile.loudness.peakDb, fixTarget);
    const name = `${fixFile.file.name.replace(/\.(mp4|mov|m4v)$/i, "")}-${fixTarget === YOUTUBE_LUFS ? "youtube-level" : `${Math.abs(fixTarget)}lufs`}.mp4`;
    const abort = new AbortController();
    setJob({ kind: "fix", label: `Writing ${name}`, fraction: 0, abort });
    setError(null);
    try {
      const { writable } = await store.createWritable(name);
      const result = await fixLevel({
        file: fixFile.file,
        writable: writable as unknown as WritableStream<import("mediabunny").StreamTargetChunk>,
        gainDb,
        audioBitrateKbps: project.export.audioBitrateKbps,
        signal: abort.signal,
        onProgress: (stage, fraction) => tick(stage === "video" ? fraction * 0.6 : stage === "audio" ? 0.6 + fraction * 0.35 : 0.95 + fraction * 0.05, stage === "video" ? "copying the picture" : stage === "audio" ? "re-levelling the sound" : "closing the file"),
      });
      setFixed({ name, bytes: result.bytes, gainDb });
      setFilesVersion((v) => v + 1);
    } catch (e) {
      if (!isAbort(e)) setError(e instanceof Error ? e.message : "The fixed copy could not be written.");
    } finally {
      setJob(null);
    }
  };
  // A stopped export's finished parts, found in the project folder: what the Export tab offers to resume.
  const [resumable, setResumable] = useState<{ manifest: ExportManifest; folder: string; bytes: number; largest: number } | null>(null);
  const loadResumable = useCallback(async () => {
    if (!store.hasFolder) return setResumable(null);
    for (const folder of await store.subFolders()) {
      if (!folder.endsWith(".parts")) continue;
      const text = await store.readText("resume.json", folder);
      if (!text) continue;
      try {
        const manifest = JSON.parse(text) as ExportManifest;
        if (manifest.version !== 1 || !Array.isArray(manifest.parts)) continue;
        let bytes = 0, largest = 0;
        for (const part of manifest.parts) {
          if (part.consumed) continue;
          const size = (await store.fileIn(part.file, folder))?.size ?? 0;
          bytes += size;
          largest = Math.max(largest, size);
        }
        setResumable({ manifest, folder, bytes, largest });
        return;
      } catch {
        /* not a manifest */
      }
    }
    setResumable(null);
  }, [store]);
  useEffect(() => {
    if (!folder) return;
    let active = true;
    queueMicrotask(() => {
      if (active) void loadResumable();
    });
    return () => {
      active = false;
    };
  }, [folder, loadResumable]);
  const discardParts = async () => {
    if (!resumable) return;
    if (!window.confirm(`Remove the ${resumable.manifest.parts.length} kept part${resumable.manifest.parts.length === 1 ? "" : "s"} (${fmtBytes(resumable.bytes)})? A later export starts from the beginning.`)) return;
    await store.remove(null, resumable.folder);
    // The export's own file is written only at the join, so an export that never got there left it empty.
    const target = await store.fileIn(resumable.manifest.name);
    if (target && target.size === 0) await store.remove(resumable.manifest.name).catch(() => undefined);
    setResumable(null);
    setFilesVersion((v) => v + 1);
  };
  /* ------------------------------------------------------------ export set-up: name, estimate, pre-flight, files */
  const firstMedia = project.media[project.clips[0]?.media ?? ""];
  const { width: outW, height: outH } = outputSize(firstMedia?.width || 7680, firstMedia?.height || 4320, project.export);
  const frameChosen = project.export.frame ?? "source";
  const sizeLabel = frameChosen !== "source" ? `${outW}x${outH}` : outH >= 4320 ? "8K" : outH >= 2160 ? "4K" : `${outH}p`;
  /** "1080×1920" for a resolution choice in the chosen frame, for the Picture section's options. */
  const sizeFor = (resolution: "source" | number) => (firstMedia?.width && firstMedia.height ? sizeText(outputSize(firstMedia.width, firstMedia.height, { resolution, frame: project.export.frame })) : null);
  const autoName = `${project.name.replace(/[^\w-]+/g, "-")}-${sizeLabel}${range ? `-${Math.round(range.from)}s-${Math.round(range.to)}s` : ""}.mp4`;
  const fileName = exportName === null ? autoName : /\.mp4$/i.test(exportName) ? exportName : `${exportName}.mp4`;
  const speedProfile = `${firstMedia?.height ?? 0}>${outH}:${project.export.codec}:${project.export.preset}`;
  // Which encoders exist at the output size (the header's warning is about 8K; a 1080p export may well have H.264).
  const [outSupport, setOutSupport] = useState<{ hevc: boolean; avc: boolean; w: number; h: number } | null>(null);
  useEffect(() => {
    let active = true;
    encoderSupport(outW, outH)
      .then((sup) => active && setOutSupport({ ...sup, w: outW, h: outH }))
      .catch(() => active && setOutSupport({ hevc: false, avc: false, w: outW, h: outH }));
    return () => {
      active = false;
    };
  }, [outW, outH]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) setPriors(loadPriors(speedProfile, `${outH}p ${project.export.codec.toUpperCase()}`));
    });
    return () => {
      active = false;
    };
  }, [speedProfile, outH, project.export.codec, done]);
  const fps = firstMedia?.fps || 30;
  const guess = defaultSpeeds((firstMedia?.width ?? outW) * (firstMedia?.height ?? outH), outW * outH);
  const estimate = useMemo(() => estimateExport(landscape, spans, (priors?.encode ?? guess.encode) * fps, 0.4, priors?.closeBytesPerS ?? guess.closeBytesPerS), [landscape, spans, priors, fps, guess.encode, guess.closeBytesPerS]);
  const estimateBasis = priors?.label ? `speed of ${priors.label}` : "a first guess; your first export teaches it";
  const resumableView: ResumableView | null = resumable
    ? (() => {
        const live = resumable.manifest.parts.filter((p) => !p.consumed);
        const consumed = resumable.manifest.parts.filter((p) => p.consumed);
        return { name: resumable.manifest.name, parts: live.length, bytes: resumable.bytes, endAt: live.length ? Math.max(...live.map((p) => p.end)) : 0, total: resumable.manifest.total, matches: resumable.manifest.fingerprint === fingerprint, folder: resumable.folder, consumedParts: consumed.length, consumedSeconds: consumed.reduce((a, p) => a + (p.end - p.start), 0), skipped: resumable.manifest.skipped.length };
      })()
    : null;
  // Room the export wants on the drive holding the project folder: the parts, then the join on top of them. The
  // browser cannot read a drive's free space (Chrome tells every site the same figure), so it is stated, not compared.
  const roomPlan = useMemo(() => {
    if (!project.clips.length) return null;
    const seconds = range ? range.to - range.from : duration;
    const audio = audioBytesFor(project.export.audioBitrateKbps, seconds);
    const onePart = Math.min(estimate.bytes, partNeed(project.export.bitrateMbps, PART_SECONDS));
    if (resumable) {
      const live = resumable.manifest.parts.filter((p) => !p.consumed);
      const covered = live.reduce((a, p) => a + (p.end - p.start), 0);
      const rest = estimate.bytes * Math.max(0, 1 - covered / Math.max(1e-6, resumable.manifest.total));
      const all = resumable.bytes + rest;
      const mode = joinMode(all);
      return { parts: rest, join: joinNeed(mode === "remove" ? [Math.max(resumable.largest, onePart)] : [all], audio, mode, all), mode, resumable: true };
    }
    const mode = joinMode(estimate.bytes);
    return { parts: estimate.bytes, join: joinNeed(mode === "remove" ? [onePart] : [estimate.bytes], audio, mode, estimate.bytes), mode, resumable: false };
  }, [project.clips.length, project.export.audioBitrateKbps, project.export.bitrateMbps, estimate.bytes, range, duration, resumable]);
  const checks = preflight(landscape, estimate, { width: outW, height: outH }, {
    fileSystem: hasFileSystemAccess(),
    folderName: folder,
    missing: missingMedia.length,
    room: roomPlan,
    support: outSupport && outSupport.w === outW && outSupport.h === outH ? outSupport : null,
    loudness: loudness ? { integrated: loudness.result.integrated, peakDb: loudness.result.peakDb, stale: loudness.fingerprint !== audioKey, predicted: !!loudness.predicted, matchGain: Math.round(matchGain * 10) / 10 } : null,
    resumable: resumableView,
    onBattery,
    seconds: range ? range.to - range.from : duration,
    fps,
  });
  const blockers = preflightBlocks(checks).map((i) => i.title);
  /** The account of the last export, for the result card: what happened, step by step. */
  const account = useMemo(() => {
    if (!done) return null;
    const d = done;
    const looks = [...new Set(project.clips.map((c) => c.grade.lut))].filter((l) => l !== "none");
    const input: ReportInput = {
      version: pkg.version,
      at: d.at,
      browser: describeBrowser(navigator.userAgent),
      result: { kind: d.kind, name: d.name, folder: d.folder, seconds: d.seconds, bytes: d.bytes, activeMs: d.activeMs, pausedMs: d.pausedMs, estimatedMs: d.estimatedMs, codec: d.codec, width: d.width, height: d.height, bitrateMbps: d.bitrateMbps, audioKbps: d.audioKbps, parts: d.parts, resumedFrom: d.resumedFrom, joinMode: d.joinMode, skipped: d.skipped, message: d.message, keptAt: d.keptAt, keptParts: d.keptParts, space: d.space },
      steps: d.steps ?? [],
      join: d.join,
      events: d.events ?? [],
      check: d.kind !== "done" ? null : d.checking ? undefined : d.report === undefined ? (d.checkError ? { ok: false, summary: d.checkError, findings: [] } : undefined) : d.report === null ? null : { ok: d.report.ok, summary: d.report.verdict, findings: d.report.findings.map((f) => f.title) },
      settings: {
        preset: project.export.preset,
        codec: project.export.codec,
        resolution: String(project.export.resolution),
        bitrateMbps: project.export.bitrateMbps,
        audioBitrateKbps: project.export.audioBitrateKbps,
        clips: project.clips.length,
        titles: project.titles.length,
        music: project.music.length,
        looks,
        watermark: !!project.watermark.media,
        sound: project.sound ?? "footage",
        tags: Object.fromEntries(Object.entries(project.export.tags ?? {}).filter(([, v]) => typeof v === "string")) as Record<string, string>,
        range: project.export.range,
      },
    };
    return exportReport(input);
  }, [done, project]);
  const saveReport = async () => {
    if (!done || !account) return "Nothing to save";
    const name = reportFileName(done.name);
    await store.writeText(name, account);
    setFilesVersion((v) => v + 1);
    return `Saved ${name} in the project folder`;
  };
  const codecLabel = project.export.codec === "hevc" ? "HEVC" : "H.264";
  const presetLabel = { quality: "quality", balanced: "balanced", fast: "fast" }[project.export.preset];
  const pictureLine = `${frameChosen !== "source" ? `${FRAME_LABELS[frameChosen]} · ` : ""}${codecLabel} · ${outW}×${outH} · ${project.export.bitrateMbps} Mbps · ${presetLabel} encoder · smart copy ${project.export.smartCopy ? "on" : "off"}${project.export.steadyLights && project.export.steadyLights !== "off" ? " · steady lights" : ""}`;
  const soundLine = `${SOUND_LABELS[project.sound ?? "footage"]} · camera ${fmtDb(levels.camera)} · music ${fmtDb(levels.music)} · AAC ${project.export.audioBitrateKbps} kbps`;
  const tagsLine = project.export.tags.title.trim() ? `${project.export.tags.kind === "music-video" ? "Music video" : "Video"} · “${project.export.tags.title}”${project.export.tags.artist ? ` · ${project.export.tags.artist}` : ""}${project.export.tags.album ? ` · ${project.export.tags.album}` : ""}` : `${project.export.tags.kind === "music-video" ? "Music video" : "Video"} · no title yet (the project name is used)`;
  const previewScopeLabel = { around: "30 s around the playhead", intro: "the intro", range: "the export range", all: "the whole timeline" }[previewOpts.scope];
  const testLine = `${Math.min(previewOpts.height, firstMedia?.height ?? previewOpts.height)}p · ${previewScopeLabel}`;
  const checkLabel = { full: "Full scan after export", quick: "Quick check after export", off: "No check after export" }[project.export.check ?? "full"];
  const optionsLine = `${(project.export.review ?? "on") === "on" ? "Checklist before export" : "No checklist"} · ${checkLabel} · ${notify ? "notifications on" : "no notifications"} · test render ${testLine}`;
  const summaryLines = [range ? `${fmtTime(range.to - range.from)} of ${fmtTime(duration)}` : fmtTime(duration), `${outW}×${outH} ${codecLabel} ${project.export.bitrateMbps} Mbps`, `AAC ${project.export.audioBitrateKbps} kbps · ${SOUND_LABELS[project.sound ?? "footage"]}`, ...(estimate.copySeconds > 0 ? [`${fmtTime(estimate.copySeconds)} copied as is · ${fmtTime(estimate.encodeSeconds)} re-encoded`] : [])];
  const onPreflightAction = (id: string) => {
    if (id === "pick-folder") void chooseFolder();
    else if (id === "locate") void relinkFiles();
    else if (id === "use-avc") setProject((p) => ({ ...p, export: { ...p.export, codec: "avc" } }));
    else if (id === "use-hevc") setProject((p) => ({ ...p, export: { ...p.export, codec: "hevc" } }));
    else if (id === "lower-resolution") setProject((p) => ({ ...p, export: { ...p.export, resolution: 2160 } }));
    else if (id === "whole-timeline") setRange(null);
    else if (id === "apply-levels") setProject((p) => applySoundLevels(p));
    else if (id === "measure") void measureMix();
    else if (id === "match") matchLevel();
    else if (id.startsWith("set-bitrate:")) setProject((p) => ({ ...p, export: { ...p.export, bitrateMbps: Number(id.slice("set-bitrate:".length)) } }));
    else if (id.startsWith("set-audio:")) setProject((p) => ({ ...p, export: { ...p.export, audioBitrateKbps: Number(id.slice("set-audio:".length)) } }));
    else if (id === "open-range") setOpenSections((o) => ({ ...o, range: true }));
    else if (id === "open-tags") setOpenSections((o) => ({ ...o, tags: true }));
    else if (id === "resume") void runExport(resumable);
    else if (id === "discard") void discardParts();
  };
  /** The frame the engine just composed, scaled into the run view's small canvas. */
  const drawLive = (frame: OffscreenCanvas, t: number) => {
    const c = liveRef.current;
    if (!c) return;
    const w = 320, h = Math.max(1, Math.round((w * frame.height) / frame.width));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    c.getContext("2d")?.drawImage(frame, 0, 0, w, h);
    setLiveAt(t);
  };
  const logEvent = (kind: RunEvent["kind"], text: string) => setEvents((l) => [...l, { at: Date.now(), kind, text }]);
  /** The doctor runs one file at a time; "skip the rest" aborts the full scan and the quick findings stand. */
  const doctorAbort = useRef<Map<string, AbortController>>(new Map());
  const runDoctor = async (name: string, file: File, depth: DoctorDepth, onProgress: (p: DoctorProgress) => void): Promise<DoctorReport> => {
    doctorAbort.current.get(name)?.abort();
    const abort = new AbortController();
    doctorAbort.current.set(name, abort);
    try {
      return await diagnose(file, { target: "youtube", depth, signal: abort.signal, onProgress });
    } finally {
      if (doctorAbort.current.get(name) === abort) doctorAbort.current.delete(name);
    }
  };
  const cancelDoctor = (name: string) => doctorAbort.current.get(name)?.abort();
  /** Runs the doctor on a file just written (the result card) at the depth the project asks for, and keeps the report with it. */
  const checkWritten = async (name: string, depth: DoctorDepth | "off" = project.export.check ?? "full") => {
    if (depth === "off") return setDone((d) => (d && d.name === name ? { ...d, checking: null, report: null } : d));
    setDone((d) => (d && d.name === name ? { ...d, checking: { stage: "Reading the index", fraction: 0 }, checkError: undefined } : d));
    try {
      const f = await store.fileIn(name);
      if (!f) throw new Error("it is not in the project folder any more");
      const report = await runDoctor(name, f, depth, (p) => setDone((d) => (d && d.name === name ? { ...d, checking: p } : d)));
      setDone((d) => (d && d.name === name ? { ...d, checking: null, report } : d));
    } catch (e) {
      setDone((d) => (d && d.name === name ? { ...d, checking: null, checkError: e instanceof Error ? e.message : String(e) } : d));
    }
  };
  /** The fixes the editor can carry out itself; the others link to the tools that do them. */
  const canFix = (kind: FixKind) => (kind === "repair-index" || kind === "fix-level") && store.hasFolder;
  const fixFinding = async (name: string, finding: Finding, where: "done" | "files") => {
    if (!finding.fix) return;
    if (finding.fix.kind === "repair-index") {
      if (where === "done") await repairWritten(name);
      else await repairFile(name);
    } else if (finding.fix.kind === "fix-level") {
      setTab("export");
      setExportView("files");
      await fixByName(name);
    }
  };
  /**
   * Repairs a file's index in place: only the moov at the tail is rewritten, after the old one is saved beside the
   * file as a backup; the picture and sound are not read or written.
   */
  const repairIndexOf = async (name: string): Promise<{ changes: string[]; report: DoctorReport } | null> => {
    if (job) return null;
    const f = await store.fileIn(name);
    const h = await store.fileHandle(name);
    if (!f || !h) {
      setError(`${name} is not in the project folder any more.`);
      return null;
    }
    const abort = new AbortController();
    setJob({ kind: "check", label: `Repairing the index of ${name}`, fraction: 0, abort });
    setError(null);
    try {
      const plan = await planRepair(f);
      if (!plan) return null;
      if (!window.confirm(`Rewrite the index of ${name}?\n\nOnly the ${fmtBytes(plan.oldSize)} index at the end of the file changes; the picture and sound stay exactly as they are. The old index is saved first as ${name}.index.bak.\n\n${plan.changes.join("\n")}`)) return null;
      const backup = await store.createWritable(`${name}.index.bak`);
      await backup.writable.write(f.slice(plan.moovAt, plan.moovAt + plan.oldSize));
      await backup.writable.close();
      await applyRepair(h, plan);
      const after = await store.fileIn(name);
      if (!after) throw new Error("the repaired file could not be read back");
      const report = await diagnose(after, { target: "youtube", depth: "quick" });
      setStatus(`Repaired the index of ${name} — ${plan.changes.join("; ")}`);
      return { changes: plan.changes, report };
    } catch (e) {
      setError(`${name}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    } finally {
      setJob(null);
      setFilesVersion((v) => v + 1);
    }
  };
  const repairWritten = async (name: string) => {
    const r = await repairIndexOf(name);
    if (r) setDone((d) => (d && d.name === name ? { ...d, report: r.report, repaired: r.changes } : d));
  };
  const isFixedCopy = (name: string) => /-(youtube-level|\d+lufs)\.mp4$/i.test(name);
  /** The videos in the project folder that are not recordings; checks run in the background for the ones not yet checked. */
  const loadFiles = async () => {
    if (!store.hasFolder) return setFiles([]);
    setFilesLoading(true);
    try {
      const list = [...(await store.listFiles()), ...(await store.listFiles(SHORTS_FOLDER))];
      const recordings = new Set(Object.values(project.media).map((m) => m.name));
      const videos = list.filter((f) => /\.(mp4|mov|m4v)$/i.test(f.name) && !recordings.has(f.name));
      // The empty file of an export whose parts still sit beside it stopped before its join: nothing to judge in it
      // yet. (A re-export over an earlier file leaves that file whole until the join, so it is judged as usual.)
      const unfinished = new Set((await store.subFolders()).filter((d) => d.endsWith(".parts")).map((d) => `${d.slice(0, -".parts".length)}.mp4`));
      // A file that changed (a repair, a re-export) is checked again; what a repair did stays with it.
      const next: FileEntry[] = videos.map((f) => {
        const old = files.find((o) => o.name === f.name);
        const kind: FileEntry["kind"] = f.name.startsWith("preview-") ? "preview" : isFixedCopy(f.name) ? "fixed" : unfinished.has(f.name) && f.size === 0 ? "unfinished" : "export";
        if (old && old.size === f.size && old.lastModified === f.lastModified && old.kind === kind) return old;
        return { name: f.name, size: f.size, lastModified: f.lastModified, kind, repaired: old?.repaired };
      });
      setFiles(next);
      for (const f of next) if (f.kind !== "unfinished" && !f.report && !f.error && !f.checking) await checkFile(f.name);
    } finally {
      setFilesLoading(false);
    }
  };
  const checkFile = async (name: string, depth: DoctorDepth = "quick") => {
    setFiles((l) => l.map((f) => (f.name === name ? { ...f, checking: { stage: "Reading the index", fraction: 0 }, error: undefined } : f)));
    try {
      const f = await store.fileIn(name);
      if (!f) throw new Error("not in the folder any more");
      const report = await runDoctor(name, f, depth, (p) => setFiles((l) => l.map((x) => (x.name === name ? { ...x, checking: p } : x))));
      setFiles((l) => l.map((x) => (x.name === name ? { ...x, checking: null, report } : x)));
    } catch (e) {
      setFiles((l) => l.map((x) => (x.name === name ? { ...x, checking: null, error: e instanceof Error ? e.message : String(e) } : x)));
    }
  };
  const repairFile = async (name: string) => {
    const r = await repairIndexOf(name);
    if (r) setFiles((l) => l.map((x) => (x.name === name ? { ...x, report: r.report, repaired: r.changes } : x)));
  };
  const fixByName = async (name: string) => {
    const f = await store.fileIn(name);
    if (!f) return setError(`${name} is not in the project folder any more.`);
    await loadFixFile(f);
  };
  const deleteFile = async (name: string) => {
    if (!window.confirm(`Delete ${name} from the project folder? This cannot be undone.`)) return;
    await store.remove(name);
    setFiles((l) => l.filter((f) => f.name !== name));
    if (fixFile?.file.name === name) setFixFile(null);
    setFilesVersion((v) => v + 1);
  };
  useEffect(() => {
    if (tab !== "export" || exportView !== "files" || !folder) return;
    let active = true;
    queueMicrotask(() => {
      if (active) void loadFiles();
    });
    return () => {
      active = false;
    };
    // The list is reloaded when the view opens and whenever a file is written or removed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, exportView, folder, filesVersion]);
  const fixView: FixState | null = fixFile ? { name: fixFile.file.name, loudness: fixFile.loudness, target: fixTarget, gain: fixGain, setTarget: setFixTarget, run: () => void runFix(), done: fixed } : null;

  const current = selected ? project.clips.find((c) => c.id === selected) : undefined;
  const currentMusic = selectedMusic ? project.music.find((m) => m.id === selectedMusic) : undefined;
  const fades = useMemo(() => crossfades(project.music), [project.music]);

  // Every edit goes through here: history for undo, autosave to the folder.
  const setProject = useCallback(
    (update: Project | ((p: Project) => Project)) => {
      setProjectState((prev) => {
        const next = typeof update === "function" ? update(prev) : update;
        setHistory((h) => [...h.slice(-49), prev]);
        store.autosave(next);
        return next;
      });
    },
    [store],
  );
  const undo = useCallback(() => {
    setHistory((h) => {
      const prev = h[h.length - 1];
      if (prev) setProjectState(prev);
      return h.slice(0, -1);
    });
  }, []);

  // Timeline scale needs the lane width; measured, never read from the ref during render.
  useEffect(() => {
    const el = timelineRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      setTimelineWidth(Math.max(200, Math.round(entries[0].contentRect.width)));
      setScrollbarH(Math.max(0, el.offsetHeight - el.clientHeight));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    playheadRef.current = playhead;
  }, [playhead]);
  useEffect(() => {
    projectRef.current = project;
  }, [project]);
  // "Preview intro" stops at the end of the intro; any other stop forgets that.
  useEffect(() => {
    if (!playing) stopAtRef.current = null;
  }, [playing]);
  useEffect(() => {
    previewRef.current = project.preview.proxyHeight;
  }, [project.preview.proxyHeight]);
  useEffect(() => {
    durationRef.current = duration;
    fpsRef.current = Object.values(project.media).find((m) => m.fps)?.fps || 30;
  }, [duration, project.media]);

  // Music for the preview is decoded once into Web Audio buffers; export mixes from the files independently.
  const decodeMusic = useCallback(async (mediaId: string, file: File) => {
    if (musicBuffers.current.has(mediaId)) return;
    const ctx = (audioCtxRef.current ??= new AudioContext());
    try {
      const buf = await ctx.decodeAudioData(await file.arrayBuffer());
      musicBuffers.current.set(mediaId, buf);
      const peaks = peaksOf(Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i)), peakBins(buf.duration));
      setSongPeaks((prev) => ({ ...prev, [mediaId]: peaks }));
    } catch {
      /* undecodable in the browser: silent in the preview, still mixed on export */
    }
  }, []);
  const primeMusic = useCallback(
    async (p: Project) => {
      const ids = new Set<string>([...p.music, ...(p.shorts ?? []).flatMap((x) => x.music ?? [])].map((m) => m.media));
      for (const id of ids) {
        const f = await store.getFile(id);
        if (f) await decodeMusic(id, f);
      }
    },
    [store, decodeMusic],
  );
  const durationRef = useRef(0);
  const fpsRef = useRef(30);
  /** True when a key event comes from a text field, where editing keys must keep their meaning. */
  const inField = (e: KeyboardEvent) => e.target instanceof Element && !!e.target.closest("input, textarea, select");
  const togglePlay = useCallback(() => {
    void audioCtxRef.current?.resume();
    setPlaying((p) => {
      if (!p && playheadRef.current >= durationRef.current - 0.05) {
        setPlayhead(0);
        setSeekToken((x) => x + 1);
      }
      return !p;
    });
  }, []);
  /** Park the playhead at an exact time (paused), e.g. one frame on. */
  const stepTo = useCallback((t: number) => {
    grabActionsRef.current.settle();
    setPlaying(false);
    setPlayhead(Math.max(0, Math.min(durationRef.current, t)));
    setSeekToken((x) => x + 1);
  }, []);
  /** Move the playhead without touching playback: a trim while playing carries on from the new place. */
  const seekTo = useCallback((t: number) => {
    setPlayhead(Math.max(0, Math.min(durationRef.current, t)));
    setSeekToken((x) => x + 1);
  }, []);
  /**
   * Space, held: double the preview speed (whatever it is set to) until the key is released. Held while paused, the
   * preview plays at double speed for the hold and parks again. These live outside the key effect so a re-render
   * mid-hold cannot cancel it.
   */
  const beginHold = useCallback(() => {
    const h = spaceRef.current;
    if (!h || h.boosted) return;
    h.boosted = true;
    boostRef.current = true;
    setBoost(true);
    if (!playingRef.current) {
      h.startedPlayback = true;
      togglePlay();
    }
  }, [togglePlay]);
  /** Space released (or the window lost): end a hold, or treat a short press as a play/pause tap. */
  const endHold = useCallback(
    (released: boolean) => {
      const h = spaceRef.current;
      if (!h) return;
      spaceRef.current = null;
      if (h.timer) clearTimeout(h.timer);
      if (h.boosted) {
        boostRef.current = false;
        setBoost(false);
        if (h.startedPlayback) setPlaying(false);
      } else if (released) togglePlay();
    },
    [togglePlay],
  );
  useEffect(() => () => endHold(false), [endHold]);
  /** Control, held: skim the cuts until released; held while paused, the preview plays for the hold and parks again. */
  const beginSkim = useCallback(() => {
    if (skimRef.current) return;
    skimRef.current = { startedPlayback: !playingRef.current, skipped: null };
    setSkim(true);
    if (!playingRef.current) togglePlay();
  }, [togglePlay]);
  const endSkim = useCallback(() => {
    const k = skimRef.current;
    if (!k) return;
    skimRef.current = null;
    setSkim(false);
    if (k.startedPlayback) setPlaying(false);
  }, []);
  useEffect(() => () => endSkim(), [endSkim]);

  // Preview URL for a media id: the proxy if there is one, else the original — created on first use.
  const previewUrlFor = useCallback(
    (id: string): string | undefined => {
      const url = proxyUrls.current.get(id);
      if (url || pendingUrls.current.has(id)) return url;
      pendingUrls.current.add(id);
      void store.getFile(id).then((f) => {
        if (f && !proxyUrls.current.has(id)) proxyUrls.current.set(id, URL.createObjectURL(f));
        pendingUrls.current.delete(id);
      });
      return undefined;
    },
    [store],
  );

  const loadProxies = useCallback(
    async (p: Project) => {
      // Proxies from another size setting (or the silent ones older versions made) are stale: preview the originals until they are rebuilt.
      const stale: string[] = [];
      for (const [id, px] of Object.entries(p.proxies)) {
        if (!px.ready || !px.file || proxyUrls.current.has(id)) continue;
        if (!px.file.includes(`.proxy${p.preview.proxyHeight}.`)) {
          stale.push(id);
          continue;
        }
        const f = await store.proxyFile(px.file);
        if (f) proxyUrls.current.set(id, URL.createObjectURL(f));
      }
      // Load-time housekeeping: no undo entry, and the flags are recomputed on every load anyway.
      if (stale.length) setProjectState((q) => ({ ...q, proxies: Object.fromEntries(Object.entries(q.proxies).map(([id, px]) => [id, stale.includes(id) ? { ready: false } : px])) }));
    },
    [store],
  );

  /**
   * A still of the frame under the playhead, rendered from the source (never the proxy) with the grade, transitions and
   * titles: a YouTube-sized JPEG thumbnail by default, or the full frame as JPEG or lossless PNG.
   */
  const saveFrame = useCallback(
    async (kind: FrameKind = "thumb") => {
      if (!project.clips.length || job) return;
      const t = Math.min(playheadRef.current, Math.max(0, durationRef.current - 0.001));
      const spec = FRAME_KINDS[kind];
      setJob({ kind: "frame", label: "Saving frame", message: `${fmtMs(t)} · ${spec.label} — decoding the source frame, grading it and encoding…`, fraction: 0.5, abort: new AbortController() });
      try {
        const frame = await renderFrame({ project: view, getFile: (id) => store.getFile(id), logo, labelArt, t, height: spec.height, type: spec.type, quality: spec.quality });
        // The filename carries the clip's own name and the moment: both where it sits in the video and where it falls in the source clip.
        const name = `${clipBaseName(frame.clipName)}__t${frameStamp(t)}__src${frameStamp(frame.sourceTime)}${kind === "thumb" ? `-${frame.width}x${frame.height}` : ""}.${spec.ext}`;
        const facts = `${frame.width}×${frame.height} ${spec.type === "image/png" ? "PNG" : "JPEG"}, ${fmtBytes(frame.blob.size)}, from ${frame.clipName} at ${fmtMs(frame.sourceTime)}`;
        if (store.hasFolder) {
          const { writable } = await store.createWritable(name, FRAMES_DIR);
          await writable.write(frame.blob);
          await writable.close();
          setStatus(`Saved ${FRAMES_DIR}/${name} in the project folder — ${facts}`);
        } else {
          const url = URL.createObjectURL(frame.blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = name;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
          setStatus(`Downloaded ${name} — ${facts}`);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setJob(null);
      }
    },
    [project, view, job, store, logo, labelArt],
  );

  /**
   * A set of stills across the whole video for an LLM to read: graded full frames (no titles, crop or watermark), ~100 KB
   * each, with the clip's own name and the moment in the filename, plus an index.txt — either a few per clip (begin,
   * middle, end) or one every so many minutes.
   */
  const exportLlmFrames = useCallback(async () => {
    if (!project.clips.length || job) return;
    if (!store.hasFolder) return setError("Pick a project folder first — the frames are written into its frames folder.");
    const placedClips = placeClips(project.clips);
    const dur = durationRef.current;
    const shots: number[] = [];
    if (llmMode === "interval") {
      const step = Math.max(1, llmIntervalMin * 60);
      for (let t = 0; t < dur - 0.1; t += step) shots.push(t);
      shots.push(Math.max(0, dur - 0.1));
    } else {
      const n = Math.max(1, Math.round(llmPerClip));
      for (const c of placedClips) {
        const len = c.end - c.start;
        if (len <= 0.05) continue;
        for (let i = 0; i < n; i++) {
          const frac = n === 1 ? 0.5 : i / (n - 1);
          shots.push(Math.min(c.end - 0.05, Math.max(c.start, c.start + frac * len)));
        }
      }
    }
    if (!shots.length) return setError("No frames to export.");
    const abort = new AbortController();
    setJob({ kind: "frame", label: `Rendering ${shots.length} frames for an LLM`, fraction: 0, abort });
    // A clean reference frame of the original clip: the colour grade is kept, but every motion and overlay of the edit
    // is dropped — no cross-dissolve or other transition (transitionIn), no intro push-in or look (introRole), no
    // punch-in zoom, and no title, label or watermark — so each frame is the graded footage as the clip recorded it.
    const plain: Project = {
      ...landscape,
      clips: landscape.clips.map((c) => {
        const { transitionIn, introRole, introSeconds, ...rest } = c;
        void transitionIn; void introRole; void introSeconds;
        return rest;
      }),
      zooms: [],
      titles: [],
      labels: [],
      opening: undefined,
      export: { ...landscape.export, frame: "source" },
      watermark: { ...landscape.watermark, media: null },
    };
    const run = `llm-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}`;
    const dir = `${FRAMES_DIR}/${run}`;
    const lines = [`# ${project.name} — ${shots.length} frames across ${fmtMs(dur)}`, `# file | in the video | clip | time in the clip`];
    try {
      let made = 0;
      for (let i = 0; i < shots.length; i++) {
        if (abort.signal.aborted) break;
        const t = shots[i];
        const frame = await renderFrame({ project: plain, getFile: (id) => store.getFile(id), logo: null, t, height: 540, type: "image/jpeg", quality: 0.72 });
        let blob = frame.blob;
        if (blob.size > 140 * 1024) {
          // Nudge toward ~100 KB: re-encode the same frame at a lower quality in proportion to how far over it is.
          const bmp = await createImageBitmap(blob);
          const c = new OffscreenCanvas(bmp.width, bmp.height);
          c.getContext("2d")!.drawImage(bmp, 0, 0);
          bmp.close?.();
          blob = await c.convertToBlob({ type: "image/jpeg", quality: Math.max(0.3, Math.min(0.72, (0.72 * 105 * 1024) / frame.blob.size)) });
        }
        const name = `${String(i + 1).padStart(3, "0")}__t${frameStamp(t)}__${clipBaseName(frame.clipName)}__src${frameStamp(frame.sourceTime)}.jpg`;
        const { writable } = await store.createWritable(name, dir);
        await writable.write(blob);
        await writable.close();
        lines.push(`${name} | ${fmtMs(t)} | ${frame.clipName} | ${fmtMs(frame.sourceTime)}`);
        made++;
        setJob((jb) => (jb ? { ...jb, fraction: (i + 1) / shots.length, message: `${i + 1} of ${shots.length}` } : jb));
      }
      const { writable } = await store.createWritable("index.txt", dir);
      await writable.write(new Blob([lines.join("\n") + "\n"], { type: "text/plain" }));
      await writable.close();
      setStatus(`${made} frame${made === 1 ? "" : "s"} + index.txt written to ${dir}/ — hand that folder to an LLM`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setJob(null);
    }
  }, [project, job, store, landscape, llmMode, llmPerClip, llmIntervalMin]);

  useEffect(() => {
    let active = true;
    encoderSupport(7680, 4320)
      .then((s) => active && setSupport(s))
      .catch(() => active && setSupport({ hevc: false, avc: false }));
    return () => {
      active = false;
    };
  }, []);
  /**
   * The Trim tab's actions, shared by its buttons and the Q, W, C, ⌫, J and bracket keys. Those that act at the playhead
   * take the clip under it; the rest take the selected clip. Each returns whether anything changed. The key handler reads
   * them through a ref so it need not re-bind on every selection change.
   */
  const atPlayhead = () => {
    const t = Math.min(playheadRef.current, Math.max(0, durationRef.current - 0.001));
    return { t, under: clipAt(project.clips, t) };
  };
  const trimActions = {
    trimStartHere: () => {
      const { under } = atPlayhead();
      // Less than a frame would remain: nothing to trim to.
      if (!under || clipLength({ ...under.clip, in: under.sourceTime }) < 1 / fpsRef.current - 1e-6) return false;
      setProject((p) => ({ ...p, clips: updateClip(p.clips, under.clip.id, { in: under.sourceTime }) }));
      // The frame under the playhead is now the clip's first; clips sit end to end, so it moved to the clip's start. Go there,
      // playing on if the preview was playing.
      seekTo(under.clip.start);
      return true;
    },
    trimEndHere: () => {
      const { under } = atPlayhead();
      if (!under || clipLength({ ...under.clip, out: under.sourceTime }) < 1 / fpsRef.current - 1e-6) return false;
      setProject((p) => ({ ...p, clips: updateClip(p.clips, under.clip.id, { out: under.sourceTime }) }));
      return true;
    },
    splitHere: () => {
      const { t, under } = atPlayhead();
      if (!under) return false;
      setProject((p) => ({ ...p, clips: splitClip(p.clips, under.clip.id, t) }));
      return true;
    },
    /**
     * X — cut out a stretch while watching, no marks or selecting. The first press arms the start at the playhead; the
     * second removes everything between it and the playhead and butts the footage together — across clip boundaries too,
     * since removeRange works in timeline time — then plays on from the join. Esc clears an armed start.
     */
    cutHere: () => {
      const t = Math.max(0, Math.min(durationRef.current, playheadRef.current));
      if (cutStart == null) {
        setCutStart(t);
        setStatus(`Cut armed at ${fmtTime(t)} — press X at the end to remove it (Esc cancels)`);
        return true;
      }
      const a = Math.min(cutStart, t), b = Math.max(cutStart, t);
      setCutStart(null);
      if (b - a < 1 / fpsRef.current - 1e-6) {
        setStatus("Cut cancelled — start and end were on the same frame");
        return true;
      }
      setProject((p) => ({ ...p, clips: removeRange(p.clips, a, b) }));
      setSelected(null);
      setSelectedTransition(null);
      seekTo(a);
      setStatus(`Cut out ${fmtTime(b - a)} (${fmtTime(a)}–${fmtTime(b)}) — playing on from the join`);
      return true;
    },
    /** Esc while a cut is armed: forget the armed start. */
    cancelCut: () => {
      if (cutStart == null) return false;
      setCutStart(null);
      setStatus("Cut cancelled");
      return true;
    },
    deleteSelected: () => {
      if (!selected) return false;
      const id = selected;
      setProject((p) => ({ ...p, clips: p.clips.filter((c) => c.id !== id) }));
      setSelected(null);
      return true;
    },
    /** The selected music track off its lane (Delete when no clip is selected). */
    deleteSelectedMusic: () => {
      if (!selectedMusic) return false;
      const id = selectedMusic;
      setProject((p) => ({ ...p, music: p.music.filter((m) => m.id !== id) }));
      setSelectedMusic(null);
      return true;
    },
    /** The selected sound region off the Sound lane (Delete when neither a clip nor a track is selected). */
    deleteSelectedRegion: () => {
      if (!selectedRegion) return false;
      const id = selectedRegion;
      setProject((p) => {
        const left = (p.regions ?? []).filter((r) => r.id !== id);
        if (left.length) return { ...p, regions: left };
        const { regions: gone, ...rest } = p;
        void gone;
        return rest;
      });
      setSelectedRegion(null);
      return true;
    },
    /** The selected label off the picture (Delete when nothing else is selected). */
    deleteSelectedLabel: () => {
      if (!selectedLabel) return false;
      const id = selectedLabel;
      setProject((p) => withLabels(p, (p.labels ?? []).filter((l) => l.id !== id)));
      setSelectedLabel(null);
      return true;
    },
    /** The selected zoom off the Zoom lane (Delete when nothing else is selected). */
    deleteSelectedZoom: () => {
      if (!selectedZoom) return false;
      const id = selectedZoom;
      setProject((p) => {
        const left = (p.zooms ?? []).filter((z) => z.id !== id);
        if (left.length) return { ...p, zooms: left };
        const { zooms: gone, ...rest } = p;
        void gone;
        return rest;
      });
      setSelectedZoom(null);
      return true;
    },
    mergeSelected: () => {
      if (!selected || !canMergeWithNext(project.clips, selected)) return false;
      const id = selected;
      setProject((p) => ({ ...p, clips: mergeWithNext(p.clips, id) }));
      return true;
    },
    unjoinSelected: () => {
      if (!selected || !project.clips.find((c) => c.id === selected)?.joinedToPrevious) return false;
      const id = selected;
      setProject((p) => ({ ...p, clips: unjoin(p.clips, id) }));
      return true;
    },
    moveSelected: (dir: -1 | 1) => {
      if (!selected) return false;
      const id = selected;
      const i = project.clips.findIndex((c) => c.id === id);
      if (i < 0 || (dir < 0 && i === 0) || (dir > 0 && i === project.clips.length - 1)) return false;
      setProject((p) => ({ ...p, clips: moveClip(p.clips, id, dir) }));
      return true;
    },
  };
  const trimActionsRef = useRef(trimActions);
  useEffect(() => {
    trimActionsRef.current = trimActions;
  });

  useEffect(() => {
    const onUnload = () => void store.flush();
    window.addEventListener("beforeunload", onUnload);
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "z") {
        e.preventDefault();
        undo();
      } else if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        void store.save(project);
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedTransitionRef.current && !inField(e)) {
        e.preventDefault();
        const id = selectedTransitionRef.current;
        setProject((p) => ({ ...p, clips: setTransition(p.clips, id, null) }));
        setSelectedTransition(null);
      } else if ((e.key === "Delete" || e.key === "Backspace") && !inField(e) && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        if (!e.repeat && !trimActionsRef.current.deleteSelected() && !trimActionsRef.current.deleteSelectedMusic() && !trimActionsRef.current.deleteSelectedRegion() && !trimActionsRef.current.deleteSelectedZoom()) trimActionsRef.current.deleteSelectedLabel();
      } else if (e.key === "Control" && !inField(e)) {
        if (!e.repeat) beginSkim();
      } else if (e.key === " " && !inField(e)) {
        e.preventDefault();
        // A tap toggles play on release; a hold (a quarter second, or the first key repeat) doubles the speed until release.
        if (!e.repeat && !spaceRef.current) spaceRef.current = { timer: setTimeout(beginHold, HOLD_MS), boosted: false, startedPlayback: false };
        else if (e.repeat && spaceRef.current && !spaceRef.current.boosted) beginHold();
      } else if ((e.key === "t" || e.key === "T") && document.fullscreenElement && !inField(e)) {
        e.preventDefault();
        setFsTimeline(!fsTimelineRef.current);
      } else if (!inField(e) && !e.metaKey && !e.ctrlKey) {
        const t = playheadRef.current, frame = 1 / fpsRef.current;
        const cuts = visibleCuts(placeClips(project.clips));
        if (e.key === "ArrowLeft") { if (e.altKey) windowActionsRef.current.jumpKey(-1); else stepTo(t - (e.shiftKey ? 1 : frame)); }
        else if (e.key === "ArrowRight") { if (e.altKey) windowActionsRef.current.jumpKey(1); else stepTo(t + (e.shiftKey ? 1 : frame)); }
        else if (e.key === "Home") stepTo(0);
        else if (e.key === "End") stepTo(durationRef.current);
        else if (e.key === "ArrowUp") stepTo([...cuts].reverse().find((c) => c < t - 0.01) ?? 0);
        else if (e.key === "ArrowDown") stepTo(cuts.find((c) => c > t + 0.01) ?? durationRef.current);
        else if (e.key === "?") setShortcutsOpen((v) => !v);
        else if (e.key === "Escape" && !document.fullscreenElement) {
          setSelected(null);
          setSelectedMusic(null);
          setSelectedTransition(null);
          setSelectedRegion(null);
          setSelectedZoom(null);
          setSelectedLabel(null);
          trimActionsRef.current.cancelCut();
          grabActionsRef.current.cancel();
        }
        else if (e.key === "m" || e.key === "M") setPreviewMuted((m) => !m);
        else if (e.key === "s" || e.key === "S") void saveFrame(e.altKey ? "png" : e.shiftKey ? "jpeg" : "thumb");
        // Trimming: a held key must not keep cutting, so repeats are ignored.
        else if (e.key === "q" || e.key === "Q") { if (!e.repeat) trimActionsRef.current.trimStartHere(); }
        else if (e.key === "w" || e.key === "W") { if (!e.repeat) trimActionsRef.current.trimEndHere(); }
        else if (e.key === "c" || e.key === "C") { if (!e.repeat) trimActionsRef.current.splitHere(); }
        else if (e.key === "x" || e.key === "X") { if (!e.repeat) trimActionsRef.current.cutHere(); }
        else if (e.key === "a" || e.key === "A") { if (!e.repeat) grabActionsRef.current.grab(); }
        else if (e.key === "j" || e.key === "J") { if (!e.repeat) (e.shiftKey ? trimActionsRef.current.unjoinSelected : trimActionsRef.current.mergeSelected)(); }
        else if (e.key === "[" || e.key === "]") { if (!e.repeat) trimActionsRef.current.moveSelected(e.key === "[" ? -1 : 1); }
        else if (e.key === "l" || e.key === "L") { if (!e.repeat) setLoop((l) => !l); }
        else if (e.key === "i" || e.key === "I") { if (!e.repeat) shortActionsRef.current.markIn(); }
        else if (e.key === "o" || e.key === "O") { if (!e.repeat) shortActionsRef.current.markOut(); }
        else if (e.key === "n" || e.key === "N") { if (!e.repeat) shortActionsRef.current.newAt(); }
        else if (e.code === "Comma" || e.code === "Period") shortActionsRef.current.nudge(e.shiftKey ? "to" : "from", (e.altKey ? 1 : frame) * (e.code === "Comma" ? -1 : 1));
        else if (e.key === "k" || e.key === "K") { if (!e.repeat) (e.shiftKey ? windowActionsRef.current.removeKey : windowActionsRef.current.keyHere)(); }
        else if ((e.key === "z" || e.key === "Z") && !e.metaKey && !e.ctrlKey) { if (!e.repeat) zoomActionsRef.current.addAtPlayhead(); }
        else return;
        e.preventDefault();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === " ") endHold(true);
      else if (e.key === "Control") endSkim();
    };
    // Losing the window mid-hold must not leave the preview stuck at double speed or skimming.
    const onBlur = () => {
      endHold(false);
      endSkim();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [store, undo, project, setProject, togglePlay, stepTo, saveFrame, beginHold, endHold, beginSkim, endSkim]);

  /**
   * Find the files behind a project's media: remembered handles first (they
   * work for recordings anywhere on disk), then by name inside the folder.
   * Runs before the project is shown, so the preview never asks for a file
   * that is not there yet.
   */
  const resolveMedia = useCallback(
    async (p: Project, interactive: boolean) => {
      await store.restoreHandles(p.id, interactive);
      await store.loadFolders(p.id, interactive);
      for (const m of Object.values(p.media)) if (!store.hasFile(m.id) && m.where) await store.locateByPath(m.id, m.where);
      for (const m of Object.values(p.media)) if (!store.hasFile(m.id)) await store.resolveByName(m.id, m.name);
      setMissingMedia(store.missing(Object.keys(p.media)));
      setReconnectable(await store.pendingHandles(p.id));
      setFilesVersion((v) => v + 1);
    },
    [store],
  );
  const openLoadedProject = useCallback(
    async (interactive: boolean) => {
      const loaded = await store.load();
      if (!loaded) return false;
      await resolveMedia(loaded.project, interactive);
      await loadProxies(loaded.project);
      await primeMusic(loaded.project);
      setProjectState(loaded.project);
      void fillKeyframesRef.current(loaded.project);
      setRecovered(loaded.recovered);
      setPlayhead(0);
      setSeekToken((x) => x + 1);
      return true;
    },
    [store, resolveMedia, loadProxies, primeMusic],
  );

  // Try to reopen the last project folder silently.
  useEffect(() => {
    let active = true;
    (async () => {
      if (!hasFileSystemAccess()) return;
      if (!(await store.reopenLast())) return;
      if (!active) return;
      setFolder(store.folderName);
      await openLoadedProject(false);
    })().catch(() => undefined);
    return () => {
      active = false;
    };
  }, [store, openLoadedProject]);

  const chooseFolder = async () => {
    try {
      await store.pickFolder();
      setFolder(store.folderName);
      if (await openLoadedProject(true)) {
        setStatus("Project opened");
      } else {
        await store.save(project);
        await store.persistHandles(project.id);
      }
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError(e instanceof Error ? e.message : String(e));
    }
  };

  const addVideos = async (inputs: (File | FileSystemFileHandle)[]) => {
    const refs: MediaRef[] = [];
    const files: File[] = [];
    for (const h of inputs) {
      const id = newId();
      const f = h instanceof File ? h : await h.getFile();
      files.push(f);
      store.registerFile(id, h);
      try {
        const info = await probe(f);
        if (!info.canDecode) {
          setError(`${f.name}: this browser can't decode ${info.codec ?? "that codec"}.`);
          continue;
        }
        const where = (await store.whereIs(h)) ?? undefined;
        // Where its keyframes fall, so the export can copy whole groups of it as they are.
        const keys = await probeKeyframes(f).catch((e: unknown) => ({ times: [] as number[], note: e instanceof Error ? e.message : "the keyframes could not be read" }));
        refs.push({ id, name: f.name, size: f.size, duration: info.duration, width: info.width, height: info.height, fps: info.fps, codec: info.codec ?? undefined, hasAudio: info.hasAudio, sampleRate: info.sampleRate, rotation: info.rotation, ...(keys.times.length ? { keyframeTimes: keys.times } : { keyframeNote: keys.note ?? "no keyframes read" }), ...(where ? { where } : {}) });
      } catch (e) {
        setError(`${f.name}: ${e instanceof Error ? e.message : "couldn't read the file."}`);
      }
    }
    if (!refs.length) return;
    // Consecutive recordings in name order, butted together.
    const ordered = orderRecordings(refs);
    setProject((p) => ({
      ...p,
      media: { ...p.media, ...Object.fromEntries(ordered.map((m) => [m.id, m])) },
      clips: [...p.clips, ...ordered.map((m): Clip => ({ id: newId(), media: m.id, in: 0, out: m.duration, transform: { ...NEUTRAL_TRANSFORM, crop: { ...NEUTRAL_TRANSFORM.crop } }, grade: { ...NEUTRAL_GRADE }, gainDb: soundLevels(p).camera, muted: false }))],
    }));
    void store.persistHandles(project.id);
    setFilesVersion((v) => v + 1);
    // Proxies in the background, one at a time.
    if (store.hasFolder) for (const m of ordered) await makeProxy(m, files.find((f) => f.name === m.name)!, previewRef.current);
  };

  /**
   * Recordings added before the editor read keyframes, or whose index could not be read then, get their keyframe
   * list and rotation filled in one at a time in the background, so the export can copy them as they are. No undo
   * step: nothing the user did changes, only what is known about the file.
   */
  const keyframeFill = useRef<Set<string>>(new Set());
  const fillKeyframes = async (p: Project) => {
    const patchMedia = (id: string, patch: Partial<MediaRef>) =>
      setProjectState((q) => {
        if (!q.media[id]) return q;
        const next = { ...q, media: { ...q.media, [id]: { ...q.media[id], ...patch } } };
        store.autosave(next);
        return next;
      });
    for (const m of Object.values(p.media)) {
      if (!m.width || m.keyframeTimes?.length || m.keyframeNote || keyframeFill.current.has(m.id)) continue;
      const f = await store.getFile(m.id);
      if (!f) continue;
      keyframeFill.current.add(m.id);
      try {
        const [info, keys] = await Promise.all([probe(f), probeKeyframes(f)]);
        patchMedia(m.id, { rotation: info.rotation, ...(keys.times.length ? { keyframeTimes: keys.times } : { keyframeNote: keys.note ?? "no keyframes read" }) });
      } catch (e) {
        patchMedia(m.id, { keyframeNote: e instanceof Error ? e.message : "the keyframes could not be read" });
      }
    }
  };
  const fillKeyframesRef = useRef(fillKeyframes);
  fillKeyframesRef.current = fillKeyframes;

  // The recorded time (each file's own container creation time) read in the background, so clips can be ordered
  // by when they were shot. No undo step: it only records a fact about the file. A file that is not connected
  // right now is left for a later pass. Reads only the moov atom, so it is cheap even on 8K originals.
  const recordedFill = useRef<Set<string>>(new Set());
  const recordedRunning = useRef(false);
  const [recordedBusy, setRecordedBusy] = useState(false);
  const fillRecordedAt = async (p: Project) => {
    if (recordedRunning.current) return; // one pass at a time — the effect re-fires on every media patch
    const patchMedia = (id: string, patch: Partial<MediaRef>) =>
      setProjectState((q) => {
        if (!q.media[id]) return q;
        const next = { ...q, media: { ...q.media, [id]: { ...q.media[id], ...patch } } };
        store.autosave(next);
        return next;
      });
    const todo = Object.values(p.media).filter((m) => typeof m.recordedAt !== "number" && !m.recordedAtNote && !recordedFill.current.has(m.id));
    if (!todo.length) return;
    recordedRunning.current = true;
    setRecordedBusy(true);
    try {
      for (const m of todo) {
        recordedFill.current.add(m.id);
        const f = await store.getFile(m.id);
        if (!f) {
          recordedFill.current.delete(m.id); // not connected now — try again on the next pass
          continue;
        }
        try {
          const t = await readRecordedAt(f);
          patchMedia(m.id, t != null ? { recordedAt: t } : { recordedAtNote: "no recorded time in the file" });
        } catch (e) {
          patchMedia(m.id, { recordedAtNote: e instanceof Error ? e.message : "the recorded time could not be read" });
        }
      }
    } finally {
      recordedRunning.current = false;
      setRecordedBusy(false);
    }
  };
  const fillRecordedAtRef = useRef(fillRecordedAt);
  fillRecordedAtRef.current = fillRecordedAt;
  // Read recorded times lazily, only once the Trim tab (where ordering lives) is open.
  useEffect(() => {
    if (tab !== "trim") return;
    const p = projectRef.current;
    if (p) queueMicrotask(() => void fillRecordedAtRef.current(p));
  }, [tab, filesVersion, project.media]);

  const makeProxy = async (m: MediaRef, file: File, height: ProxyHeight, force = false) => {
    if (!height) {
      proxyUrls.current.delete(m.id);
      setProject((p) => ({ ...p, proxies: { ...p.proxies, [m.id]: { ready: false } } }));
      return;
    }
    const name = `${m.id}.proxy${height}.mp4`;
    if (!force) {
      // A proxy at this size from earlier is reused as is.
      const existing = await store.proxyFile(name);
      if (existing && existing.size > 0) {
        proxyUrls.current.set(m.id, URL.createObjectURL(existing));
        setProject((p) => ({ ...p, proxies: { ...p.proxies, [m.id]: { ready: true, file: name } } }));
        return;
      }
    }
    const abort = new AbortController();
    setJob({ kind: "proxy", label: `${height}p proxy for ${m.name}`, fraction: 0, abort });
    try {
      const { writable } = await store.createWritable(name, "proxies");
      await buildProxy(file, writable as unknown as WritableStream<import("mediabunny").StreamTargetChunk>, height, (f) => setJob((j) => (j ? { ...j, fraction: f } : j)), abort.signal);
      const pf = await store.proxyFile(name);
      if (pf) proxyUrls.current.set(m.id, URL.createObjectURL(pf));
      setProject((p) => ({ ...p, proxies: { ...p.proxies, [m.id]: { ready: true, file: name } } }));
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError(`Proxy failed for ${m.name}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setJob(null);
    }
  };

  /** Re-attach recordings the browser can no longer find: pick them again and match by name (then size). */
  /**
   * Match located files to the missing media: by name (then by size), and to every entry that matches — a song added
   * twice, or a recording imported again, has two media entries and both must come back from one located file.
   */
  const linkFiles = async (items: (File | FileSystemFileHandle)[]) => {
    const missing = store.missing(Object.keys(project.media)).map((id) => project.media[id]).filter(Boolean);
    const linked = new Set<string>();
    const placed_where = new Map<string, MediaWhere>();
    let files = 0;
    for (const h of items) {
      const f = h instanceof File ? h : await h.getFile();
      const byName = missing.filter((x) => x.name === f.name && !linked.has(x.id));
      const matches = byName.length ? byName : missing.filter((x) => x.size === f.size && !linked.has(x.id));
      if (!matches.length) continue;
      files++;
      const where = (await store.whereIs(h)) ?? undefined;
      for (const m of matches) {
        store.registerFile(m.id, h);
        linked.add(m.id);
        if (where) placed_where.set(m.id, where);
      }
    }
    if (placed_where.size) setProject((p) => ({ ...p, media: Object.fromEntries(Object.entries(p.media).map(([id, m]) => [id, placed_where.has(id) ? { ...m, where: placed_where.get(id) } : m])) }));
    await store.persistHandles(project.id);
    await resolveMedia(project, true);
    void fillKeyframesRef.current(project);
    const uses = linked.size;
    setStatus(files ? `Linked ${files} file${files === 1 ? "" : "s"}${uses > files ? ` to ${uses} uses (the same file appears more than once)` : ""}` : "None of those matched a missing file by name or size");
    return uses;
  };
  /**
   * Remember a folder the files live in: every file already added from it gets its path recorded, missing files
   * with a matching name are found in it (one level deep), and next time its contents are located without asking.
   */
  const rememberFolder = async (picked?: FileSystemDirectoryHandle) => {
    const dirPicker = (window as unknown as Picker).showDirectoryPicker;
    try {
      const dir = picked ?? (await dirPicker({ id: "bench-video-folder", mode: "read" }));
      const key = await store.addFolder(project.id, dir);
      let recorded = 0, found = 0;
      const where = new Map<string, MediaWhere>();
      const live = new Set(["project", ...store.folderKeys()]);
      for (const m of Object.values(project.media)) {
        // A place whose folder is still known needs nothing; one whose folder handle was lost is tried again here.
        if (m.where && live.has(m.where.folder) && m.where.folder !== key) continue;
        if (store.hasFile(m.id)) {
          const f = store.handleOf(m.id);
          const w = f ? await store.whereIs(f) : null;
          if (w && (!m.where || w.folder !== m.where.folder || w.path !== m.where.path)) {
            where.set(m.id, w);
            recorded++;
          }
        } else {
          const byPath = m.where && (await store.locateByPath(m.id, { folder: key, path: m.where.path })) ? { folder: key, path: m.where.path } : null;
          const w = byPath ?? (await store.findInFolder(key, m.name, m.id));
          if (w) {
            where.set(m.id, w);
            found++;
          }
        }
      }
      setProject((p) => ({ ...p, folders: { ...(p.folders ?? {}), [key]: dir.name }, media: Object.fromEntries(Object.entries(p.media).map(([id, m]) => [id, where.has(id) ? { ...m, where: where.get(id) } : m])) }));
      await store.persistHandles(project.id);
      await resolveMedia({ ...project, media: Object.fromEntries(Object.entries(project.media).map(([id, m]) => [id, where.has(id) ? { ...m, where: where.get(id) } : m])) }, true);
      setStatus(`Remembered “${dir.name}”: ${found} missing file${found === 1 ? "" : "s"} found there, ${recorded} path${recorded === 1 ? "" : "s"} recorded — its files are located without asking from now on`);
      return key;
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  };
  const relinkFiles = async () => {
    const picker = (window as unknown as { showOpenFilePicker?: (o: unknown) => Promise<FileSystemFileHandle[]> }).showOpenFilePicker;
    if (!picker) return relinkInput.current?.click();
    try {
      const handles = await picker({ multiple: true, types: [{ description: "Recordings and music", accept: { "video/*": [".mp4", ".MP4", ".mov", ".MOV"], "audio/*": [".mp3", ".m4a", ".wav", ".aac", ".flac", ".ogg"] } }] });
      await linkFiles(handles);
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError(e instanceof Error ? e.message : String(e));
    }
  };

  /** Chrome hands back files outside the project folder only after a click: this click asks for all of them at once. */
  const reconnectFiles = async () => {
    await resolveMedia(project, true);
    const left = store.missing(Object.keys(project.media)).length;
    setStatus(left ? `${left} file${left === 1 ? " is" : "s are"} still missing — locate ${left === 1 ? "it" : "them"} by hand` : "Every file is back");
  };

  /** Files dropped on the preview or the Music lane: recordings to the timeline, songs to the lanes or, in Short mode, the short. */
  const addDropped = (dt: DataTransfer) => {
    // Handles (when the browser offers them) are remembered across reloads; plain Files are not.
    const items = Array.from(dt.items) as (DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> })[];
    const pending = items.filter((i) => i.kind === "file").map((i) => (i.getAsFileSystemHandle ? i.getAsFileSystemHandle() : Promise.resolve(i.getAsFile())));
    void (async () => {
      const got = (await Promise.all(pending)).filter((x): x is FileSystemFileHandle | File => !!x && (x instanceof File || x.kind === "file")) as (FileSystemFileHandle | File)[];
      const isVideo = (name: string, type: string) => type.startsWith("video/") || /\.(mp4|mov)$/i.test(name);
      const withNames = await Promise.all(got.map(async (h) => ({ h, f: h instanceof File ? h : await h.getFile() })));
      await addVideos(withNames.filter(({ f }) => isVideo(f.name, f.type)).map(({ h }) => h));
      await addMusic(withNames.filter(({ f }) => f.type.startsWith("audio/") || /\.(mp3|m4a|wav|aac|flac|ogg)$/i.test(f.name)).map(({ h }) => h));
    })();
  };
  /** Prefer the picker that hands back file handles (so files are remembered across reloads); fall back to the plain input. */
  const pickFiles = async (kind: "video" | "audio") => {
    const picker = (window as unknown as { showOpenFilePicker?: (o: unknown) => Promise<FileSystemFileHandle[]> }).showOpenFilePicker;
    if (!picker) return void (kind === "video" ? fileInput.current : musicInput.current)?.click();
    try {
      const handles = await picker({ multiple: true, types: [kind === "video" ? { description: "Recordings", accept: { "video/*": [".mp4", ".MP4", ".mov", ".MOV"] } } : { description: "Music", accept: { "audio/*": [".mp3", ".m4a", ".wav", ".aac", ".flac", ".ogg"] } }] });
      if (kind === "video") await addVideos(handles);
      else await addMusic(handles);
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError(e instanceof Error ? e.message : String(e));
    }
  };

  const rebuildProxies = async (height: ProxyHeight = previewRef.current, force = true) => {
    for (const id of [...new Set(project.clips.map((c) => c.media))]) {
      const f = await store.getFile(id), m = project.media[id];
      if (f && m) {
        proxyUrls.current.delete(id);
        await makeProxy(m, f, height, force);
      }
    }
  };

  /**
   * Songs added: on the landscape lanes, after the last track; in Short mode the first becomes the song of the short
   * being worked on (the rest join the project's songs, to pick from) and the landscape lanes are left alone.
   */
  const addMusic = async (inputs: (File | FileSystemFileHandle)[]) => {
    const into = projectRef.current?.mode === "short" ? (activeShortRef.current?.id ?? null) : null;
    let first = true;
    /** On the landscape lanes: whether each song added found a place (set by the update, which may run twice). */
    const placed = new Map<string, boolean>();
    for (const h of inputs) {
      const id = newId();
      const f = h instanceof File ? h : await h.getFile();
      store.registerFile(id, h);
      const toShort = into && first ? into : null;
      first = false;
      try {
        const info = await probe(f);
        const where = (await store.whereIs(h)) ?? undefined;
        const ref: MediaRef = { id, name: f.name, size: f.size, duration: info.duration, hasAudio: true, sampleRate: info.sampleRate, ...(where ? { where } : {}) };
        setProject((p) => {
          const media = { ...p.media, [id]: ref };
          if (into) {
            if (!toShort || !(p.shorts ?? []).some((x) => x.id === toShort)) return { ...p, media };
            return { ...p, media, shorts: (p.shorts ?? []).map((x) => (x.id === toShort ? { ...x, music: [songTrack(ref, 0, shortMusicOf(x)[0] ?? { gainDb: soundLevels(p).music, fadeIn: SHORT_FADE_IN, fadeOut: SHORT_FADE_OUT, muted: false })] } : x)) };
          }
          // A song the lane has no room for is not placed: it stays in the songs, for Shuffle & fill or a later pick.
          const track = appendMusic(p.music, { id: newId(), media: id, lane: 0, in: 0, out: info.duration, gainDb: soundLevels(p).music, muted: false, fadeIn: 2, fadeOut: 3, keyframes: [] }, 2, timelineDuration(p));
          placed.set(id, !!track);
          return track ? { ...p, media, music: [...p.music, track] } : { ...p, media };
        });
        if (toShort) setStatus(`${f.name} plays in ${activeShortRef.current?.name ?? "the short"} — drag the song strip in the Shorts tab, or the bar on the Music lane, to choose where in it the short starts`);
        await decodeMusic(id, f);
      } catch (e) {
        setError(`${f.name}: ${e instanceof Error ? e.message : "couldn't read the file."}`);
      }
    }
    const kept = [...placed.values()].filter((on) => !on).length;
    if (kept) {
      const on = placed.size - kept;
      const many = (n: number) => `${n} song${n === 1 ? "" : "s"}`;
      const why = timelineDuration(projectRef.current ?? project) > 0 ? "the music already reaches the end of the video" : "there is no video yet";
      setStatus(`${many(placed.size)} added: ${on} on the Music lane, ${kept} kept in Songs without a place — ${why}. Shuffle & fill picks from all of them.`);
    }
    // Remembered like recordings, so music outside the project folder comes back after a reload without asking.
    void store.persistHandles(project.id);
  };

  // The logo comes back with the project: once its file is at hand again, the bitmap is made anew.
  useEffect(() => {
    const id = project.watermark.media;
    if (!id || logo) return;
    let active = true;
    void store
      .getFile(id)
      .then((f) => f && logoBitmap(f).then((bmp) => active && setLogo(bmp)))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [project.watermark.media, logo, store, filesVersion]);
  // The labels' pictures: each source decoded once, kept while a label uses it, made anew when its file comes back.
  const labelSources = useMemo(() => [...new Set((project.labels ?? []).map(labelSource))].filter(Boolean).sort().join("|"), [project.labels]);
  useEffect(() => {
    labelArtRef.current = labelArt;
  }, [labelArt]);
  useEffect(() => {
    const wanted = labelSources ? labelSources.split("|") : [];
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setLabelArt((prev) => {
        const gone = [...prev.keys()].filter((k) => !wanted.includes(k));
        if (!gone.length) return prev;
        const next = new Map(prev);
        for (const k of gone) next.delete(k);
        // Nothing draws them any more once this render has gone by.
        setTimeout(() => gone.forEach((k) => prev.get(k)?.dispose()), 1000);
        return next;
      });
    });
    for (const src of wanted) {
      if (labelArtRef.current.has(src) || artLoading.current.has(src)) continue;
      artLoading.current.add(src);
      const key = src.slice(src.indexOf(":") + 1);
      void (async () => {
        try {
          const source = src.startsWith("art:") ? projectRef.current?.art?.[key] : await store.getFile(key);
          // A file that is not at hand is in the missing-files notice; it is tried again when files come back.
          if (!source) return;
          const loaded = await loadArt(source);
          setLabelArt((prev) => (prev.has(src) ? prev : new Map(prev).set(src, loaded)));
          setArtProblems((x) => (src in x ? Object.fromEntries(Object.entries(x).filter(([k]) => k !== src)) : x));
        } catch (e) {
          setArtProblems((x) => ({ ...x, [src]: e instanceof Error ? e.message : String(e) }));
        } finally {
          artLoading.current.delete(src);
        }
      })();
    }
    return () => {
      active = false;
    };
  }, [labelSources, filesVersion, store]);
  const addLogo = async (h: File | FileSystemFileHandle) => {
    const id = newId();
    const f = h instanceof File ? h : await h.getFile();
    store.registerFile(id, h);
    const bmp = await logoBitmap(f);
    setLogo(bmp);
    const where = (await store.whereIs(h)) ?? undefined;
    setProject((p) => ({ ...p, media: { ...p.media, [id]: { id, name: f.name, size: f.size, duration: 0, ...(where ? { where } : {}) } }, watermark: { ...p.watermark, media: id } }));
    void store.persistHandles(project.id);
  };
  /** The picker that hands back a handle, so the logo is remembered across reloads; the plain input otherwise. */
  const pickLogo = async () => {
    const picker = (window as unknown as { showOpenFilePicker?: (o: unknown) => Promise<FileSystemFileHandle[]> }).showOpenFilePicker;
    if (!picker) return void logoInput.current?.click();
    try {
      const [h] = await picker({ multiple: false, types: [{ description: "Logo", accept: { "image/*": [".png", ".svg", ".webp"] } }] });
      if (h) await addLogo(h);
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError(e instanceof Error ? e.message : String(e));
    }
  };

  // Preview: proxy video element (or source file when no proxy) drawn through the grader.
  const under = useMemo(() => clipAt(project.clips, Math.max(0, Math.min(playhead, Math.max(0, duration - 0.001)))), [project.clips, playhead, duration]);
  const underRef = useRef(under);
  useEffect(() => {
    underRef.current = under;
  }, [under]);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    (async () => {
      if (!under) return setPreviewSrc(null);
      const id = under.clip.media;
      let url = proxyUrls.current.get(id);
      if (!url) {
        const f = await store.getFile(id);
        if (!f) return setPreviewSrc(null);
        url = URL.createObjectURL(f);
        proxyUrls.current.set(id, url);
      }
      if (active) setPreviewSrc(url);
    })();
    return () => {
      active = false;
    };
  }, [under?.clip.media, store, under, filesVersion]);
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !under || !previewSrc) return;
    if (v.src !== previewSrc) v.src = previewSrc;
    // While playing, small drift is fine; paused, land on the exact frame so stepping works.
    if (Math.abs(v.currentTime - under.sourceTime) > (playing ? 0.3 : 0.5 / fpsRef.current)) v.currentTime = under.sourceTime;
    // The clip's own sound, at its gain or a sound region's level here (an element can't go above unity; export can).
    const gain = Math.min(1, cameraGainAt(project.regions, under.clip, playheadRef.current));
    v.volume = gain;
    v.muted = (gain === 0 && !project.regions?.length) || previewMuted;
    v.playbackRate = Math.min(MAX_PREVIEW_RATE, rate * clipSpeed(under.clip) * (activeShort?.speed ?? 1));
    if (playing) void v.play().catch(() => undefined);
    else v.pause();
  }, [previewSrc, under, playing, rate, previewMuted, project.regions, activeShort]);

  // Music in the preview: Web Audio sources started at the right offsets whenever playback (re)starts or the user seeks.
  useEffect(() => {
    const ctx = audioCtxRef.current;
    const nodes = musicNodes.current;
    const stopAll = () => {
      for (const node of nodes.values()) {
        try {
          node.src.stop();
        } catch {
          /* already stopped */
        }
      }
      nodes.clear();
    };
    if (!playing || !ctx) {
      stopAll();
      return;
    }
    const at = playheadRef.current;
    // Above 4× the browser silences the video; pitch-shifted music at that speed is noise, so it goes quiet too.
    if (rate > 4) return stopAll;
    for (const m of timelineMusic) {
      if (m.muted) continue;
      const buf = musicBuffers.current.get(m.media);
      if (!buf) continue;
      const end = effectiveMusicEnd(m, musicEnd);
      if (at >= end) continue;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(ctx.destination);
      const delay = Math.max(0, m.start - at), offset = m.in + Math.max(0, at - m.start);
      src.start(ctx.currentTime + delay, offset, Math.max(0.01, end - Math.max(at, m.start)));
      nodes.set(m.id, { src, gain });
    }
    return stopAll;
  }, [playing, seekToken, timelineMusic, musicEnd, rate]);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    // Track the frame actually on screen (Chrome, Safari, recent Firefox); without it the throttle below stays off.
    const el = videoRef.current as (HTMLVideoElement & { requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number; cancelVideoFrameCallback?: (h: number) => void }) | null;
    let vfc = 0;
    const onFrame = (now: number, meta: { mediaTime: number }) => {
      shownRef.current = { mediaTime: meta.mediaTime, at: now };
      vfc = el?.requestVideoFrameCallback?.(onFrame) ?? 0;
    };
    if (el?.requestVideoFrameCallback) vfc = el.requestVideoFrameCallback(onFrame);
    const tick = () => {
      const v = videoRef.current;
      if (v && under) {
        // Right after a seek Chrome's clock can sit a few ms before the in-point (audio-frame alignment on a real device); the
        // clip's own span bounds the time, so the first clip never reads as negative and the player is never left without a clip.
        const t = Math.min(under.clip.end, Math.max(under.clip.start, under.clip.start + (v.currentTime - under.clip.in) / clipSpeed(under.clip)));
        const loopTo = loopSpanRef.current ? loopSpanRef.current.from : 0, loopEnd = loopSpanRef.current ? loopSpanRef.current.to : duration;
        // In Short mode, playback stays inside the selected short while the playhead is within it — looping when the Loop toggle is on, else stopping at its end.
        const inShort = !!activeShortRef.current && !!loopSpanRef.current && t >= loopSpanRef.current.from - 0.03 && t <= loopSpanRef.current.to + 0.03;
        // Skimming: once a clip has shown its first seconds, jump to its last ones; the next clip then shows its own start.
        const k = skimRef.current, skipTo = under.clip.end - SKIM_S;
        if (k && k.skipped !== under.clip.id && under.clip.end - under.clip.start > 2 * SKIM_S && t >= under.clip.start + SKIM_S && t < skipTo - 0.05) {
          k.skipped = under.clip.id;
          setPlayhead(skipTo);
          setSeekToken((x) => x + 1);
          raf = requestAnimationFrame(tick);
          return;
        }
        // A speed the decoder cannot keep up with: ease the rate down to what is being shown, and back up when it catches up.
        const shown = shownRef.current, target = Math.min(MAX_PREVIEW_RATE, rateRef.current * clipSpeed(under.clip) * (activeShortRef.current?.speed ?? 1));
        if (shown && target > 1 && v.src) {
          const lag = v.currentTime - shown.mediaTime;
          if (lag > 0.35 && v.playbackRate > 1) v.playbackRate = Math.max(1, v.playbackRate * 0.85);
          else if (lag < 0.15 && v.playbackRate < target) v.playbackRate = Math.min(target, v.playbackRate * 1.1);
        }
        const restart = () => {
          setPlayhead(loopTo);
          setSeekToken((x) => x + 1);
        };
        if (stopAtRef.current !== null && t >= stopAtRef.current - 0.03) {
          stopAtRef.current = null;
          setPlayhead(Math.min(duration, t));
          setPlaying(false);
        } else if (t >= loopEnd - 0.03 && (loopRef.current || inShort)) {
          if (loopRef.current) restart();
          else {
            setPlayhead(Math.min(duration, loopEnd));
            setPlaying(false);
          }
        }
        else if (v.currentTime >= under.clip.out - 0.05) {
          if (under.clip.end >= duration - 0.05) {
            if (loopRef.current) restart();
            else setPlaying(false);
          } else setPlayhead(Math.min(duration, under.clip.end + 0.001));
        } else setPlayhead(t);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (vfc) el?.cancelVideoFrameCallback?.(vfc);
      shownRef.current = null;
    };
  }, [playing, under, duration]);
  // For the Short-mode preview: a clip the active short reframed renders with the short's own window, not the clip's.
  const shortWindowClip = useCallback((clip: Clip): Clip => (shortMode && activeShort?.reframe?.[clip.id] ? { ...clip, reframe: { keys: activeShort.reframe![clip.id] } } : clip), [shortMode, activeShort]);
  // Draw the graded frame + overlays each animation frame.
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const v = videoRef.current, c = canvasRef.current;
      if (v && c && under && v.readyState >= 2) {
        const w = c.width, h = c.height;
        try {
          // The composer is the export's: the frame's shape, the layout and each clip's window, from the proxy or the file.
          const composeFrame = pictureView ? "source" : previewFrame;
          // The zoom on the timeline here — none while its area is being picked, so the whole picture shows under the box.
          const punch = pickingZoom ? null : zoomAt(zooms, playhead);
          // The layout is the active view's — a short carries its own framing, so the preview shows it as the export will.
          const frameKey = `${w}x${h}:${composeFrame ?? "source"}:${JSON.stringify(drawnView.layout ?? null)}`;
          if (!graderRef.current || graderRef.current.key !== frameKey) graderRef.current = { key: frameKey, composer: new FrameComposer(w, h, composeFrame, drawnView.layout) };
          const grader = graderRef.current.composer;
          grader.setCustomLut(customLut);
          if (fileLuts) for (const [k, l] of Object.entries(fileLuts)) if (l) grader.provideLut(k as LutKind, l);
          const ctx = c.getContext("2d")!;
          const alt = altRef.current;
          const tr = windows.length ? transitionAt(windows, playhead) : null;
          // Inside the intro the clips draw through the style's look, and its effects go on before the titles.
          // A short plays plain footage — never the intro's motion or look — so the preview matches its export.
          const intro = shortMode ? null : introFrameAt(project, placed, playhead, tr);
          const gradeFor = (clip: Clip) => (clip.introRole && intro ? styledGrade(clip.grade, intro.style) : clip.grade);
          let composed = false;
          if (tr && alt) {
            const outgoingIsUnder = tr.window.outgoing.id === under.clip.id;
            const other = outgoingIsUnder ? tr.window.incoming : tr.window.outgoing;
            const url = previewUrlFor(other.media);
            if (url) {
              if (alt.dataset.src !== url) {
                alt.src = url;
                alt.dataset.src = url;
              }
              const want = Math.max(0, sourceTimeAt(other, playhead));
              alt.playbackRate = Math.min(MAX_PREVIEW_RATE, rate * clipSpeed(other) * (activeShort?.speed ?? 1));
              if (playing) {
                if (alt.paused) void alt.play().catch(() => undefined);
                if (Math.abs(alt.currentTime - want) > 0.3) alt.currentTime = want;
              } else {
                if (!alt.paused) alt.pause();
                if (Math.abs(alt.currentTime - want) > 0.05) alt.currentTime = want;
              }
              if (alt.readyState >= 2) {
                if (!scratchRef.current || scratchRef.current.w !== w || scratchRef.current.h !== h) scratchRef.current = { a: new OffscreenCanvas(w, h), b: new OffscreenCanvas(w, h), s: new OffscreenCanvas(w, h), w, h };
                const sc = scratchRef.current;
                sc.a.getContext("2d")!.drawImage(grader.compose(v, gradeFor(under.clip), shortWindowClip(under.clip), under.sourceTime, v.videoWidth, v.videoHeight, punch), 0, 0);
                sc.b.getContext("2d")!.drawImage(grader.compose(alt, gradeFor(other), shortWindowClip(other), want, alt.videoWidth, alt.videoHeight, punch), 0, 0);
                drawTransition(ctx, outgoingIsUnder ? sc.a : sc.b, outgoingIsUnder ? sc.b : sc.a, w, h, tr.window.kind, tr.progress, sc.s);
                composed = true;
              }
            }
          } else if (alt) {
            if (!alt.paused) alt.pause();
            // Cue the next transition's other side while playing so it is decoded by the time the cut arrives.
            const next = playing ? windows.find((x) => x.start > playhead && x.start - playhead < 2) : undefined;
            if (next) {
              const url = previewUrlFor(next.incoming.media);
              if (url && alt.dataset.src !== url) {
                alt.src = url;
                alt.dataset.src = url;
                alt.currentTime = Math.max(0, sourceTimeAt(next.incoming, next.start));
              }
            }
          }
          if (!composed) ctx.drawImage(grader.compose(v, gradeFor(under.clip), shortWindowClip(under.clip), under.sourceTime, v.videoWidth, v.videoHeight, punch), 0, 0);
          if (intro) {
            if (!fxScratchRef.current || fxScratchRef.current.w !== w || fxScratchRef.current.h !== h) fxScratchRef.current = { a: new OffscreenCanvas(w, h), b: new OffscreenCanvas(w, h), w, h };
            drawIntroFx(ctx, w, h, intro, project, fxScratchRef.current, introBlendAt(project, placed, tr, playhead));
          }
          if (!pictureView) drawOverlays(ctx as unknown as OffscreenCanvasRenderingContext2D, w, h, playhead, drawnView, logo, labelArt);
          // Steady lights, as the export will do it: only while playing, when frames arrive in order.
          const steadyFrames = STEADY_FRAMES[project.export.steadyLights ?? "off"];
          if (steadyFrames && playing) {
            if (!steadyRef.current || steadyRef.current.canvas.width !== w || steadyRef.current.canvas.height !== h || steadyRef.current.frames !== steadyFrames) steadyRef.current = new Steadier(w, h, steadyFrames);
            steadyRef.current.apply(c);
            ctx.drawImage(steadyRef.current.canvas, 0, 0, w, h);
          } else steadyRef.current?.reset();
          // Music gains follow the playhead so fades, crossfades and the sound regions are audible in the preview.
          for (const [id, node] of musicNodes.current) {
            const m = timelineMusic.find((x) => x.id === id);
            node.gain.gain.value = m && !previewMutedRef.current ? musicGainAt(m, timelineMusic, playhead, musicEnd) * regionMusicGain(project.regions, m, playhead) : 0;
          }
          // So does the clip's own sound, where regions set its level (an element can't go above unity; export can).
          if (project.regions?.length) {
            const g = Math.min(1, cameraGainAt(project.regions, under.clip, playhead));
            if (Math.abs(v.volume - g) > 0.002) v.volume = g;
          }
        } catch {
          /* WebGL unavailable: fall back to the raw video element behind the canvas */
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [under, playhead, project, drawnView, labelArt, shortMode, activeShort, shortWindowClip, pictureView, pickingZoom, previewFrame, placed, logo, duration, windows, playing, rate, previewUrlFor, customLut, fileLuts, timelineMusic, musicEnd, zooms]);

  // Grade, crop and audio changes reach every clip of a joined run, so a hidden cut stays invisible.
  const update = (id: string, patch: Partial<Clip>) => setProject((p) => ({ ...p, clips: updateClip(p.clips, id, patch) }));
  // The clip the Crop-tab Window edits: the selected clip in the landscape, else the clip under the playhead in Short mode.
  const frameClip = shortMode ? under?.clip : current;
  // Window keys live on the clip for the landscape, but per-short in Short mode — a short frames itself (keys per clip, source seconds), without touching the clip or the landscape.
  const frameKeysOf = useCallback(
    (clipId: string | undefined): ReframeKey[] | undefined => {
      if (!clipId) return undefined;
      if (shortMode && activeShort) return activeShort.reframe?.[clipId];
      return project.clips.find((c) => c.id === clipId)?.reframe?.keys;
    },
    [shortMode, activeShort, project.clips],
  );
  const setFrameKeys = (clipId: string, keys: ReframeKey[]) => {
    if (shortMode && activeShort) {
      const map = { ...(activeShort.reframe ?? {}) };
      if (keys.length) map[clipId] = keys;
      else delete map[clipId];
      updateShort(activeShort.id, { reframe: Object.keys(map).length ? map : undefined });
    } else update(clipId, { reframe: keys.length ? { keys } : undefined });
  };
  /** Put the clips in shooting order by the chosen key, and report how many moved. */
  const orderClips = (by: ClipOrderBy) => {
    const rep = clipOrderReport(project.clips, project.media, by);
    const which = by === "recorded" ? "recorded" : "file-name";
    if (rep.inOrder) {
      setStatus(rep.known ? `Already in ${which} order` : `No clip has a ${by === "recorded" ? "recorded time" : "date in its name"} to order by`);
      return;
    }
    setProject((p) => ({ ...p, clips: orderClipsBy(p.clips, p.media, by) }));
    const tail = rep.known < rep.total ? ` · ${rep.total - rep.known} with no ${by === "recorded" ? "recorded time" : "date in the name"} left at the end` : "";
    setStatus(`${rep.moved} clip${rep.moved === 1 ? "" : "s"} moved into ${which} order${tail}`);
  };
  const nameOrder = useMemo(() => clipOrderReport(project.clips, project.media, "name"), [project.clips, project.media]);
  const recordedOrder = useMemo(() => clipOrderReport(project.clips, project.media, "recorded"), [project.clips, project.media]);
  /** A recording's wall-clock as yyyy-mm-dd hh:mm; read with UTC getters so the camera's own clock shows unshifted. */
  const fmtStamp = (ms: number) => {
    const d = new Date(ms), p = (n: number) => String(n).padStart(2, "0");
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
  };
  const mergeKind = current ? canMergeWithNext(project.clips, current.id) : null;
  const currentRun = current ? groupOf(project.clips, current.id) : [];
  const selectedRun = useMemo(() => new Set(selected ? groupOf(project.clips, selected) : []), [project.clips, selected]);
  /** For each clip bar: whether the next clip continues it, and how many clips its joined run spans (0 for a continuation). */
  const runInfo = useMemo(
    () =>
      placed.map((c, i) => {
        if (c.joinedToPrevious) return { joinsNext: !!placed[i + 1]?.joinedToPrevious, runCount: 0, runEnd: c.end };
        let k = i;
        while (placed[k + 1]?.joinedToPrevious) k++;
        return { joinsNext: k > i, runCount: k - i + 1, runEnd: placed[k].end };
      }),
    [placed],
  );
  const updateMusic = (id: string, patch: Partial<MusicTrack>) => setProject((p) => ({ ...p, music: p.music.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
  /* The song library: every song the project knows, its likes and whether the shuffle may place it (music-fill.ts). */
  const library = songLibrary(project, duration);
  const fill = fillSettings(project);
  const pool = fillPool(project);
  /** Lay the library's songs over the whole video in a fresh order (replacing the lanes); a seed makes the order repeatable for the tests. */
  const fillMusic = (seed?: number) => {
    const filled = fillProject(project, duration, seed === undefined ? Math.random : seededRng(seed));
    if (filled === project) return;
    setProject((p) => ({ ...p, music: filled.music }));
    setSelectedMusic(null);
    setStatus(`${describeFill(filled, duration)} — Shuffle again for another order, ⌘Z to go back`);
  };
  /** Every placement off the lanes; the songs stay in the library. */
  const clearMusic = () => {
    if (!project.music.length) return;
    setProject((p) => clearLanes(p));
    setSelectedMusic(null);
    setStatus(`The music lanes are empty — the ${library.length === 1 ? "song stays" : `${library.length} songs stay`} in the library; ⌘Z brings the placements back`);
  };
  /** Songs taken out of the project altogether: off the lanes, out of every short and the library. The files stay where they are. */
  const removeSongsFromProject = (ids: string[]) => {
    if (!ids.length) return;
    if (auditionRef.current && ids.includes(auditionRef.current.id)) stopAudition();
    if (selectedMusic && project.music.some((m) => m.id === selectedMusic && ids.includes(m.media))) setSelectedMusic(null);
    setProject((p) => removeSongs(p, ids));
    const one = ids.length === 1 ? project.media[ids[0]]?.name : null;
    setStatus(`${one ?? `${ids.length} songs`} removed from the project — the file${one ? " stays" : "s stay"} on disk; ⌘Z brings ${one ? "it" : "them"} back`);
  };
  const patchSongPrefs = (id: string, patch: Partial<SongPrefs>) => setProject((p) => setSongPrefsOf(p, id, patch));
  const patchFill = (patch: Partial<FillSettings>) => setProject((p) => setFillOf(p, patch));

  /* Sound regions: parts of the video mixed their own way (SoundRegion in project.ts); the list stays absent when empty. */
  const regions = project.regions ?? [];
  const withRegions = (p: Project, list: SoundRegion[]): Project => {
    if (list.length) return { ...p, regions: list };
    const { regions: gone, ...rest } = p;
    void gone;
    return rest;
  };
  /** A region's new span or levels; trimmed, it is held at its neighbours and inside the video. */
  const updateRegion = (id: string, patch: Partial<SoundRegion>) =>
    setProject((p) => {
      const all = p.regions ?? [];
      const r = all.find((x) => x.id === id);
      if (!r) return p;
      const next = clampSpan(all, { ...r, ...patch }, durationRef.current);
      return withRegions(p, tidySpans(all.map((x) => (x.id === id ? next : x)), durationRef.current));
    });
  /** A region slid along the lane to begin at `from`, its length kept, stopping at its neighbours. */
  const moveRegionTo = (id: string, from: number) =>
    setProject((p) => {
      const all = p.regions ?? [];
      const r = all.find((x) => x.id === id);
      if (!r) return p;
      const next = moveSpan(all, r, from, durationRef.current);
      return next === r ? p : withRegions(p, tidySpans(all.map((x) => (x.id === id ? next : x)), durationRef.current));
    });
  /** Work on a region: selected on its own, the Audio tab, and (for a click) the playhead at its start. */
  const selectRegion = (id: string | null, jump = false) => {
    setSelectedRegion(id);
    if (!id) return;
    setSelected(null);
    setSelectedMusic(null);
    setSelectedZoom(null);
    setTab("audio");
    const r = (projectRef.current?.regions ?? []).find((x) => x.id === id);
    if (jump && r) stepTo(r.from);
  };
  /** A new region with the video's sound only, kept off its neighbours; selected, with its settings open. Null when there is no room. */
  const addRegion = (from: number, to: number, preset: RegionPreset = "camera"): SoundRegion | null => {
    const end = durationRef.current;
    const all = projectRef.current?.regions ?? [];
    const made = fitSpan(all, newRegion(Math.max(0, from), Math.min(end, to), preset), end);
    if (!made) {
      setStatus("No room for a sound region there");
      return null;
    }
    setProject((p) => withRegions(p, tidySpans([...(p.regions ?? []), made], end)));
    selectRegion(made.id);
    setStatus(`${regionLabel(made)} from ${fmtTime(made.from)} to ${fmtTime(made.to)} — its levels are in the Audio tab; drag it on the Sound lane`);
    return made;
  };
  /** From the playhead to the next cut when that is within 30 s, else ten seconds. */
  const addRegionAtPlayhead = () => {
    const t = playheadRef.current, end = durationRef.current;
    const cut = visibleCuts(placed).find((c) => c > t + MIN_REGION_SECONDS);
    addRegion(t, cut !== undefined && cut - t <= 30 ? cut : Math.min(end, t + 10));
  };
  const addRegionOverClip = () => {
    const c = current ? placed.find((x) => x.id === current.id) : undefined;
    if (c) addRegion(c.start, c.end);
  };
  const removeRegion = (id: string) => {
    setProject((p) => withRegions(p, (p.regions ?? []).filter((r) => r.id !== id)));
    setSelectedRegion((s) => (s === id ? null : s));
  };
  const removeAllRegions = () => {
    setProject((p) => (p.regions?.length ? withRegions(p, []) : p));
    setSelectedRegion(null);
    setStatus("Every sound region removed — the clips and the music play at their own levels again");
  };
  /* Zooms: parts of the video pushed into a point of the picture (Zoom in project.ts); the list stays absent when empty. */
  // Takes absolute-timeline zooms and stores them tied to their clip; drops the key when none are left.
  const withZooms = (p: Project, absolute: Zoom[]): Project => {
    const list = anchorZooms(absolute, placeClips(p.clips));
    if (list.length) return { ...p, zooms: list };
    const { zooms: gone, ...rest } = p;
    void gone;
    return rest;
  };
  /** A zoom's new span, factor, centre or ease; trimmed, it is held at its neighbours and inside the video. */
  const updateZoom = (id: string, patch: Partial<Zoom>) =>
    setProject((p) => {
      const all = resolveZooms(p.zooms, placeClips(p.clips)); // work in absolute, re-anchor on write
      const z = all.find((x) => x.id === id);
      if (!z) return p;
      const next = clampSpan(all, { ...z, ...patch }, durationRef.current);
      return withZooms(p, tidySpans(all.map((x) => (x.id === id ? next : x)), durationRef.current));
    });
  const moveZoomTo = (id: string, from: number) =>
    setProject((p) => {
      const all = resolveZooms(p.zooms, placeClips(p.clips));
      const z = all.find((x) => x.id === id);
      if (!z) return p;
      const next = moveSpan(all, z, from, durationRef.current);
      return next === z ? p : withZooms(p, tidySpans(all.map((x) => (x.id === id ? next : x)), durationRef.current));
    });
  /** Work on a zoom: selected on its own, the Crop tab with Pick the area on, and (for a click) the playhead in its middle, where the push is full. */
  const selectZoom = (id: string | null, jump = false) => {
    setSelectedZoom(id);
    if (!id) return;
    setSelected(null);
    setSelectedMusic(null);
    setSelectedRegion(null);
    setPickArea(true);
    setTab("transform");
    const z = resolveZooms(projectRef.current?.zooms, placeClips(projectRef.current?.clips ?? [])).find((x) => x.id === id);
    if (jump && z) stepTo((z.from + z.to) / 2);
  };
  /** A new zoom of 1.5× on the centre, kept off its neighbours; selected with its area ready to pick. Null when there is no room. */
  const addZoom = (from: number, to: number): Zoom | null => {
    const end = durationRef.current;
    const all = resolveZooms(projectRef.current?.zooms, placeClips(projectRef.current?.clips ?? []));
    const made = fitSpan(all, newZoom(Math.max(0, from), Math.min(end, to)), end);
    if (!made) {
      setStatus("No room for a zoom there");
      return null;
    }
    setProject((p) => withZooms(p, tidySpans([...resolveZooms(p.zooms, placeClips(p.clips)), made], end)));
    selectZoom(made.id);
    setStatus(`Zoom ${zoomLabel(made)} from ${fmtTime(made.from)} to ${fmtTime(made.to)} — drag the box on the picture to the part to show, wheel to push further in; the Crop tab has the sliders`);
    return made;
  };
  /** From the playhead to the next cut when that is within 30 s, else four seconds; the playhead goes to its middle. */
  const addZoomAtPlayhead = () => {
    const t = playheadRef.current, end = durationRef.current;
    const cut = visibleCuts(placed).find((c) => c > t + MIN_REGION_SECONDS);
    const z = addZoom(t, cut !== undefined && cut - t <= 30 ? cut : Math.min(end, t + 4));
    if (z) stepTo((z.from + z.to) / 2);
  };
  const addZoomOverClip = () => {
    const c = current ? placed.find((x) => x.id === current.id) : undefined;
    if (!c) return;
    const z = addZoom(c.start, c.end);
    if (z) stepTo((z.from + z.to) / 2);
  };
  // Remove works on the stored (clip-tied) list directly — no re-anchoring needed.
  const dropZoom = (p: Project, keep: (z: Zoom) => boolean): Project => {
    const list = (p.zooms ?? []).filter(keep);
    if (list.length) return { ...p, zooms: list };
    const { zooms: gone, ...rest } = p;
    void gone;
    return rest;
  };
  const removeZoom = (id: string) => {
    setProject((p) => dropZoom(p, (z) => z.id !== id));
    setSelectedZoom((s) => (s === id ? null : s));
  };
  const removeAllZooms = () => {
    setProject((p) => (p.zooms?.length ? dropZoom(p, () => false) : p));
    setSelectedZoom(null);
    setStatus("Every zoom removed — the picture plays whole again");
  };
  const zoomActions = { addAtPlayhead: addZoomAtPlayhead };
  useEffect(() => {
    zoomActionsRef.current = zoomActions;
  });
  /** The regions' marks over a lane: hatched where that sound is off inside them, tinted where it is held at a level. */
  const regionTints = (which: "camera" | "music") =>
    regions.map((r) => {
      const level = which === "camera" ? r.camera : r.music;
      if (level === null) return null;
      return <div key={r.id} className={cn("pointer-events-none absolute inset-y-0 z-10 rounded-[2px]", level <= -60 ? "bg-[repeating-linear-gradient(135deg,rgba(63,178,127,0.45)_0_4px,transparent_4px_8px)]" : "bg-[#3fb27f]/20")} style={{ left: r.from * pxPerSec, width: Math.max(2, (r.to - r.from) * pxPerSec) }} title={`${regionLabel(r)}: ${which === "camera" ? "the video's sound" : "the music"} ${level <= -60 ? "is off here" : `is held at ${fmtDb(level)} here`}`} data-region-tint={r.id} data-region-tint-of={which} />;
    });
  /** The song being listened to on its own fades out and stops. */
  const stopAudition = () => {
    const a = auditionRef.current;
    auditionRef.current = null;
    setAuditioning(null);
    if (!a) return;
    const ctx = audioCtxRef.current;
    try {
      if (ctx) {
        a.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
        a.src.stop(ctx.currentTime + 0.4);
      } else a.src.stop();
    } catch {
      /* already stopped */
    }
  };
  /** Hear a stretch of a song on its own — from its drop when the beat is known — to decide how to like it; a second click stops it. */
  const listen = async (id: string) => {
    if (auditionRef.current?.id === id) return stopAudition();
    stopAudition();
    if (playing) setPlaying(false);
    const ctx = (audioCtxRef.current ??= new AudioContext());
    await ctx.resume();
    if (!musicBuffers.current.has(id)) {
      const f = await store.getFile(id);
      if (!f) return setError(`${project.media[id]?.name ?? "The song"} is not at hand — Locate it in the missing-files notice first.`);
      await decodeMusic(id, f);
    }
    const buf = musicBuffers.current.get(id);
    if (!buf) return;
    const drop = beatsOfSong(project, id)?.drop ?? null;
    const from = drop !== null && drop < buf.duration - 5 ? Math.max(0, drop - 2) : 0;
    const len = Math.max(0.5, Math.min(LISTEN_SECONDS, buf.duration - from));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    const level = dbToGain(soundLevels(project).music);
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + Math.min(0.3, len / 4));
    gain.gain.setValueAtTime(level, now + Math.max(0.3, len - 1));
    gain.gain.linearRampToValueAtTime(0, now + len);
    src.connect(gain).connect(ctx.destination);
    src.onended = () => {
      if (auditionRef.current?.src === src) {
        auditionRef.current = null;
        setAuditioning(null);
      }
    };
    src.start(0, from, len);
    auditionRef.current = { id, src, gain };
    setAuditioning(id);
    setStatus(`Listening to ${project.media[id]?.name ?? "the song"}${from > 0 && drop !== null ? ` from its drop at ${fmtTime(drop)}` : ""} — ${Math.round(len)} s; Listen again to stop`);
  };
  // Listening stops when the timeline plays, and when the editor goes away.
  useEffect(() => {
    if (!playing) return;
    const a = auditionRef.current;
    if (!a) return;
    auditionRef.current = null;
    setAuditioning(null);
    try {
      a.src.stop();
    } catch {
      /* already stopped */
    }
  }, [playing]);
  useEffect(
    () => () => {
      try {
        auditionRef.current?.src.stop();
      } catch {
        /* gone */
      }
    },
    [],
  );
  // Transitions live on the cut they lead into; selecting one parks the playhead on the cut so the preview shows its middle.
  const focusTransition = (incomingId: string | null) => {
    setSelectedTransition(incomingId);
    const w = windows.find((x) => x.incoming.id === incomingId);
    if (w) {
      setPlayhead(w.cut);
      setSeekToken((x) => x + 1);
    }
  };
  const addTransitionAtPlayhead = () => {
    const r = addTransitionAt(project.clips, playhead, project.transition);
    if (!r) return setError("Move the playhead at least 0.2 s inside a clip, or onto a cut, to add a transition.");
    const room = makeRoomForTransition(r.clips, r.incomingId, project.media);
    setProject((p) => ({ ...p, clips: room.clips }));
    setSelectedTransition(r.incomingId);
    if (room.trimmedOut + room.trimmedIn > 0) setStatus(roomNote(room.trimmedOut, room.trimmedIn));
  };
  /** What making room took from the clips' own footage, for the status. */
  const roomNote = (out: number, inn: number) => `Made room for the transition: ${out > 0 ? `${out.toFixed(1)} s off the end of the clip before` : ""}${out > 0 && inn > 0 ? " and " : ""}${inn > 0 ? `${inn.toFixed(1)} s off the start of the clip after` : ""} — the footage plays under the transition; ⌘Z undoes it`;
  const changeTransition = (patch: Partial<Transition>) => {
    let made: { trimmedOut: number; trimmedIn: number } | null = null;
    setProject((p) => {
      const tr = { ...p.transition, ...patch };
      if (!selectedTransition) return { ...p, transition: tr };
      const room = makeRoomForTransition(setTransition(p.clips, selectedTransition, tr), selectedTransition, p.media);
      if (room.trimmedOut + room.trimmedIn > 0) made = room;
      return { ...p, transition: tr, clips: room.clips };
    });
    if (made) setStatus(roomNote((made as { trimmedOut: number; trimmedIn: number }).trimmedOut, (made as { trimmedOut: number; trimmedIn: number }).trimmedIn));
  };
  /** Room for one cut's transition from the clips' own ends, by the button on its note. */
  const makeRoomAt = (incomingId: string) => {
    const room = makeRoomForTransition(project.clips, incomingId, project.media);
    if (room.trimmedOut + room.trimmedIn <= 0) return setStatus("No more room can be made: each clip keeps at least the transition's length");
    setProject((p) => ({ ...p, clips: room.clips }));
    setStatus(roomNote(room.trimmedOut, room.trimmedIn));
  };
  // Opening a title also parks the playhead where it is fully faded in, so the preview shows what you are editing.
  const focusTitle = (t: Title | null) => {
    setSelectedTitle(t?.id ?? null);
    if (t) {
      setPlayhead(Math.min(duration, t.start + Math.min(t.fade, t.duration / 2)));
      setSeekToken((x) => x + 1);
    }
  };
  /** In Short mode a new title belongs to the short and starts inside it. */
  const titleAt = () => (shortMode && activeShort ? Math.min(Math.max(playhead, activeShort.from), Math.max(activeShort.from, activeShort.to - 0.5)) : playhead);
  const tagForShort = (t: Title): Title => (shortMode && activeShort ? { ...t, short: activeShort.id } : t);
  const untag = (t: Title): Title => {
    const { short, ...rest } = t;
    void short;
    return rest;
  };
  const parseWordAt = (s: string) => {
    const list = s.split(/[\s,;]+/).map(Number).filter((v) => Number.isFinite(v) && v >= 0);
    return list.length ? list : undefined;
  };
  const addTitle = (kind: Title["kind"], text?: string, subtitle?: string) => {
    const t = tagForShort(newTitle(kind, kind === "intro" && !shortMode ? 0 : titleAt(), text ?? ( kind === "intro" ? project.name : kind === "lowerThird" ? "Location" : kind === "hook" ? "Wait for it" : kind === "caption" ? "Caption" : "Title"), subtitle ?? (kind === "intro" ? new Date().toLocaleDateString() : "")));
    setProject((p) => ({ ...p, titles: [...p.titles, t] }));
    focusTitle(t);
  };
  const templateJsonInput = useRef<HTMLInputElement>(null);
  const relinkInput = useRef<HTMLInputElement>(null);
  const [importReplace, setImportReplace] = useState(false);
  // When on, importing a template never touches the intro — its scenes, order, look and card are left exactly as they are.
  const [importKeepIntro, setImportKeepIntro] = useState(false);
  /** The template as the mode sees it: one short alone in Short mode, else the landscape edit (never a short's titles). */
  const templateData = () => (shortMode && activeShort ? shortTemplate(project, activeShort) : videoTemplate(landscape));
  const downloadTemplate = () => {
    const blob = new Blob([JSON.stringify(templateData(), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const stem = project.name.replace(/[^\w-]+/g, "-") || "video";
    a.download = `${stem}${shortMode && activeShort ? `-${shortStem(shortIndex, activeShort).replace(/[^\w-]+/g, "-")}` : ""}-template.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  /** A filled template: titles replace or join the current ones, and the intro section (if any) is applied too. */
  const importTemplateJson = (file: File) => file.text().then((text) => importTemplateText(text, file.name));
  const importTemplateText = async (text: string, fileName: string) => {
    try {
      if (shortMode && activeShort) {
        // A short's template: the titles are read against the short alone and land inside it, tagged as its own.
        const x = activeShort;
        const parsed = parseTemplateImport(text, shortTemplateProject(project, x));
        const mapped = titlesIntoShort(parsed.titles, x);
        // The short's labels: placed inside it and tagged as its own, with whatever art they brought.
        const pictures = await checkImportedLabels(parsed.labels, parsed.warnings);
        const mappedLabels = pictures ? labelsIntoShort(pictures.labels, x) : [];
        if (mapped.length || pictures)
          setProject((p) => {
            const next = mapped.length ? { ...p, titles: [...(importReplace ? p.titles.filter((t) => t.short !== x.id) : p.titles), ...mapped] } : p;
            return pictures ? withLabels(next, [...(importReplace ? (next.labels ?? []).filter((l) => l.short !== x.id) : (next.labels ?? [])), ...mappedLabels], { ...(next.art ?? {}), ...pictures.art }) : next;
          });
        if (mapped[0]) setSelectedTitle(mapped[0].id);
        setStatus(`Imported ${mapped.length} title${mapped.length === 1 ? "" : "s"}${pictures ? ` and ${mappedLabels.length} label${mappedLabels.length === 1 ? "" : "s"}` : ""} into ${x.name} from ${fileName}${parsed.intro ? " — the intro section was left alone, a short has none" : ""}${parsed.warnings.length ? ` with ${parsed.warnings.length} note${parsed.warnings.length === 1 ? "" : "s"}` : ""}`);
        if (parsed.warnings.length) setError(`Import notes: ${parsed.warnings.join(" · ")}`);
        return;
      }
      const { titles, intro, labels: labelsPart, warnings } = parseTemplateImport(text, project);
      let next: Project = titles.length ? { ...project, titles: importReplace ? titles : [...project.titles, ...titles] } : project;
      const notes: string[] = [];
      if (titles.length) notes.push(`${titles.length} title${titles.length === 1 ? "" : "s"}`);
      // Labels: the landscape edit's are replaced or joined; the shorts' own stay.
      const pictures = await checkImportedLabels(labelsPart, warnings);
      if (pictures && (pictures.labels.length || importReplace)) {
        next = withLabels(next, [...(importReplace ? (next.labels ?? []).filter((l) => l.short) : (next.labels ?? [])), ...pictures.labels], { ...(next.art ?? {}), ...pictures.art });
        if (pictures.labels.length) notes.push(`${pictures.labels.length} label${pictures.labels.length === 1 ? "" : "s"}`);
      }
      let makeScenes = 0;
      if (intro && importKeepIntro) {
        notes.push("intro left unchanged");
      } else if (intro) {
        if (!intro.enabled) {
          if (hasIntro(next.clips)) notes.push("intro removed");
          next = { ...next, clips: removeIntro(next.clips) };
        } else {
          next = { ...next, intro: intro.settings };
          if (intro.moments.length) {
            next = { ...next, clips: buildIntro(next, intro.moments, sceneSecondsFor(next)) };
            notes.push(`intro from ${intro.moments.length} named moment${intro.moments.length === 1 ? "" : "s"}`);
          } else if (hasIntro(next.clips)) {
            next = { ...next, clips: restyleIntro(next) };
            notes.push(`intro restyled (${introStyle(next.intro.style).name})`);
          } else makeScenes = intro.scenes;
        }
      }
      const delta = introLength(next.clips) - introLength(project.clips);
      setProject(shiftAfterIntro(next, delta));
      if (titles[0]) setSelectedTitle(titles[0].id);
      if (makeScenes) {
        setIntroCount(makeScenes);
        notes.push(`intro of ${makeScenes} scenes being made`);
        void makeIntro(makeScenes, next);
      }
      if (intro && !titles.length) setTab("intro");
      setStatus(`Imported ${notes.join(", ") || "nothing new"} from ${fileName}${warnings.length ? ` with ${warnings.length} note${warnings.length === 1 ? "" : "s"}` : ""}`);
      if (warnings.length) setError(`Import notes: ${warnings.join(" · ")}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const removeTitle = (id: string) => {
    setProject((p) => ({ ...p, titles: p.titles.filter((x) => x.id !== id) }));
    setSelectedTitle((s) => (s === id ? null : s));
  };
  const patchTitle = (id: string, patch: Partial<Title>) => setProject((p) => ({ ...p, titles: p.titles.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));

  /* ---- labels: pictures on the video */
  const r3 = (v: number) => Math.round(v * 1e3) / 1e3;
  // Opening a label parks the playhead where it is fully in, so the preview shows it and it can be dragged into place.
  const focusLabel = (l: Label | null) => {
    setSelectedLabel(l?.id ?? null);
    if (l) {
      // The one thing selected, so Delete takes the label and nothing else.
      setSelected(null);
      setSelectedMusic(null);
      setSelectedRegion(null);
      setSelectedZoom(null);
      setPlayhead(Math.min(duration, l.start + Math.min(l.fade, l.duration / 2)));
      setSeekToken((x) => x + 1);
    }
  };
  /** A new label at the playhead, five seconds long or to the end of the video (or of the short it belongs to). */
  const labelHere = (source: { art: string } | { media: string }): Label => {
    const start = titleAt();
    const end = shortMode && activeShort ? activeShort.to : duration;
    const length = Math.max(MIN_LABEL_SECONDS, Math.min(5, end - start > MIN_LABEL_SECONDS ? end - start : 5));
    return { ...newLabel(source, r3(start)), duration: r3(length), fade: Math.min(0.4, length / 2), ...(shortMode && activeShort ? { short: activeShort.id } : {}) };
  };
  const artMeta = (a: LoadedArt) => ({ width: a.width, height: a.height, ...(a.seconds ? { seconds: r3(a.seconds) } : {}) });
  /** Art kept in the project (SVG markup or base64): decoded first, so only a picture that draws becomes a label. */
  const addLabelArt = async (art: Pick<LabelArt, "type" | "data">, name: string): Promise<string> => {
    const key = artKey(art.type, art.data), src = `art:${key}`;
    const loaded = labelArtRef.current.get(src) ?? (await loadArt(art));
    setLabelArt((prev) => (prev.has(src) ? prev : new Map(prev).set(src, loaded)));
    const l = labelHere({ art: key });
    setProject((p) => withLabels(p, [...(p.labels ?? []), l], { ...(p.art ?? {}), [key]: p.art?.[key] ?? { name: uniqueArtName(Object.values(p.art ?? {}).map((a) => a.name), name), ...art, ...artMeta(loaded) } }));
    setTab("titles");
    focusLabel(l);
    setStatus(loaded.note ?? `Label added at ${fmtTime(l.start)}: drag it on the preview to place it`);
    return l.id;
  };
  /** A picture from disk: remembered by its handle like the logo and the music; without a handle, a small one is kept in the project. */
  const addLabelFile = async (h: File | FileSystemFileHandle): Promise<string | null> => {
    try {
      const f = h instanceof File ? h : await h.getFile();
      if (!artTypeOf(f)) throw new Error(`${f.name} is not an SVG, PNG, JPEG, WebP or GIF.`);
      if (h instanceof File && f.size <= MAX_ART_BYTES) return await addLabelArt(await fileArt(f), f.name.replace(/\.[a-z0-9]+$/i, ""));
      const loaded = await loadArt(f);
      const id = newId();
      store.registerFile(id, h);
      setLabelArt((prev) => new Map(prev).set(`media:${id}`, loaded));
      const where = (await store.whereIs(h)) ?? undefined;
      const l = labelHere({ media: id });
      setProject((p) => withLabels({ ...p, media: { ...p.media, [id]: { id, name: f.name, size: f.size, duration: 0, width: loaded.width, height: loaded.height, ...(where ? { where } : {}) } } }, [...(p.labels ?? []), l]));
      void store.persistHandles(project.id);
      setTab("titles");
      focusLabel(l);
      setStatus(loaded.note ?? `Label added at ${fmtTime(l.start)}: drag it on the preview to place it`);
      return l.id;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  };
  const pickLabel = async () => {
    const picker = (window as unknown as { showOpenFilePicker?: (o: unknown) => Promise<FileSystemFileHandle[]> }).showOpenFilePicker;
    if (!picker) return void labelInput.current?.click();
    try {
      const [h] = await picker({ multiple: false, types: [{ description: "Image, SVG or GIF", accept: { "image/*": [".svg", ".png", ".jpg", ".jpeg", ".webp", ".gif"] } }] });
      if (h) await addLabelFile(h);
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError(e instanceof Error ? e.message : String(e));
    }
  };
  /** SVG markup, a data URI or bare base64, typed or pasted. */
  const addLabelText = async (text: string, name = "Pasted art"): Promise<string | null> => {
    const parsed = parseArtSource(text);
    if (typeof parsed === "string") return (setError(`That cannot be used as a label: ${parsed}.`), null);
    try {
      const id = await addLabelArt(parsed, name);
      setLabelPaste(null);
      return id;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  };
  /** The pictures an export of `p` needs, every one loaded: a label that cannot be drawn stops the export with its name rather than being left out of the file. */
  const artFor = async (p: Project): Promise<LabelArtMap> => {
    const map = new Map(labelArtRef.current);
    for (const l of p.labels ?? []) {
      const src = labelSource(l);
      if (map.has(src)) continue;
      const source = l.art ? p.art?.[l.art] : await store.getFile(l.media ?? "");
      if (!source) throw new Error(`The picture of the label “${labelName(p, l)}” is not at hand: locate its file (see the missing-files notice) or remove the label.`);
      try {
        map.set(src, await loadArt(source));
      } catch (e) {
        throw new Error(`The picture of the label “${labelName(p, l)}” cannot be drawn: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return map;
  };
  const patchLabel = (id: string, patch: Partial<Label>) => setProject((p) => withLabels(p, (p.labels ?? []).map((x) => (x.id === id ? (normalizeLabel({ ...x, ...patch }) ?? x) : x))));
  const removeLabel = (id: string) => {
    setProject((p) => withLabels(p, (p.labels ?? []).filter((x) => x.id !== id)));
    setSelectedLabel((x) => (x === id ? null : x));
  };
  /** The art a filled template brought: each new picture is decoded, and a label whose picture will not draw is left out with a note. */
  const checkImportedLabels = async (imp: LabelsImport | null, warnings: string[]): Promise<LabelsImport | null> => {
    if (!imp) return null;
    const art: Record<string, LabelArt> = {};
    const bad = new Set<string>();
    for (const [key, a] of Object.entries(imp.art)) {
      try {
        const src = `art:${key}`;
        const loaded = labelArtRef.current.get(src) ?? (await loadArt(a));
        setLabelArt((prev) => (prev.has(src) ? prev : new Map(prev).set(src, loaded)));
        art[key] = { ...a, ...artMeta(loaded) };
        if (loaded.note) warnings.push(`label art "${a.name}": ${loaded.note}`);
      } catch (e) {
        bad.add(key);
        warnings.push(`label art "${a.name}": ${e instanceof Error ? e.message : String(e)} Its label${imp.labels.filter((l) => l.art === key).length === 1 ? " was" : "s were"} skipped`);
      }
    }
    return { labels: imp.labels.filter((l) => !l.art || !bad.has(l.art)), art };
  };
  // Dragging a label's bar on the timeline: the middle moves it, an edge trims it, a click opens it.
  const onLabelBarDown = (e: React.PointerEvent<HTMLElement>, l: Label) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const edge = Math.min(8, r.width / 3);
    labelBarRef.current = { id: l.id, mode: e.clientX - r.left < edge ? "start" : r.right - e.clientX < edge ? "end" : "move", x: e.clientX, start: l.start, duration: l.duration, patch: null };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onLabelBarMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = labelBarRef.current;
    if (!d || (!d.patch && Math.abs(e.clientX - d.x) < 3)) return;
    const dt = (e.clientX - d.x) / pxPerSec, end = durationRef.current || d.start + d.duration;
    let start = d.start, length = d.duration;
    if (d.mode === "move") start = Math.max(0, Math.min(d.start + dt, Math.max(0, end - d.duration)));
    else if (d.mode === "start") {
      start = Math.max(0, Math.min(d.start + dt, d.start + d.duration - MIN_LABEL_SECONDS));
      length = d.start + d.duration - start;
    } else length = Math.max(MIN_LABEL_SECONDS, Math.min(d.duration + dt, Math.max(MIN_LABEL_SECONDS, end - d.start)));
    d.patch = { start: r3(start), duration: r3(length) };
    setLabelDrag({ id: d.id, patch: d.patch });
  };
  const onLabelBarUp = () => {
    const d = labelBarRef.current;
    labelBarRef.current = null;
    if (!d) return;
    setLabelDrag(null);
    if (d.patch) return patchLabel(d.id, d.patch);
    const l = (projectRef.current?.labels ?? []).find((x) => x.id === d.id);
    if (l) {
      setTab("titles");
      focusLabel(l);
    }
  };
  // Dragging the selected label on the preview moves it: its offsets from its grid position follow the pointer.
  const onLabelBoxDown = (e: React.PointerEvent<HTMLElement>, l: Label) => {
    e.stopPropagation();
    const frame = e.currentTarget.parentElement?.getBoundingClientRect();
    if (e.button !== 0 || !frame?.width) return;
    labelBoxRef.current = { id: l.id, x: e.clientX, y: e.clientY, offsetX: l.offsetX, offsetY: l.offsetY, w: frame.width, h: frame.height, patch: null };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onLabelBoxMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = labelBoxRef.current;
    if (!d) return;
    const clamp = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 1e4) / 1e4;
    d.patch = { offsetX: clamp(d.offsetX + (e.clientX - d.x) / d.w), offsetY: clamp(d.offsetY + (e.clientY - d.y) / d.h) };
    setLabelDrag({ id: d.id, patch: d.patch });
  };
  const onLabelBoxUp = () => {
    const d = labelBoxRef.current;
    labelBoxRef.current = null;
    if (!d) return;
    setLabelDrag(null);
    if (d.patch) patchLabel(d.id, d.patch);
  };

  /* ------------------------------------------------------------------ intro */
  const introReg = useMemo(() => introRegion(placed), [placed]);
  // Where on the ORIGINAL footage each intro scene was borrowed from: map the scene's source range back onto the main
  // (non-intro) clip it was lifted from, in full-timeline seconds. A scene whose source clip is gone is dropped.
  const introSources = useMemo(() => {
    if (!introReg) return [] as { id: string; n: number; from: number; to: number }[];
    const mains = placed.filter((c) => !c.introRole);
    return introReg.scenes
      .map((s, i) => {
        const c = mains.find((m) => m.media === s.media && s.in >= m.in - 1e-3 && s.in < m.out - 1e-6);
        if (!c) return null;
        const sp = clipSpeed(c);
        const from = c.start + (s.in - c.in) / sp;
        const to = Math.min(c.end, c.start + (s.out - c.in) / sp);
        return { id: s.id, n: i + 1, from, to: Math.max(to, from + 1e-3) };
      })
      .filter((x): x is { id: string; n: number; from: number; to: number } => !!x);
  }, [introReg, placed]);
  /** Scenes are read from the proxy when there is one (quick), else from the recording. */
  const fileForIntro = useCallback(
    async (mediaId: string) => {
      const px = projectRef.current?.proxies[mediaId];
      if (px?.ready && px.file) {
        const f = await store.proxyFile(px.file);
        if (f && f.size > 0) return f;
      }
      return store.getFile(mediaId);
    },
    [store],
  );
  /** What the picker can afford: scanning decodes small frames, cheap from proxies, slow from 8K originals. */
  const scanPlan = useMemo(() => {
    const main = mainClips(placed);
    if (!main.length) return null;
    const proxied = main.every((c) => project.proxies[c.media]?.ready);
    const maxH = Math.max(0, ...main.map((c) => project.media[c.media]?.height ?? 0));
    if (proxied) return { perWindow: 5, hint: "Scanned from the proxies, five candidates per scene — quick." };
    if (maxH <= 2160) return { perWindow: 3, hint: "No proxies yet: three candidates per scene are decoded from the recordings." };
    return { perWindow: 1, hint: "Without proxies, 8K recordings are too slow to scan, so the scenes are spaced evenly across the footage. Render proxies (in the preview's size menu) and make the intro again to pick the lively moments." };
  }, [placed, project.proxies, project.media]);
  /** Replace the clips through an intro operation; titles and the export range move with the drive. */
  // When the intro grows or shrinks, the footage after it slides along the timeline. If the playhead is in that main
  // video, move it by the same amount so it stays locked to the same frame — otherwise "Use this moment" and retiming
  // a scene would appear to step playback backwards. A playhead inside the intro is left where it is.
  const keepFootageUnderPlayhead = (oldIntroEnd: number, delta: number) => {
    if (!delta) return;
    const ph = playheadRef.current;
    if (ph >= oldIntroEnd - 1e-3) {
      setPlayhead(Math.max(0, Math.min(durationRef.current + delta, ph + delta)));
      setSeekToken((x) => x + 1);
    }
  };
  const applyIntro = (fn: (p: Project) => Clip[] | null, failure?: string) => {
    const clips = fn(project);
    if (!clips) {
      if (failure) setError(failure);
      return;
    }
    const oldIntroEnd = introLength(project.clips);
    const delta = introLength(clips) - oldIntroEnd;
    setProject((p) => shiftAfterIntro({ ...p, clips }, delta));
    keepFootageUnderPlayhead(oldIntroEnd, delta);
  };
  const setIntro = (patch: Partial<IntroSettings>) => {
    const next: Project = { ...project, intro: { ...project.intro, ...patch } };
    const clips = hasIntro(next.clips) ? restyleIntro(next) : next.clips;
    const oldIntroEnd = introLength(project.clips);
    const delta = introLength(clips) - oldIntroEnd;
    setProject(shiftAfterIntro({ ...next, clips }, delta));
    keepFootageUnderPlayhead(oldIntroEnd, delta);
  };
  // "Use this moment": lift a scene from the frame under the playhead into the intro (starting one if there is none),
  // without interrupting playback. The playhead rides along so the picture carries on from the same place.
  const useThisMoment = () => {
    const at = playheadRef.current;
    const clips = addSceneAt(project, at);
    if (!clips) {
      setError("Move the playhead into the main video (past the intro) to lift a scene from there.");
      return;
    }
    const oldIntroEnd = introLength(project.clips);
    const delta = introLength(clips) - oldIntroEnd;
    setProject((p) => shiftAfterIntro({ ...p, clips }, delta));
    keepFootageUnderPlayhead(oldIntroEnd, delta);
    const n = introRegion(placeClips(clips))?.scenes.length ?? 0;
    setStatus(`Scene ${n} added from ${fmtTime(at)}${playing ? " — playback keeps going" : ""}. Swap, reorder or retime it below.`);
  };
  const atIntroEnd = introReg ? introReg.end : 0;
  const canUseMoment = mainClips(placed).length > 0 && playhead >= atIntroEnd - 1e-3;
  // Lift one scene of `seconds` from the frame at timeline time `at` into the intro (riding the playhead along, never pausing).
  const liftScene = (at: number, seconds: number, note: string) => {
    const clips = addSceneAt(project, at, seconds);
    if (!clips) {
      setGrabStart(null);
      setError("Move the playhead into the main video (past the intro) to lift a scene from there.");
      return;
    }
    const oldIntroEnd = introLength(project.clips);
    const delta = introLength(clips) - oldIntroEnd;
    setProject((p) => shiftAfterIntro({ ...p, clips }, delta));
    keepFootageUnderPlayhead(oldIntroEnd, delta);
    setGrabStart(null);
    const n = introRegion(placeClips(clips))?.scenes.length ?? 0;
    setStatus(`Scene ${n} added from ${fmtTime(at)} (${fmtTime(seconds)})${note}${playing ? " — playback keeps going" : ""}. Swap, reorder or retime it below.`);
  };
  // A: arm an intro grab at the playhead, then (a second A) take the span from there to the playhead as one scene — the
  // scene lifts from a single clip, so a span that runs past the clip's end stops there. The intro belongs to the landscape edit.
  const grabScene = () => {
    if (shortMode) return;
    const introEnd = introLength(project.clips);
    const t = Math.max(0, Math.min(durationRef.current, playheadRef.current));
    if (grabStart == null) {
      if (!mainClips(placeClips(project.clips)).length) {
        setError("Add recordings first — the intro is cut from them.");
        return;
      }
      if (t < introEnd - 1e-3) {
        setError("Move the playhead into the main video (past the intro) to arm an intro grab there.");
        return;
      }
      setGrabStart(t);
      setStatus(`Intro grab armed at ${fmtTime(t)} — press A at its end, or pause / move to take ${fmtTime(sceneSecondsFor(project))}. Esc cancels.`);
      return;
    }
    const a = Math.min(grabStart, t), b = Math.max(grabStart, t);
    const under = mainClips(placeClips(project.clips)).find((c) => a >= c.start && a < c.end);
    if (!under) {
      setGrabStart(null);
      setError("The grab start was not over the main video.");
      return;
    }
    const end = Math.min(b, under.end);
    const style = introStyle(project.intro.style);
    liftScene(a, Math.max(minSceneSeconds(style), end - a), end < b - 1e-3 ? " — trimmed to the clip's end" : "");
  };
  // A pause or a seek while a grab is armed finishes it at the default scene length instead of waiting for the end key.
  const settleGrab = () => {
    if (grabStart == null) return false;
    liftScene(grabStart, sceneSecondsFor(project), "");
    return true;
  };
  const cancelGrab = () => {
    if (grabStart == null) return false;
    setGrabStart(null);
    setStatus("Intro grab cancelled");
    return true;
  };
  // The key handler, stepTo and the scrub read these through the ref so they always see fresh state (the key-handler
  // effect does not depend on grabStart). Rebuilt every render, like trimActions.
  useEffect(() => {
    grabActionsRef.current = { grab: grabScene, cancel: cancelGrab, settle: settleGrab };
  });
  // Pausing (space, or playback reaching the end) settles an armed grab; deferred so the setState is not synchronous in the effect.
  useEffect(() => {
    if (playing) return;
    let active = true;
    queueMicrotask(() => {
      if (active) grabActionsRef.current.settle();
    });
    return () => {
      active = false;
    };
  }, [playing]);
  // Drop the dragged scene where the indicator shows; dropping on the title card sends it to the end.
  const dropScene = () => {
    const d = sceneDrag;
    setSceneDrag(null);
    if (!d || d.overId === null || d.overId === d.id) return;
    const scenes = introReg?.scenes ?? [];
    const idx = scenes.findIndex((c) => c.id === d.overId);
    const beforeId = idx < 0 ? null : d.after ? scenes[idx + 1]?.id ?? null : scenes[idx].id;
    applyIntro((p) => reorderScene(p, d.id, beforeId));
  };
  // Shared drag wiring so the list (reads top/bottom) and the grid (reads left/right) reorder the same way.
  const sceneDragStart = (id: string) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", id);
      setSceneDrag({ id, overId: null, after: false });
    },
    onDragEnd: () => setSceneDrag(null),
  });
  const sceneDropTarget = (id: string, isCard: boolean, axis: "x" | "y") => ({
    onDragOver: (e: React.DragEvent) => {
      if (!sceneDrag || sceneDrag.id === id) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const r = e.currentTarget.getBoundingClientRect();
      const after = isCard ? false : axis === "x" ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
      if (sceneDrag.overId !== id || sceneDrag.after !== after) setSceneDrag({ ...sceneDrag, overId: id, after });
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      dropScene();
    },
  });
  const setIntroView = (v: "list" | "grid") => {
    setIntroSceneView(v);
    try {
      localStorage.setItem("bench:introSceneView", v);
    } catch {
      /* private mode */
    }
  };
  // The opening reveal (project.opening): pick a shape or clear it; the duration stays when switching shapes.
  const setOpeningKind = (kind: OpeningKind | "none") =>
    setProject((p) => {
      if (kind === "none") {
        if (!p.opening) return p;
        const next = { ...p };
        delete next.opening;
        return next;
      }
      return { ...p, opening: { kind, duration: p.opening?.duration ?? DEFAULT_OPENING.duration } };
    });
  const setOpeningDuration = (d: number) =>
    setProject((p) => (p.opening ? { ...p, opening: { ...p.opening, duration: Math.min(5, Math.max(0.1, d || DEFAULT_OPENING.duration)) } } : p));
  const setCard = (patch: Partial<IntroCard>) => setIntro({ card: { ...project.intro.card, ...patch } });
  const introCard = cardSettings(project.intro.card);
  const stopMin = project.stops?.minSeconds ?? stopDefaults.minSeconds;
  const stopMargin = project.stops?.margin ?? stopDefaults.margin;
  const setStopSettings = (patch: Partial<{ minSeconds: number; margin: number }>) => {
    if (project.stops) setProject((p) => (p.stops ? { ...p, stops: { ...p.stops, ...patch } } : p));
    else setStopDefaults((d) => ({ ...d, ...patch }));
  };
  const stops = useMemo(() => (project.stops ? stopsOnTimeline(project.clips, project.stops) : []), [project.clips, project.stops]);
  const isSkipped = (key: string) => skippedStops.scannedAt === project.stops?.scannedAt && skippedStops.keys.includes(key);
  const activeStops = stops.filter((st) => !isSkipped(stopKey(st)));
  const toggleStop = (key: string) => {
    const at = project.stops?.scannedAt ?? 0;
    setSkippedStops((k) => {
      const keys = k.scannedAt === at ? k.keys : [];
      return { scannedAt: at, keys: keys.includes(key) ? keys.filter((x) => x !== key) : [...keys, key] };
    });
  };
  /** Scan every recording on the timeline for stretches where the picture stands still; proxies when there are any. */
  const scanStops = async () => {
    if (job) return;
    const ids = [...new Set(placed.filter((c) => !c.introRole).map((c) => c.media))];
    if (!ids.length) return setError("Add recordings first — stops are found in them.");
    const abort = new AbortController();
    const totals = ids.map((id) => project.media[id]?.duration ?? 0);
    const grand = totals.reduce((a, b) => a + b, 0) || 1;
    setJob({ kind: "stops", label: "Finding stops", message: "", fraction: 0, abort });
    const runs: Record<string, Still[]> = {}, thresholds: Record<string, number> = {};
    try {
      let before = 0;
      for (let k = 0; k < ids.length; k++) {
        const id = ids[k];
        const f = await fileForIntro(id);
        if (!f) continue;
        const name = project.media[id]?.name ?? id;
        const proxy = !!projectRef.current?.proxies[id]?.ready;
        const trace = await scanMotion(f, {
          step: DEFAULT_STOPS.step,
          signal: abort.signal,
          onProgress: (sec, total) => setJob((j) => (j ? { ...j, message: `${name}${proxy ? " (proxy)" : ""} · ${fmtTime(sec)} of ${fmtTime(total)}`, fraction: Math.min(1, (before + sec) / grand) } : j)),
        });
        thresholds[id] = stillThreshold(trace.scores);
        runs[id] = stillRuns(trace, thresholds[id]);
        before += totals[k];
      }
      const scan: StopScan = { step: DEFAULT_STOPS.step, runs, thresholds, minSeconds: stopMin, margin: stopMargin, scannedAt: Date.now() };
      const found = stopsOnTimeline(project.clips, scan);
      setProject((p) => ({ ...p, stops: scan }));
      setStatus(found.length ? `${found.length} stop${found.length === 1 ? "" : "s"} of ${stopMin} s or more, ${fmtTime(stopsTotal(found))} to cut — tick or untick them in Trim, then Cut out` : `No stops of ${stopMin} s or more found`);
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError(`Couldn't scan for stops: ${(e as Error).message}`);
    } finally {
      setJob(null);
    }
  };
  const cutStops = () => {
    if (!activeStops.length) return;
    const total = stopsTotal(activeStops);
    setProject((p) => ({ ...p, clips: cutOutStops(p.clips, activeStops) }));
    setSelected(null);
    setSelectedTransition(null);
    setStatus(`Cut out ${activeStops.length} stop${activeStops.length === 1 ? "" : "s"}, ${fmtTime(total)} shorter`);
  };
  const makeIntro = async (count = introCount, base: Project = project) => {
    const main = mainClips(placeClips(base.clips));
    if (!main.length) return setError("Add recordings first — the intro is cut from them.");
    if (job) return;
    const seconds = sceneSecondsFor(base);
    const need = sceneFootage(introStyleFor(base), seconds);
    const perWindow = introScan ? (scanPlan?.perWindow ?? 1) : 1;
    let windows = introCandidates(main, count, perWindow, need);
    if (perWindow > 1) {
      const abort = new AbortController();
      setJob({ kind: "intro", label: "Looking for lively moments", message: `${windows.flat().length} candidates`, fraction: 0, abort });
      try {
        const stats = await scanMoments(fileForIntro, base, windows, { signal: abort.signal, onProgress: (d, n) => setJob((j) => (j ? { ...j, fraction: d / n } : j)) });
        windows = scoreMoments(windows, stats);
      } catch (e) {
        if ((e as DOMException).name === "AbortError") {
          setJob(null);
          return;
        }
        setStatus("Couldn't scan the footage; spacing the scenes evenly instead.");
      } finally {
        setJob(null);
      }
    }
    const moments = pickMoments(windows);
    const clips = buildIntro(base, moments, seconds);
    const delta = introLength(clips) - introLength(base.clips);
    setProject((p) => shiftAfterIntro({ ...p, clips }, delta));
    setSelected(null);
    setSelectedTransition(null);
    setPlayhead(0);
    setSeekToken((x) => x + 1);
    setTab("intro");
    setStatus(`Intro: ${moments.length} scenes ${perWindow > 1 ? "picked for motion and contrast" : "spaced evenly across the footage"}, ${introStyle(base.intro.style).name} look — swap, reorder or retime them below.`);
  };
  const previewIntro = () => {
    if (!introReg) return;
    stopAtRef.current = introReg.end;
    setPlayhead(0);
    setSeekToken((x) => x + 1);
    setPlaying(true);
  };
  // Thumbnails of the scenes in the chosen look, re-rendered when a scene, the look or the card text changes.
  const thumbKey = introReg ? [...introReg.scenes, ...(introReg.card ? [introReg.card] : [])].map((c) => `${c.id}:${c.in.toFixed(2)}:${c.out.toFixed(2)}`).join("|") + `@${project.intro.style}@${JSON.stringify(project.intro.card)}@${project.intro.outro ?? "look"}@${project.name}` : "";
  useEffect(() => {
    if (!thumbKey) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      const p = projectRef.current;
      const region = p ? introRegion(placeClips(p.clips)) : null;
      if (!p || !region) return;
      renderSceneThumbs(fileForIntro, p, [...region.scenes, ...(region.card ? [region.card] : [])], 72, abort.signal)
        .then((m) => {
          if (abort.signal.aborted) {
            for (const u of m.values()) URL.revokeObjectURL(u);
            return;
          }
          setThumbs((old) => {
            for (const u of old.values()) URL.revokeObjectURL(u);
            return m;
          });
        })
        .catch(() => undefined);
    }, 400);
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [thumbKey, fileForIntro]);

  // Exposed for automated tests, which cannot drive the folder picker. Re-registered whenever the handlers change.
  useEffect(() => {
    (window as unknown as { __benchVideo?: unknown }).__benchVideo = {
      makeIntro,
      previewIntro,
      useDirectory: (d: FileSystemDirectoryHandle) => {
        store.useDirectory(d);
        setFolder(d.name || "test");
      },
      reopenDirectory: async (d: FileSystemDirectoryHandle) => {
        store.useDirectory(d);
        setFolder(d.name || "test");
        return openLoadedProject(false);
      },
      addVideos,
      addMusic,
      linkFiles,
      rememberFolder,
      save: () => store.save(project),
      reconnect: reconnectFiles,
      pendingHandles: () => store.pendingHandles(project.id),
      missing: () => store.missing(Object.keys(project.media)),
      getProject: () => project,
      frameAt: (t: number, height?: number) => renderFrame({ project: view, getFile: (id) => store.getFile(id), logo, labelArt, t, height, type: "image/png" }).then((f) => f.blob),
      getShorts: () => project.shorts ?? [],
      getShortMusic: () => (activeShort ? shortMusicOf(activeShort, project.media) : []),
      getTimelineMusic: () => timelineMusic,
      getSongs: () => songsOf(project.media),
      getSongPeaks: (id: string) => songPeaks[id] ?? null,
      getSongLibrary: () => library,
      getFill: () => fill,
      fillMusic,
      clearMusic,
      removeSongs: removeSongsFromProject,
      setSongPrefs: patchSongPrefs,
      setFill: patchFill,
      listen,
      getAuditioning: () => auditioning,
      getSelectedMusic: () => selectedMusic,
      selectMusic: (id: string | null) => setSelectedMusic(id),
      getRegions: () => regions,
      addRegion,
      setRegion: updateRegion,
      moveRegion: moveRegionTo,
      removeRegion,
      removeAllRegions,
      selectRegion,
      getSelectedRegion: () => selectedRegion,
      getZooms: () => zooms,
      addZoom,
      setZoom: updateZoom,
      moveZoom: moveZoomTo,
      removeZoom,
      removeAllZooms,
      selectZoom,
      getSelectedZoom: () => selectedZoom,
      zoomAt: (t: number) => zoomAt(zooms, t),
      setPickArea: (v: boolean) => setPickArea(v),
      getPicking: () => pickingZoom?.id ?? null,
      /** The gains the mix uses at a timeline instant, regions included: the clip under it and every track on the lanes. */
      mixAt: (t: number) => {
        const here = clipAt(project.clips, t);
        return { camera: here ? cameraGainAt(project.regions, here.clip, t) : null, music: timelineMusic.map((m) => ({ id: m.id, media: m.media, gain: musicGainAt(m, timelineMusic, t, musicEnd) * regionMusicGain(project.regions, m, t) })) };
      },
      pickShortSong,
      songStartAt,
      slipShortSong,
      patchShortSong,
      songForAll,
      carrySong,
      songFromLandscape,
      getView: () => view,
      getSeam: () => seam,
      setMode,
      addShortAt,
      selectShort,
      exportShorts: (all: boolean) => startShortExport(all),
      findSeam,
      suggestShorts,
      saveShortCover,
      setWindowView: (v: boolean) => setWindowView(v),
      trackWindow: (how: "track" | "road") => trackWindow(how),
      getWindowRect: () => windowRect,
      windowKeys: () => frameKeysOf(under?.clip.id) ?? [],
      layOutSteps,
      makeRoomAt,
      getWindows: () => windows.map((w) => ({ incomingId: w.incoming.id, fit: w.fit, start: w.start, end: w.end, want: w.want, note: w.note ?? null })),
      addTransitionAtPlayhead,
      getTemplate: () => templateData(),
      importTemplateText: (text: string) => importTemplateText(text, "pasted JSON"),
      getStepKeys: () => stepKeys,
      setStepSeconds: (v: number) => setStepSeconds(v),
      analyseTrackBeats,
      getBeats: () => beats,
      cutShortToBeats,
      punchShort,
      slowShort,
      setSnapBeats: (v: boolean) => setSnapBeats(v),
      patchTitle,
      getLabels: () => project.labels ?? [],
      getArt: () => project.art ?? {},
      getLabelArt: () => [...labelArt].map(([source, a]) => ({ source, type: a.type, width: a.width, height: a.height, frames: a.frames, seconds: a.seconds, note: a.note ?? null })),
      getArtProblems: () => artProblems,
      addLabelText,
      addLabelFile,
      patchLabel,
      removeLabel,
      selectLabel: (id: string | null) => focusLabel(id ? ((project.labels ?? []).find((l) => l.id === id) ?? null) : null),
      getSelectedLabel: () => selectedLabel,
      getLabelRect: () => labelRect,
      getPlayhead: () => playhead,
      stepTo,
      getDone: () => done,
      getFiles: () => files,
      isPlaying: () => playing,
      getReview: () => ({ open: reviewOpen, ticked, items: review.items.map((i) => ({ id: i.id, state: i.state, title: i.title, key: i.key })) }),
      timelineScroll: () => ({ left: timelineRef.current?.scrollLeft ?? 0, width: timelineRef.current?.clientWidth ?? 0, playheadPx: playheadRef.current * pxRef.current, following: followRef.current }),
      setTimelineScroll: (left: number) => { if (timelineRef.current) timelineRef.current.scrollLeft = left; },
      getEvents: () => events,
      getPreflight: () => checks,
      setExportView: (v: "setup" | "files") => setExportView(v),
      openSection: (id: string) => setOpenSections((o) => ({ ...o, [id]: true })),
      checkFile,
      loadFiles,
      setProject: (fn: (p: Project) => Project) => setProject(fn),
      traceFrames: (fn: ((timelineT: number) => void) | null) => {
        frameTrace = fn;
      },
      exportOptions: (o: Partial<typeof testExportOptions>) => {
        Object.assign(testExportOptions, o);
        testBytes.all = 0;
        testBytes.final = 0;
      },
      getJob: () => job,
      getResumable: () => resumable,
      measureMix,
      matchLevel,
      getLoudness: () => loudness,
      loadFixFile,
      runFix,
      getFixed: () => fixed,
      audioState: () => ({ ctx: audioCtxRef.current?.state ?? null, nodes: musicNodes.current.size, buffers: musicBuffers.current.size, video: videoRef.current ? { muted: videoRef.current.muted, volume: videoRef.current.volume, paused: videoRef.current.paused } : null }),
    };
  });

  // The tab title shows export progress; this remembers what to put back.
  const pageTitleRef = useRef("");
  useEffect(() => {
    pageTitleRef.current = document.title;
  }, []);
  // Pause gate for the export: the engine awaits this between frames while paused.
  const pauseRef = useRef<{ paused: boolean; waiters: (() => void)[] }>({ paused: false, waiters: [] });
  const setExportPaused = (paused: boolean) => {
    if (pauseRef.current.paused !== paused) logEvent(paused ? "pause" : "resume", paused ? "Paused" : "Resumed");
    pauseRef.current.paused = paused;
    if (!paused) {
      for (const w of pauseRef.current.waiters) w();
      pauseRef.current.waiters = [];
    }
    setJob((j) => (j ? { ...j, paused } : j));
  };
  /**
   * The drive refused a write: a writable that has refused once refuses for good, so the engine stops at the last
   * finished part once this returns (the kept parts carry the export on); this tells the user at once.
   */
  const onWriteBlocked = async (stop: SpaceStop) => {
    logEvent("space", `${stop.message} Stopping at the last finished part.`);
    alertUser("Drive full — export stopped", `${roomAdvice(stop.where, stop.need, stop.join)} Then press Resume.`);
  };
  /**
   * Export to the project folder. The video is written in parts (one every few minutes, plus whatever was done the
   * moment the export stops) that survive a failure or a cancel, then joined into the file; `resume` continues the
   * parts of an earlier stopped export of the same project.
   */
  // The editor's checklist: the project summarised item by item, ticked before the file is written. Ticks are kept per
  // project in this browser, keyed by each item's content, so a re-export after no change does not ask again.
  const [reviewOpen, setReviewOpen] = useState(false);
  const [ticked, setTicked] = useState<Record<string, string>>({});
  const [framesSaved, setFramesSaved] = useState<boolean | null>(null);
  const reviewKey = `bench:video:review:${project.id}`;
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        setTicked(JSON.parse(localStorage.getItem(reviewKey) ?? "{}") as Record<string, string>);
      } catch {
        setTicked({});
      }
    });
    return () => {
      active = false;
    };
  }, [reviewKey]);
  const saveTicks = (next: Record<string, string>) => {
    setTicked(next);
    try {
      localStorage.setItem(reviewKey, JSON.stringify(next));
    } catch {
      /* no storage */
    }
  };
  const review = useMemo(
    () => reviewProject(project, { loudness: loudness ? { integrated: loudness.result.integrated, peakDb: loudness.result.peakDb, stale: !loudness.predicted && loudness.fingerprint !== audioKey, predicted: !!loudness.predicted } : null, folderName: folder, fileName, framesSaved, doctorDepth: project.export.check ?? "full", outWidth: outW, outHeight: outH, estimateBytes: estimate.bytes, seconds: range ? range.to - range.from : duration }),
    [project, loudness, audioKey, folder, fileName, framesSaved, outW, outH, estimate.bytes, range, duration],
  );
  const refreshFramesSaved = async () => {
    if (!store.hasFolder) return setFramesSaved(null);
    try {
      const folders = await store.subFolders();
      setFramesSaved(folders.includes(FRAMES_DIR));
    } catch {
      setFramesSaved(null);
    }
  };
  /** Export, through the checklist unless it is off or already ticked for this state of the project. */
  /** The short's part of a clip in source seconds (the whole clip outside Short mode). */
  const shortSpanOf = (clip: Clip): { from: number; to: number } | null => {
    const pc = placed.find((c) => c.id === clip.id);
    if (!pc) return null;
    if (shortMode && activeShort) {
      const a = Math.max(pc.start, activeShort.from), b = Math.min(pc.end, activeShort.to);
      if (b > a) return { from: sourceTimeAt(pc, a), to: sourceTimeAt(pc, b) };
    }
    return { from: clip.in, to: clip.out };
  };
  /** The framed window's keys inside the short's span, in order: the steps of the strip. */
  const stepKeys = useMemo(() => {
    const clip = frameClip;
    const keys = shortMode && activeShort ? activeShort.reframe?.[clip?.id ?? ""] : project.clips.find((c) => c.id === clip?.id)?.reframe?.keys;
    if (!clip || !keys?.length) return [] as ReframeKey[];
    const pc = placed.find((c) => c.id === clip.id);
    if (!pc) return [] as ReframeKey[];
    let from = clip.in, to = clip.out;
    if (shortMode && activeShort) {
      const a = Math.max(pc.start, activeShort.from), b = Math.min(pc.end, activeShort.to);
      if (b > a) {
        from = sourceTimeAt(pc, a);
        to = sourceTimeAt(pc, b);
      }
    }
    return sortKeys(keys).filter((k) => k.t >= from - 1e-6 && k.t <= to + 1e-6);
  }, [frameClip, placed, shortMode, activeShort, project.clips]);
  const stepSignature = stepKeys.map((k) => k.t).join(",");
  /** A key at every step across the short's part of the clip, from the window as the curve has it there. */
  const layOutSteps = () => {
    const clip = frameClip;
    const span = clip ? shortSpanOf(clip) : null;
    if (!clip || !span) return;
    const keys = layoutSteps(frameKeysOf(clip.id), span.from, span.to, stepSeconds);
    setFrameKeys(clip.id, keys);
    setWindowView(true);
    setStatus(`${keys.length} steps of ${stepSeconds} s — click a step and drag the window there`);
  };
  // The strip's thumbnails: the plain picture at each step, rendered once per recording and instant.
  useEffect(() => {
    const clip = frameClip;
    if (!clip || !stepKeys.length) return;
    const pc = placed.find((c) => c.id === clip.id);
    if (!pc) return;
    let active = true;
    (async () => {
      const plain: Project = { ...landscape, export: { ...landscape.export, frame: "source" }, titles: [], watermark: { ...landscape.watermark, media: null } };
      for (const k of stepKeys) {
        const id = `${clip.media}:${k.t.toFixed(2)}`;
        if (stepThumbs.current.has(id)) continue;
        try {
          const f = await renderFrame({ project: plain, getFile: fileForIntro, logo: null, t: pc.start + (k.t - clip.in) / clipSpeed(clip), height: 72, type: "image/jpeg", quality: 0.7 });
          if (!active) return;
          stepThumbs.current.set(id, URL.createObjectURL(f.blob));
          setStepThumbVersion((v) => v + 1);
        } catch {
          /* a step without a picture: the rect still shows */
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameClip?.id, frameClip?.media, stepSignature, landscape, fileForIntro]);
  /* ------------------------------------------------------------ the window's keys */
  /** One key written on the window being edited (the clip, or the selected short): the key at that instant replaced, or added in order. */
  const writeWindowKey = (clipId: string, key: ReframeKey) => setFrameKeys(clipId, setKey(frameKeysOf(clipId), key));
  const windowKeyHere = () => {
    if (!under || !framedPreview) return;
    writeWindowKey(under.clip.id, keyFor(frameKeysOf(under.clip.id), under.sourceTime));
  };
  const removeWindowKeyHere = () => {
    if (!under) return;
    setFrameKeys(under.clip.id, removeKeyAt(frameKeysOf(under.clip.id), under.sourceTime));
  };
  const jumpWindowKey = (dir: -1 | 1) => {
    if (!under) return;
    const k = keyAround(frameKeysOf(under.clip.id), under.sourceTime, dir);
    if (k) stepTo(under.clip.start + (k.t - under.clip.in) / clipSpeed(under.clip));
  };
  const windowActions = { keyHere: windowKeyHere, removeKey: removeWindowKeyHere, jumpKey: jumpWindowKey };
  useEffect(() => {
    windowActionsRef.current = windowActions;
  });
  /** A drag on the picture moves the window — or the zoom's box while its area is picked; a click centres it there; the key at the playhead, or the zoom, takes the result. */
  const onWindowPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !under) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (pickingZoom) {
      zoomBoxRef.current = { id: pickingZoom.id, startX: e.clientX, startY: e.clientY, cx: pickingZoom.cx, cy: pickingZoom.cy, zoom: pickingZoom.zoom, moved: false };
      setDragZoom({ cx: pickingZoom.cx, cy: pickingZoom.cy, zoom: pickingZoom.zoom });
      return;
    }
    const key = keyFor(frameKeysOf(under.clip.id), under.sourceTime);
    windowDragRef.current = { startX: e.clientX, startY: e.clientY, key, clipId: under.clip.id, moved: false };
    setDragKey(key);
  };
  const onWindowPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const zb = zoomBoxRef.current;
    if (zb) {
      if (!zb.moved && Math.hypot(e.clientX - zb.startX, e.clientY - zb.startY) < 3) return;
      zb.moved = true;
      setDragZoom({ cx: unit01(zb.cx + (e.clientX - zb.startX) / r.width), cy: unit01(zb.cy + (e.clientY - zb.startY) / r.height), zoom: zb.zoom });
      return;
    }
    const d = windowDragRef.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) / r.width, dy = (e.clientY - d.startY) / r.height;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 3) return;
    d.moved = true;
    setDragKey(movedKey(d.key, dx, dy));
  };
  const onWindowPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const zb = zoomBoxRef.current;
    if (zb) {
      zoomBoxRef.current = null;
      updateZoom(zb.id, zb.moved ? { cx: unit01(zb.cx + (e.clientX - zb.startX) / r.width), cy: unit01(zb.cy + (e.clientY - zb.startY) / r.height) } : { cx: unit01((e.clientX - r.left) / r.width), cy: unit01((e.clientY - r.top) / r.height) });
      setDragZoom(null);
      return;
    }
    const d = windowDragRef.current;
    if (!d) return;
    windowDragRef.current = null;
    if (d.moved) writeWindowKey(d.clipId, movedKey(d.key, (e.clientX - d.startX) / r.width, (e.clientY - d.startY) / r.height));
    else writeWindowKey(d.clipId, { ...d.key, cx: (e.clientX - r.left) / r.width, cy: (e.clientY - r.top) / r.height });
    setDragKey(null);
  };
  // The wheel zooms the window, or pushes a zoom further in while its area is picked; a native listener, so the page does not scroll under it.
  useEffect(() => {
    const el = windowOverlayRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const z = pickingZoomRef.current;
      if (z) {
        updateZoom(z.id, { zoom: Math.min(MAX_REFRAME_ZOOM, Math.max(1.05, Math.round(z.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08) * 100) / 100)) });
        return;
      }
      const u = underRef.current;
      if (!u) return;
      writeWindowKey(u.clip.id, zoomedKey(keyFor(frameKeysOf(u.clip.id), u.sourceTime), e.deltaY < 0 ? 1.08 : 1 / 1.08));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pictureView, under]);
  const copyKeysToNext = () => {
    const keys = frameKeysOf(frameClip?.id);
    if (!frameClip || !keys?.length) return;
    const i = placed.findIndex((c) => c.id === frameClip.id);
    const next = placed[i + 1];
    if (!next) return;
    setFrameKeys(next.id, carryKeys(keys, frameClip.in, next.in, next.out));
    setStatus(`${keys.length} key${keys.length === 1 ? "" : "s"} carried to the next clip at the same offsets`);
  };
  /**
   * Keys written for the clip from the footage: Track puts the window on where the picture moves at each instant;
   * Road (experimental) on where the lane edges meet, falling back to the motion where it is unsure. The span is the
   * short's part of the clip in Short mode, else the whole clip; the keys are smoothed and thinned.
   */
  const trackWindow = async (how: "track" | "road") => {
    const clip = frameClip;
    const pc = clip ? placed.find((c) => c.id === clip.id) : null;
    if (!clip || !pc || job) return;
    const speed = clipSpeed(clip);
    let from = clip.in, to = clip.out;
    if (shortMode && activeShort) {
      const a = Math.max(pc.start, activeShort.from), b = Math.min(pc.end, activeShort.to);
      if (b > a) {
        from = sourceTimeAt(pc, a);
        to = sourceTimeAt(pc, b);
      }
    }
    const step = Math.max(0.25, Math.min(1, (to - from) / 24));
    const times: number[] = [];
    for (let t = from; t <= to - step / 2; t += step) times.push(Math.round(t * 1e3) / 1e3);
    times.push(Math.round(Math.max(from, to - 0.15) * 1e3) / 1e3);
    const abort = new AbortController();
    setJob({ kind: "shorts", label: how === "road" ? "Following the road" : "Following the motion", fraction: 0, abort });
    try {
      const file = await fileForIntro(clip.media);
      if (!file) throw new Error("The recording is not at hand.");
      const motion = await scanMotionTrack(file, times, abort.signal);
      let samples = motion.map((m) => ({ t: m.t, cx: m.cx, cy: m.cy }));
      let sure = 0;
      if (how === "road") {
        const plain: Project = { ...landscape, export: { ...project.export, frame: "source" }, titles: [], watermark: { ...project.watermark, media: null } };
        const out: { t: number; cx: number; cy: number }[] = [];
        for (let i = 0; i < times.length; i++) {
          if (abort.signal.aborted) throw new DOMException("Cancelled", "AbortError");
          const t = times[i];
          const f = await renderFrame({ project: plain, getFile: fileForIntro, logo: null, t: pc.start + (t - clip.in) / speed, height: 180, type: "image/jpeg", quality: 0.85 });
          const bmp = await createImageBitmap(f.blob);
          const c = new OffscreenCanvas(bmp.width, bmp.height);
          const ctx = c.getContext("2d", { willReadFrequently: true })!;
          ctx.drawImage(bmp, 0, 0);
          const vp = vanishingPoint(greyOf(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height), c.width, c.height);
          const m = samples.find((x) => x.t === t) ?? { cx: 0.5, cy: 0.5 };
          if (vp.confidence >= ROAD_CONFIDENCE) {
            sure++;
            out.push({ t, cx: vp.x, cy: vp.y });
          } else out.push({ t, cx: m.cx, cy: m.cy });
          setJob((j) => (j ? { ...j, fraction: (i + 1) / times.length, message: `${i + 1} of ${times.length} frames` } : j));
        }
        samples = out;
      }
      const zoom = keyFor(frameKeysOf(clip.id), from).zoom;
      const keys = thinKeys(smoothKeys(keysFromSamples(samples, zoom), 2), 0.01);
      setFrameKeys(clip.id, keys);
      setStatus(how === "road" ? `Road: ${sure} of ${times.length} frames showed the lane edges meeting; ${times.length - sure ? `the rest follow the motion; ` : ""}${keys.length} key${keys.length === 1 ? "" : "s"} written — Smooth or drag any of them` : `Track: the window follows where the picture moves, ${keys.length} key${keys.length === 1 ? "" : "s"} over ${(to - from).toFixed(1)} s`);
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError(e instanceof Error ? e.message : String(e));
    } finally {
      setJob(null);
    }
  };
  /* ------------------------------------------------------------ the beat */
  /** The track's beats from its samples: tempo, grid, downbeats, drop (beats.ts), kept on the track. */
  const analyseTrackBeats = async (id: string) => {
    const cur = projectRef.current;
    const inShort = (cur?.shorts ?? []).find((x) => (x.music ?? []).some((t) => t.id === id)) ?? null;
    const m = cur?.music.find((x) => x.id === id) ?? inShort?.music?.find((t) => t.id === id);
    if (!m || job) return;
    const file = await store.getFile(m.media);
    if (!file) return setError("The music file is not at hand — Locate it in the missing-files notice first.");
    const abort = new AbortController();
    setJob({ kind: "beats", label: "Listening for the beat", fraction: 0, abort });
    try {
      const { pcm, sampleRate } = await decodeMono(file, { signal: abort.signal, onProgress: (d, t) => setJob((j) => (j ? { ...j, fraction: d / Math.max(1, t) } : j)) });
      const grid = analyseBeats(pcm, sampleRate);
      if (inShort) setShortMusic(inShort.id, (tracks) => tracks.map((t) => (t.id === id ? { ...t, beats: grid } : t)));
      else updateMusic(id, { beats: grid });
      setStatus(`${grid.bpm} BPM, ${grid.beats.length} beats${grid.drop !== null ? `, the drop at ${fmtTime(grid.drop)} of the track` : ""} — ticks on the ruler, snapping on, cuts and punch-ins on the beat${inShort ? ", and Drop starts the short there" : " in the Shorts tab"}`);
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError(e instanceof Error ? e.message : String(e));
    } finally {
      setJob(null);
    }
  };
  /* ------------------------------------------------------------ Short mode: the short's own music */
  /** One short's tracks changed, through a function of what they are (cut to their songs) and the project. */
  const setShortMusic = (shortId: string, fn: (tracks: MusicTrack[], p: Project, x: Short) => MusicTrack[]) => setProject((p) => ({ ...p, shorts: (p.shorts ?? []).map((x) => (x.id === shortId ? { ...x, music: fn(shortMusicOf(x, p.media), p, x) } : x)) }));
  const songLike = (p: Project, prev?: MusicTrack) => prev ?? { gainDb: soundLevels(p).music, fadeIn: SHORT_FADE_IN, fadeOut: SHORT_FADE_OUT, muted: false };
  /** The short's song: one of the project's songs (the place in it kept when it is the same song), or none. */
  const pickShortSong = (mediaId: string | null) => {
    const x = activeShortRef.current;
    if (!x) return;
    setShortMusic(x.id, (tracks, p) => {
      if (!mediaId) return [];
      const song = p.media[mediaId];
      if (!song) return tracks;
      const prev = tracks[0];
      return [songTrack(song, prev?.media === mediaId ? prev.in : 0, songLike(p, prev))];
    });
    if (mediaId) void store.getFile(mediaId).then((f) => (f ? decodeMusic(mediaId, f) : undefined));
    setStatus(mediaId ? `${project.media[mediaId]?.name ?? "The song"} plays in ${x.name} — drag the song strip to choose where in it the short starts` : `${x.name} has no music now`);
  };
  /** Where in the song the short starts: its beginning, its drop, or where the previous short with music left its song (taking that song). */
  const songStartAt = (how: "start" | "drop" | "continue") => {
    const x = activeShortRef.current;
    if (!x) return;
    setShortMusic(x.id, (tracks, p) => {
      if (how === "continue") {
        const list = p.shorts ?? [];
        for (let j = list.findIndex((y) => y.id === x.id) - 1; j >= 0; j--) {
          const prevT = shortMusicOf(list[j], p.media)[0];
          const song = prevT ? p.media[prevT.media] : undefined;
          if (prevT && song) return [continueTrack(prevT, list[j].to - list[j].from, song.duration)];
        }
        return tracks;
      }
      const t = tracks[0];
      if (!t) return tracks;
      const songLen = p.media[t.media]?.duration ?? t.out;
      if (how === "drop") return t.beats?.drop == null ? tracks : [slipTrack(t, t.beats.drop, songLen), ...tracks.slice(1)];
      return [slipTrack(t, 0, songLen), ...tracks.slice(1)];
    });
  };
  const slipShortSong = (inPoint: number) => {
    const x = activeShortRef.current;
    if (!x) return;
    setShortMusic(x.id, (tracks, p) => (tracks.length ? [slipTrack(tracks[0], inPoint, p.media[tracks[0].media]?.duration ?? tracks[0].out), ...tracks.slice(1)] : tracks));
  };
  const patchShortSong = (patch: Partial<MusicTrack>) => {
    const x = activeShortRef.current;
    if (!x) return;
    setShortMusic(x.id, (tracks) => (tracks.length ? [{ ...tracks[0], ...patch }, ...tracks.slice(1)] : tracks));
  };
  const songForAll = () => {
    const x = activeShortRef.current;
    if (!x) return;
    setShorts((l) => spreadToAll(l, x.id));
    setStatus(`Every short plays ${x.name}'s song as it is set there`);
  };
  const carrySong = () => {
    const x = activeShortRef.current;
    if (!x) return;
    setShorts((l) => carryThrough(l, x.id, projectRef.current?.media ?? {}));
    setStatus(`The shorts after ${x.name} carry its song on, each from where the one before it stopped`);
  };
  /** A copy of what the landscape plays under the span — from then on the short's own. */
  const songFromLandscape = () => {
    const x = activeShortRef.current;
    if (!x) return;
    // No fade by default — the short's sound starts and ends hard, like the creation default.
    setShortMusic(x.id, (_tracks, p, s) => musicBetween(p.music, s.from, s.to, s.loop !== "off").map((m) => ({ ...m, id: newId(), lane: 0, fadeIn: SHORT_FADE_IN, fadeOut: SHORT_FADE_OUT })));
  };
  /** A click on the song strip: the playhead to that moment of the song as the short plays it, when it is heard inside the short. */
  const jumpInSong = (songT: number) => {
    const x = activeShortRef.current;
    const t = x ? shortMusicOf(x, project.media)[0] : null;
    if (!x || !t) return;
    const at = x.from + t.start + (songT - t.in);
    if (at >= x.from && at <= x.to) stepTo(at);
  };
  /** Whether the landscape lanes play anything under the short — the seed "What the landscape plays here" offers. */
  const landscapeHasMusicHere = !!activeShort && project.music.some((m) => m.start < activeShort.to && m.start + musicLength(m) > activeShort.from);
  /** The short's clips cut on every n-th beat inside it. */
  const cutShortToBeats = (every: 1 | 2 | 4) => {
    const x = activeShort;
    if (!x || !beats.length) return;
    const r = cutToBeats(project.clips, beats, x.from, x.to, every);
    setProject((p) => ({ ...p, clips: r.clips }));
    setStatus(r.cuts ? `${r.cuts} cut${r.cuts === 1 ? "" : "s"} on the beat inside ${x.name}` : "No beat falls inside the short's clips away from a cut");
  };
  /** A small zoom on every n-th beat inside the short, as window keys. */
  const punchShort = (every: 1 | 2 | 4) => {
    const x = activeShort;
    if (!x || !beats.length) return;
    const r = punchIns(project.clips, beats, x.from, x.to, every, beatPeriod(timelineMusic) ?? 0.5);
    setProject((p) => ({ ...p, clips: r.clips }));
    setStatus(r.punches ? `${r.punches} punch-in${r.punches === 1 ? "" : "s"} on the beat inside ${x.name} — window keys, in the Crop tab` : "No beat inside the short");
  };
  /** The short's stretch at half speed: the timeline grows, the short and everything after it move with it. */
  const slowShort = () => {
    const x = activeShort;
    if (!x) return;
    const r = slowStretch(project.clips, x.from, x.to, 0.5);
    if (!r.added) return setStatus("Nothing to slow there");
    setProject((p) => ({
      ...p,
      clips: r.clips,
      shorts: (p.shorts ?? []).map((s) => (s.id === x.id ? { ...s, to: s.to + r.added } : s.from >= x.to - 1e-6 ? { ...s, from: s.from + r.added, to: s.to + r.added } : s)),
      titles: p.titles.map((t) => (t.short === x.id ? t : t.start >= x.to - 1e-6 ? { ...t, start: t.start + r.added } : t)),
    }));
    setStatus(`${x.name} plays at half speed: ${fmtTime(x.to - x.from)} of footage over ${fmtTime(x.to - x.from + r.added)}; the shorts after it moved on by ${r.added.toFixed(2)} s`);
  };
  /* ------------------------------------------------------------ Short mode: export, cover, seam, suggestions */
  /** One short's file into the shorts folder, then the doctor's quick look at it. */
  const exportShort = async (x: Short, index: number, noMusic: boolean, signal: AbortSignal) => {
    const derived = shortProject(projectRef.current ?? project, x);
    if (!derived.clips.length) throw new Error(`${x.name} covers no footage.`);
    const target = noMusic ? { ...derived, music: [] } : derived;
    const name = `${SHORTS_FOLDER}/${shortFileName(index, x, noMusic ? "no-music" : "")}`;
    const src = derived.media[derived.clips[0].media];
    const out = outputSize(src?.width || 3840, src?.height || 2160, derived.export);
    const seconds = shortTimelineDuration(derived);
    const output = { name, codec: derived.export.codec.toUpperCase(), width: out.width, height: out.height, bitrateMbps: derived.export.bitrateMbps, preset: derived.export.preset, estimatedBytes: shortBytes(derived, seconds) };
    setJob((j) => (j ? { ...j, label: `Exporting ${name}`, fraction: 0, output } : j));
    setEvents([{ at: Date.now(), kind: "start", text: `Started ${name} — ${output.codec} ${out.width}×${out.height} at ${derived.export.bitrateMbps} Mbps, ${fmtTime(seconds)}` }]);
    const { writable, handle } = await store.createWritable(name);
    const result = await exportProject({
      project: target,
      getFile: (id) => store.getFile(id),
      logo,
      labelArt: await artFor(target),
      writable: writable as unknown as WritableStream<import("mediabunny").StreamTargetChunk>,
      signal,
      onProgress: (progress) => {
        setJob((j) => (j ? { ...j, fraction: progress.fraction, progress } : j));
        lastProgress.current = progress;
      },
      onPreview: drawLive,
      onEvent: (ev) => setEvents((l) => [...l, ev]),
      onFault: async (fault) => {
        setEvents((l) => [...l, { at: Date.now(), kind: "fault", text: `${fault.message} — skipped` }]);
        return "skip";
      },
    });
    const file = await handle.getFile();
    setDone({ kind: "done", at: Date.now(), name, folder: folder ? `${folder}/${SHORTS_FOLDER}` : null, seconds, bytes: file.size, activeMs: result.activeMs, pausedMs: result.pausedMs, estimatedMs: 0, codec: output.codec, width: out.width, height: out.height, bitrateMbps: derived.export.bitrateMbps, audioKbps: derived.export.audioBitrateKbps, parts: 1, resumedFrom: 0, steps: lastProgress.current?.steps ?? [], events: [...eventsRef.current], skipped: result.skipped, checking: { stage: "Reading the index", fraction: 0 } });
    setShorts((l) => l.map((y) => (y.id === x.id ? { ...y, exported: { name, bytes: file.size, at: Date.now() } } : y)));
    await store.writeText(`${SHORTS_FOLDER}/${shortFileName(index, x, "post")}`, shortPostText(derived, x.targets, index, (projectRef.current?.shorts ?? []).length, seconds));
    setFilesVersion((v) => v + 1);
    trackToolComplete("video-editor", "export_short");
    await checkWritten(name, "quick");
    return file;
  };
  /** The short being worked on, or every short in a row — each with a version without music when asked. */
  const startShortExport = async (all: boolean) => {
    if (job) return;
    if (!store.hasFolder) return setError("Pick a project folder first — the shorts are written into its shorts folder.");
    const list = all ? shorts : activeShort ? [activeShort] : [];
    if (!list.length) return setError("No short to export — press N to start one at the playhead.");
    const abort = new AbortController();
    setDone(null);
    setJob({ kind: "export", label: all ? `Exporting ${list.length} shorts` : "Exporting the short", fraction: 0, abort, output: { name: "", codec: "", width: 0, height: 0, bitrateMbps: 0, preset: "balanced", estimatedBytes: 0 }, paused: false, partsMode: false, resumedFrom: 0 });
    setPlaying(false);
    setError(null);
    let made = 0;
    try {
      for (const x of list) {
        if (abort.signal.aborted) break;
        const index = shorts.indexOf(x) + 1;
        await exportShort(x, index, false, abort.signal);
        if (withoutMusic && (x.music?.length ?? 0) > 0) await exportShort(x, index, true, abort.signal);
        made++;
      }
      setStatus(made === 1 && !all ? `Exported ${shortFileName(shorts.indexOf(list[0]) + 1, list[0])} into ${SHORTS_FOLDER}/` : `${made} short${made === 1 ? "" : "s"} exported into ${SHORTS_FOLDER}/`);
      notifyDone(all ? "Shorts exported" : "Short exported", `${made} file${made === 1 ? "" : "s"} in ${SHORTS_FOLDER}/`, lastProgress.current ?? undefined);
    } catch (e) {
      if ((e as DOMException).name === "AbortError") setStatus(`Export stopped after ${made} short${made === 1 ? "" : "s"}`);
      else setError(e instanceof Error ? e.message : String(e));
    } finally {
      document.title = pageTitleRef.current;
      setJob(null);
    }
  };
  /** The frame at the playhead as the short's 1080×1920 cover, beside its export. */
  const saveShortCover = async () => {
    if (!activeShort || job || !store.hasFolder) return;
    const abort = new AbortController();
    setJob({ kind: "frame", label: "Saving the cover", fraction: 0.5, abort });
    try {
      const derived = shortProject(project, activeShort);
      // The derived short plays at its speed, so its timeline is span ÷ speed long; map the playhead into that output time.
      const t = Math.max(0, Math.min((activeShort.to - activeShort.from) / (activeShort.speed ?? 1), (playhead - activeShort.from) / (activeShort.speed ?? 1)));
      const frame = await renderFrame({ project: derived, getFile: (id) => store.getFile(id), logo, labelArt, t, height: 1920, type: "image/jpeg", quality: 0.92 });
      const src = derived.media[derived.clips[0]?.media ?? ""];
      const want = src?.width && src.height ? outputSize(src.width, src.height, { resolution: 1080, frame: "9:16" }) : { width: frame.width, height: frame.height };
      let blob = frame.blob;
      if (frame.width !== want.width || frame.height !== want.height) {
        const bmp = await createImageBitmap(frame.blob);
        const c = new OffscreenCanvas(want.width, want.height);
        c.getContext("2d")!.drawImage(bmp, 0, 0, want.width, want.height);
        blob = await c.convertToBlob({ type: "image/jpeg", quality: 0.92 });
      }
      const name = `${SHORTS_FOLDER}/${shortFileName(shortIndex, activeShort, "cover")}`;
      const { writable } = await store.createWritable(name);
      await writable.write(blob);
      await writable.close();
      updateShort(activeShort.id, { cover: playhead });
      setStatus(`Cover saved: ${name}, ${want.width}×${want.height}, from ${fmtTime(playhead)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setJob(null);
    }
  };
  /** A small graded frame of the view at a timeline instant, as pixels and as a thumbnail. */
  const seamFrame = async (t: number) => {
    const f = await renderFrame({ project: viewFor(project, activeShort), getFile: fileForIntro, logo: null, t, height: 96, type: "image/jpeg", quality: 0.8 });
    const bmp = await createImageBitmap(f.blob);
    const c = new OffscreenCanvas(36, 64);
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0, 36, 64);
    return { pixels: ctx.getImageData(0, 0, 36, 64).data, thumb: URL.createObjectURL(f.blob) };
  };
  /**
   * The loop's seam: how the last frame meets the first, and the frame in the last second that meets it best — the
   * end moves there when it is a better match than the end there is.
   */
  const findSeam = async () => {
    const x = activeShort;
    if (!x || job) return;
    const fps = fpsRef.current;
    setSeam({ shortId: x.id, lastThumb: null, firstThumb: null, score: null, scanning: true });
    try {
      const first = await seamFrame(x.from);
      const last = await seamFrame(Math.max(x.from, x.to - 1 / fps));
      const now = seamScore(last.pixels, first.pixels);
      setSeam({ shortId: x.id, lastThumb: last.thumb, firstThumb: first.thumb, score: now, scanning: true });
      let best = { t: x.to, score: now, thumb: last.thumb };
      for (const t of seamCandidates(x.from, x.to, fps, 1)) {
        if (Math.abs(t - x.to) < 1e-6) continue;
        const f = await seamFrame(Math.max(x.from, t - 1 / fps));
        const score = seamScore(f.pixels, first.pixels);
        if (score < best.score - 0.005) best = { t, score, thumb: f.thumb };
      }
      if (best.t !== x.to) {
        updateShort(x.id, { to: best.t });
        setSeam({ shortId: x.id, lastThumb: best.thumb, firstThumb: first.thumb, score: best.score, movedFrom: x.to, scanning: false });
        setStatus(`The end moved from ${fmtTime(x.to, fps)} to ${fmtTime(best.t, fps)}: the seam is ${Math.round(best.score * 100)}% apart instead of ${Math.round(now * 100)}%`);
      } else {
        setSeam({ shortId: x.id, lastThumb: last.thumb, firstThumb: first.thumb, score: now, movedFrom: null, scanning: false });
        setStatus(`The end stays: no frame in the last second meets the first better (${Math.round(now * 100)}% apart)`);
      }
    } catch (e) {
      setSeam(null);
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  /** Shorts across the whole drive: the timeline in equal stretches, each short on the liveliest moment of its stretch. */
  const suggestShorts = async (count: number, seconds: number) => {
    if (job || !placed.length) return;
    const abort = new AbortController();
    setJob({ kind: "shorts", label: `Looking for ${count} short${count === 1 ? "" : "s"}`, fraction: 0, abort });
    try {
      const windows = suggestWindows(project, count, seconds);
      let picks = windows.map((w) => ({ stretch: w.stretch, moment: w.candidates[Math.floor(w.candidates.length / 2)] }));
      try {
        const stats = await scanMoments(fileForIntro, project, windows.map((w) => w.candidates), { signal: abort.signal, onProgress: (d, t) => setJob((j) => (j ? { ...j, fraction: d / Math.max(1, t), message: `${d} of ${t} moments looked at` } : j)) });
        const scored = scoreShortMoments(windows.map((w) => w.candidates), stats);
        picks = windows.map((w, i) => ({ stretch: w.stretch, moment: scored[i]?.reduce((best, m) => ((m.score ?? 0) > (best.score ?? 0) ? m : best)) ?? picks[i].moment }));
      } catch (e) {
        if ((e as DOMException).name === "AbortError") throw e;
        setStatus("Couldn't look at the footage; the shorts are spaced evenly instead.");
      }
      const made = shortsFromMoments(picks, seconds, shorts.length);
      setProject((p) => ({ ...p, mode: "short", shorts: [...(p.shorts ?? []), ...made] }));
      if (made[0]) {
        setCurrentShort(made[0].id);
        stepTo(made[0].from);
      }
      setTab("shorts");
      setStatus(`${made.length} short${made.length === 1 ? "" : "s"} suggested, ${seconds} s each, on the liveliest moment of each stretch — trim, loop and export them from the Shorts tab`);
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError(e instanceof Error ? e.message : String(e));
    } finally {
      setJob(null);
    }
  };
  const copyShortPost = async () => {
    if (!activeShort) return;
    const derived = shortProject(project, activeShort);
    const text = shortPostText(derived, activeShort.targets, shortIndex, shorts.length, shortTimelineDuration(derived));
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Post text copied: the title, description and hashtags");
    } catch {
      setError("The browser would not copy — open Post text below and copy it by hand.");
    }
  };
  const onShortAction = (id: string) => {
    if (/hook|caption|title/.test(id)) {
      setTab("titles");
      addTitle("hook");
    } else if (/length|shorten/.test(id) && activeShort) shortLength(Math.min(activeShort.to - activeShort.from, 60));
    else setStatus("Change it in the Shorts tab, then export again.");
  };
  const shortPreflight = useMemo(() => {
    if (!activeShort || !shortMode) return [];
    const derived = shortProject(project, activeShort);
    return derived.clips.length ? shortChecks(derived, activeShort.targets, fps) : [];
  }, [project, activeShort, shortMode, fps]);
  const shortPost = useMemo(() => {
    if (!activeShort) return "";
    const derived = shortProject(project, activeShort);
    return shortPostText(derived, activeShort.targets, shortIndex, shorts.length, shortTimelineDuration(derived));
  }, [project, activeShort, shortIndex, shorts.length]);
  const startExport = () => {
    if ((project.export.review ?? "on") === "off" || allTicked(review, ticked)) return void runExport();
    void refreshFramesSaved();
    setReviewOpen(true);
  };
  const onReviewAction = (id: string) => {
    setReviewOpen(false);
    if (id.startsWith("tab:")) setTab(id.slice(4) as Tab);
    else if (id.startsWith("section:")) {
      setTab("export");
      setExportView("setup");
      setOpenSections((o) => ({ ...o, [id.slice(8)]: true }));
    } else if (id === "save-frame") void saveFrame("thumb").then(() => refreshFramesSaved());
    else if (id === "measure") {
      setTab("export");
      setExportView("setup");
      setOpenSections((o) => ({ ...o, sound: true }));
      void measureMix();
    } else if (id === "scan-stops") setTab("trim");
  };
  useEffect(() => {
    if (!reviewOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setReviewOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reviewOpen]);

  const runExport = async (resume: { manifest: ExportManifest; folder: string } | null = null) => {
    if (!store.hasFolder) return setError("Pick a project folder first — the export is written there.");
    if (notify && "Notification" in window && Notification.permission === "default") void Notification.requestPermission().then((perm) => setNotifyPermission(perm));
    const name = resume ? resume.manifest.name : fileName;
    const partsFolder = resume ? resume.folder : `${name.replace(/\.mp4$/, "")}.parts`;
    const exportSeconds = range ? range.to - range.from : duration;
    // Parts whose fingerprint is not the project's as it stands (an edit since, or a hash from an older build) are
    // continued all the same when asked: they stay as they were made, and the manifest takes the current fingerprint.
    const anyway = !!resume && resume.manifest.fingerprint !== fingerprint;
    const manifest: ExportManifest = resume ? { ...resume.manifest, fingerprint } : { version: 1, fingerprint, name, total: exportSeconds, parts: [], skipped: [], updatedAt: 0 };
    const live = manifest.parts.filter((p) => !p.consumed);
    const covered = live.reduce((a, p) => a + (p.end - p.start), 0);
    const resumedFrom = live.length ? Math.max(...live.map((p) => p.end)) : 0;
    notifyAt.current = 0;
    const abort = new AbortController();
    pauseRef.current = { paused: false, waiters: [] };
    autoSkipRef.current = false;
    let joinSeen: JoinInfo | undefined;
    const output = { name, codec: project.export.codec.toUpperCase(), width: outW, height: outH, bitrateMbps: project.export.bitrateMbps, preset: project.export.preset, estimatedBytes: estimate.bytes };
    const profile = speedProfile;
    const partStore: PartStore = {
      createWritable: async (file) => testWritable((await store.createWritable(file, partsFolder)).writable as unknown as WritableStream<import("mediabunny").StreamTargetChunk>),
      file: (file) => store.fileIn(file, partsFolder),
      remove: (file) => store.remove(file, partsFolder),
      save: (m) => store.writeText("resume.json", JSON.stringify(m), partsFolder),
    };
    setJob({ kind: "export", label: resumedFrom ? `Resuming from ${fmtTime(resumedFrom)}` : "Exporting", fraction: 0, abort, output, paused: false, partsMode: true, resumedFrom });
    setPlaying(false);
    setDone(null);
    setLiveAt(null);
    setSkipped(manifest.skipped.map((k) => ({ from: k.from, to: k.to })));
    setEvents([{ at: Date.now(), kind: "start", text: resumedFrom ? `Resuming ${name} from ${fmtTime(resumedFrom)} — ${live.length} finished part${live.length === 1 ? "" : "s"} kept${anyway ? "; the project may have changed since they were made, so they stay as they are and only the rest follows the current edit" : ""}` : `Started ${name} — ${output.codec} ${outW}×${outH} at ${output.bitrateMbps} Mbps, about ${fmtBytes(estimate.bytes)}` }]);
    setError(null);
    setResumable(null);
    // The file is written only at the join; until then its writable holds a lock on it (and on a re-export, on the
    // earlier file's place), so an export that stops before the join lets go of it — the empty file can then be
    // removed with the parts, and an earlier file stays as it was.
    let targetWritable: WritableStream | null = null;
    try {
      const { writable } = await store.createWritable(name);
      targetWritable = writable as unknown as WritableStream;
      const result = await exportProject({
        project: landscape,
        getFile: (id) => store.getFile(id),
        logo,
        labelArt: await artFor(landscape),
        writable: testWritable(writable as unknown as WritableStream<import("mediabunny").StreamTargetChunk>, true),
        signal: abort.signal,
        priors: loadPriors(profile, `${outH}p ${project.export.codec.toUpperCase()}`),
        whilePaused: () => (pauseRef.current.paused ? new Promise<void>((r) => pauseRef.current.waiters.push(r)) : undefined),
        onWriteBlocked,
        onFrame: (t) => frameTrace?.(t),
        onPreview: drawLive,
        onEvent: (ev) => setEvents((l) => [...l, ev]),
        parts: testExportOptions.noParts
          ? undefined
          : {
              store: partStore,
              manifest,
              seconds: testExportOptions.partSeconds,
              onJoin: (join) => {
                joinSeen = join;
                setJob((j) => (j ? { ...j, join } : j));
              },
              testJoinMode: testExportOptions.joinMode,
              testFailJoinAfter: testExportOptions.failJoinAfter,
            },
        onFault: askAboutFault,
        testFailDecode: testExportOptions.failDecode,
        onProgress: (progress) => {
          setJob((j) => (j ? { ...j, fraction: progress.fraction, progress } : j));
          document.title = `${(progress.fraction * 100).toFixed(1)}% · ${progress.paused ? "Paused" : "Exporting"} · Bench`;
          lastProgress.current = progress;
          maybeNotify(`Exporting ${name}`, progress);
        },
      });
      // The parts are inside the file now.
      await store.remove(null, partsFolder);
      setResumable(null);
      notifyDone("Export finished", `${name} — ${fmtBytes(result.bytesWritten)} in ${fmtDuration(result.activeMs)}`, lastProgress.current ?? undefined);
      savePriors(profile, result.measured);
      setDone({ kind: "done", at: Date.now(), name, folder, seconds: result.seconds, bytes: result.bytesWritten, activeMs: result.activeMs, pausedMs: result.pausedMs, estimatedMs: estimate.wallSeconds * 1000, codec: output.codec, width: outW, height: outH, bitrateMbps: output.bitrateMbps, audioKbps: project.export.audioBitrateKbps, parts: result.parts, resumedFrom: result.resumedFrom, joinMode: result.join?.mode, join: result.join, steps: lastProgress.current?.steps ?? [], events: [...eventsRef.current], skipped: result.skipped, copiedSeconds: result.copiedSeconds, descriptions: result.descriptions, checking: (project.export.check ?? "full") === "off" ? null : { stage: "Reading the index", fraction: 0 } });
      trackToolComplete("video-editor", "export_video");
      void checkWritten(name);
      setFilesVersion((v) => v + 1);
      const stepMs = (kind: StepProgress["kind"]) => result.steps.filter((s) => s.kind === kind).reduce((a, s) => a + s.elapsedMs, 0);
      const skippedNote = result.skipped.length
        ? ` · ${result.skipped.length} stretch${result.skipped.length === 1 ? "" : "es"} skipped (${result.skipped.reduce((a, k) => a + (k.to - k.from), 0).toFixed(2)} s in all, at ${result.skipped.map((k) => fmtTime(k.from)).join(", ")})`
        : "";
      const joinNote = result.join?.mode === "remove" ? ", each removed as it went in" : "";
      const redone = covered > 0 && !result.resumedFrom ? `${fmtTime(Math.max(0, Math.round(exportSeconds - covered)))} exported again; ` : "";
      const howNote = result.resumedFrom ? ` (resumed from ${fmtTime(result.resumedFrom)}; ${result.parts} parts joined${joinNote})` : result.parts > 1 ? ` (${redone}${result.parts} parts joined${joinNote})` : "";
      setStatus(
        `Exported ${name}${howNote} — ${fmtBytes(result.bytesWritten)} in ${fmtDuration(result.activeMs)}${result.copiedSeconds > 0 ? ` (${fmtTime(result.copiedSeconds)} copied as is)` : ""}${result.pausedMs > 500 ? ` plus ${fmtDuration(result.pausedMs)} paused` : ""} (${(result.seconds / Math.max(0.001, result.activeMs / 1000)).toFixed(2)}× realtime) · prepare ${fmtDuration(stepMs("prepare"))} · video ${fmtDuration(stepMs("video"))} · audio ${fmtDuration(stepMs("audio"))} · finish ${fmtDuration(stepMs("finalize"))}${skippedNote}`,
      );
    } catch (e) {
      await targetWritable?.abort().catch(() => undefined);
      const message = e instanceof Error ? e.message : String(e);
      const keptParts = manifest.parts.filter((p) => !p.consumed);
      const kept = keptParts.length ? Math.max(...keptParts.map((p) => p.end)) : 0;
      const consumed = manifest.parts.length - keptParts.length;
      const parts = `${keptParts.length} part${keptParts.length === 1 ? "" : "s"}${consumed ? `; ${consumed} already joined into the unfinished file will be exported again` : ""}`;
      const aborted = (e as DOMException).name === "AbortError";
      // The drive refused a write: the engine says where (a part, the join, the file) and what room that step wants.
      const stop = e instanceof SpaceStop ? e : !aborted && isSpaceError(e) ? new SpaceStop(testExportOptions.noParts ? "file" : "part", null, e) : null;
      const space = stop ? { where: stop.where, need: stop.need ?? (stop.where === "file" ? estimate.bytes : stop.where === "part" ? partNeed(project.export.bitrateMbps, testExportOptions.partSeconds ?? PART_SECONDS) : null), mode: stop.join?.mode, consumed } : undefined;
      if (!aborted || kept > 0) {
        const p = lastProgress.current;
        setDone({ kind: aborted || (stop && kept > 0) ? "stopped" : "failed", at: Date.now(), name, folder, seconds: exportSeconds, bytes: p?.bytesWritten ?? 0, activeMs: p?.elapsedMs ?? 0, pausedMs: p?.pausedMs ?? 0, estimatedMs: estimate.wallSeconds * 1000, codec: output.codec, width: outW, height: outH, bitrateMbps: output.bitrateMbps, audioKbps: project.export.audioBitrateKbps, parts: keptParts.length, resumedFrom, joinMode: joinSeen?.mode, join: joinSeen, steps: p?.steps ?? [], events: [...eventsRef.current], skipped: manifest.skipped, message: aborted ? "Stopped on request." : message, keptAt: kept, keptParts: keptParts.length, space });
      }
      if (stop && space) {
        const advice = roomAdvice(space.where, space.need, stop.join);
        const again = consumed ? ` (the ${consumed} part${consumed === 1 ? "" : "s"} already in the unfinished file ${consumed === 1 ? "is" : "are"} exported again)` : "";
        setStatus(
          stop.where === "join"
            ? `Export encoded to the end, but joining the ${manifest.parts.length} parts into the file failed: the drive refused a write. ${advice} Then press Resume — the join starts over and nothing else is encoded again${again}.`
            : kept > 0
              ? `Export stopped at ${fmtTime(kept)} of ${fmtTime(exportSeconds)}: the drive refused a write. ${parts} kept. ${advice} Then press Resume.`
              : `Export failed: the drive refused a write and nothing was finished yet. ${advice} Then export again.`,
        );
        notifyDone(kept > 0 ? "Drive full — export stopped" : "Drive full — export failed", advice, lastProgress.current ?? undefined);
      } else if (aborted) {
        setStatus(kept > 0 ? `Export stopped at ${fmtTime(kept)} of ${fmtTime(exportSeconds)} — ${parts} kept. Resume continues from there; Discard removes them.` : "Export cancelled.");
      } else {
        setError(kept > 0 ? `Export stopped at ${fmtTime(kept)} of ${fmtTime(exportSeconds)}: ${message} Everything finished so far is kept (${parts}); press Resume to carry on from there.` : `Export failed: ${message}`);
        notifyDone("Export stopped", kept > 0 ? `${message} Finished parts are kept — resume from ${fmtTime(kept)}.` : message, lastProgress.current ?? undefined);
      }
      await loadResumable();
    } finally {
      document.title = pageTitleRef.current;
      setJob(null);
    }
  };
  /** Once the user says "skip any that fail", the rest of this export skips without asking. */
  const autoSkipRef = useRef(false);
  const askAboutFault = (fault: ExportFault): Promise<"skip" | "stop"> => {
    if (autoSkipRef.current) return Promise.resolve("skip");
    alertUser("A frame failed — the export is waiting", `${fault.clipName} at ${fmtTime(fault.timelineT)}: ${fault.message}`);
    logEvent("fault", `A frame failed at ${fmtTime(fault.timelineT)} — ${fault.clipName}: ${fault.message}`);
    return new Promise((resolve) => {
      setJob((j) =>
        j
          ? {
              ...j,
              fault: {
                fault,
                resolve: (answer, all) => {
                  if (all) autoSkipRef.current = true;
                  if (answer === "skip") {
                    const from = fault.timelineT - (rangeRef.current?.from ?? 0);
                    setSkipped((list) => [...list, { from, to: from + fault.stretch }]);
                  }
                  setJob((k) => (k ? { ...k, fault: undefined } : k));
                  resolve(answer);
                },
              },
            }
          : j,
      );
    });
  };
  const lastProgress = useRef<ExportProgress | null>(null);

  /** The stretch a rendered preview covers for the chosen scope, or null for the whole timeline. */
  const previewScope = (scope: typeof previewOpts.scope): { from: number; to: number } | null => {
    if (scope === "range") return range;
    if (scope === "intro") return introReg ? { from: 0, to: introReg.end } : null;
    if (scope === "around") return { from: Math.max(0, playhead - 15), to: Math.min(duration, playhead + 15) };
    return null;
  };
  /**
   * Run the real export — same spans, grades, transitions, intro effects, titles, steady lights — at a small size on a
   * stretch of the timeline into private browser storage, then play it in the preview box.
   */
  const renderPreview = async (opts = previewOpts) => {
    if (job || !placed.length) return;
    const scope = previewScope(opts.scope);
    if (scope && scope.to - scope.from < 0.1) return setError("Nothing to render in that stretch.");
    const abort = new AbortController();
    pauseRef.current = { paused: false, waiters: [] };
    const outH = Math.min(opts.height, firstMedia?.height ?? opts.height);
    const outW = firstMedia?.width && firstMedia.height ? Math.round((firstMedia.width * (outH / firstMedia.height)) / 2) * 2 : Math.round((outH * 16) / 9);
    const bitrateMbps = Math.max(1, Math.round(outH / 90));
    const seconds = scope ? scope.to - scope.from : duration;
    const preview: Project = { ...landscape, export: { ...project.export, resolution: outH, codec: "avc", bitrateMbps, preset: "fast", smartCopy: false, range: scope } };
    const name = `preview-${outH}p.mp4`;
    setJob({ kind: "export", label: "Test render", fraction: 0, abort, output: { name, codec: "AVC", width: outW, height: outH, bitrateMbps, preset: "fast", estimatedBytes: (bitrateMbps * 1e6 * seconds) / 8 }, paused: false });
    setPlaying(false);
    setLiveAt(null);
    setSkipped([]);
    setEvents([{ at: Date.now(), kind: "start", text: `Test render of ${scope ? `${fmtTime(scope.from)} → ${fmtTime(scope.to)}` : "the whole timeline"} at ${outH}p` }]);
    try {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle("bench-preview-renders", { create: true });
      const fh = await dir.getFileHandle(name, { create: true });
      const writable = await fh.createWritable();
      const result = await exportProject({
        project: preview,
        getFile: opts.proxies ? fileForIntro : (id) => store.getFile(id),
        logo,
        labelArt: await artFor(preview),
        writable: writable as unknown as WritableStream<import("mediabunny").StreamTargetChunk>,
        signal: abort.signal,
        whilePaused: () => (pauseRef.current.paused ? new Promise<void>((r) => pauseRef.current.waiters.push(r)) : undefined),
        onWriteBlocked,
        onFrame: (t) => frameTrace?.(t),
        onPreview: drawLive,
        onProgress: (progress) => {
          setJob((j) => (j ? { ...j, fraction: progress.fraction, progress } : j));
          document.title = `${(progress.fraction * 100).toFixed(1)}% · Test render · Bench`;
          lastProgress.current = progress;
          maybeNotify("Rendering preview", progress);
        },
      });
      notifyDone("Rendered preview ready", `${outW}×${outH}, ${fmtTime(scope?.from ?? 0)}–${fmtTime(scope?.to ?? duration)} — playing in the editor`, lastProgress.current ?? undefined);
      const file = await fh.getFile();
      const url = URL.createObjectURL(file), ms = result.activeMs;
      setPlaying(false);
      // The previous render's URL is revoked by the effect that watches `rendered`.
      const usedProxies = opts.proxies && placed.some((c) => !!projectRef.current?.proxies[c.media]?.ready);
      setRendered({ url, width: outW, height: outH, from: scope?.from ?? 0, to: scope?.to ?? duration, proxies: usedProxies, bytes: file.size, ms });
      setStatus(`Rendered preview: ${outW}×${outH}, ${fmtTime(scope?.from ?? 0)}–${fmtTime(scope?.to ?? duration)}, ${fmtBytes(file.size)} in ${fmtDuration(ms)} — playing in the preview; Back to live preview to leave it`);
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError(e instanceof Error ? e.message : String(e));
    } finally {
      document.title = pageTitleRef.current;
      setJob(null);
    }
  };
  // Scrubbing the timeline while a rendered preview shows seeks it; playing it moves the playhead.
  useEffect(() => {
    const v = renderedVideoRef.current;
    if (!rendered || !v || !v.paused) return;
    const want = Math.max(0, Math.min(rendered.to - rendered.from, playheadRef.current - rendered.from));
    if (Math.abs(v.currentTime - want) > 0.05) v.currentTime = want;
  }, [seekToken, rendered]);

  const pxPerSec = (timelineWidth / Math.max(10, duration)) * zoom;
  /** The analysed music's beats as timeline instants; the ruler shows them when they are at least six pixels apart, else the downbeats. */
  const beats = useMemo(() => timelineBeats(timelineMusic, musicEnd), [timelineMusic, musicEnd]);
  const beatTicks = useMemo(() => {
    const period = beatPeriod(timelineMusic);
    if (!period) return [] as number[];
    if (period * pxPerSec >= 6) return beats;
    if (period * 4 * pxPerSec >= 6) return timelineBeats(timelineMusic, musicEnd, true);
    return [] as number[];
  }, [timelineMusic, musicEnd, pxPerSec, beats]);
  useEffect(() => {
    pxRef.current = pxPerSec;
  }, [pxPerSec]);
  /** Where the longest track ends: lanes draw out to here so an unused tail is visible, hatched, past the video. */
  const musicFarEnd = shortMode ? 0 : project.music.reduce((a, m) => Math.max(a, m.start + musicLength(m)), 0);
  const underClipId = under?.clip.id ?? null;
  useEffect(() => {
    steadyRef.current?.reset();
  }, [seekToken, underClipId]);
  /** Timeline seconds under a pointer, snapped to a nearby cut unless told not to. */
  const timeAtPointer = (el: HTMLDivElement, clientX: number, snap: boolean) => {
    const r = el.getBoundingClientRect();
    let t = Math.max(0, Math.min(duration, (clientX - r.left + el.scrollLeft) / pxPerSec));
    if (snap) {
      let snapped = false;
      for (const c of visibleCuts(placed)) {
        if (Math.abs(c - t) * pxPerSec <= SNAP_PX) {
          t = c;
          snapped = true;
          break;
        }
      }
      if (!snapped && snapBeats && beats.length) {
        const b = nearestBeat(beats, t, SNAP_PX / pxPerSec);
        if (b !== null) t = b;
      }
    }
    return t;
  };
  /**
   * The time under the pointer: the clock while hovering; while the pointer is held, plain seconds (3600s, 12.5s) in
   * the unit the title, music and range fields take, so a time can be read straight off the timeline and typed in.
   */
  const showHoverTime = (t: number) => {
    const el = hoverLabelRef.current;
    if (!el) return;
    const held = !!scrubRef.current;
    el.textContent = musicDragRef.current?.label ?? (held ? `${Math.round(t * 100) / 100}s` : fmtTime(t));
    el.dataset.held = held ? "true" : "false";
  };
  const onTimelinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    grabActionsRef.current.settle();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    scrubRef.current = { pointerId: e.pointerId };
    const t = timeAtPointer(el, e.clientX, !e.altKey);
    setPlayhead(t);
    setSeekToken((x) => x + 1);
    showHoverTime(t);
  };
  const onTimelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const t = timeAtPointer(el, e.clientX, !e.altKey);
    if (scrubRef.current) setPlayhead(t);
    if (hoverLineRef.current) {
      hoverLineRef.current.style.left = `${t * pxPerSec}px`;
      hoverLineRef.current.style.display = clipDragRef.current?.moved ? "none" : "block";
    }
    showHoverTime(t);
  };
  /* The shorts lane: a short is dragged to move it, its edges to trim it; the empty lane draws a new one. */
  const shortDragRef = useRef<{ id: string | null; kind: "move" | "from" | "to" | "draw"; startT: number; from: number; to: number; moved: boolean } | null>(null);
  const onShortsLanePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !timelineRef.current) return;
    e.stopPropagation();
    const t = timeAtPointer(timelineRef.current, e.clientX, !e.altKey);
    const target = e.target as HTMLElement;
    const id = (target.closest("[data-short-span]") as HTMLElement | null)?.dataset.shortSpan ?? null;
    const handle = target.dataset.shortHandle as "from" | "to" | undefined;
    const x = id ? shorts.find((y) => y.id === id) : null;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (x) {
      shortDragRef.current = { id: x.id, kind: handle ?? "move", startT: t, from: x.from, to: x.to, moved: false };
      selectShort(x.id, false);
    } else shortDragRef.current = { id: null, kind: "draw", startT: t, from: t, to: t, moved: false };
  };
  const onShortsLanePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = shortDragRef.current;
    if (!d || !timelineRef.current) return;
    const t = timeAtPointer(timelineRef.current, e.clientX, !e.altKey);
    const delta = t - d.startT;
    if (!d.moved && Math.abs(delta) * pxPerSec < 3) return;
    d.moved = true;
    const total = durationRef.current;
    if (d.kind === "draw") {
      const from = Math.min(d.startT, t), to = Math.max(d.startT, t);
      if (!d.id) {
        if (to - from < MIN_SHORT_SECONDS) return;
        d.id = addShortAt(from, to).id;
      } else updateShort(d.id, { from, to });
    } else if (d.kind === "move") {
      const len = d.to - d.from, from = Math.max(0, Math.min(total - len, d.from + delta));
      updateShort(d.id!, { from, to: from + len });
    } else if (d.kind === "from") updateShort(d.id!, { from: Math.min(d.to - MIN_SHORT_SECONDS, Math.max(0, d.from + delta)) });
    else updateShort(d.id!, { to: Math.max(d.from + MIN_SHORT_SECONDS, Math.min(total, d.to + delta)) });
    showHoverTime(t);
  };
  const onShortsLanePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = shortDragRef.current;
    if (!d) return;
    shortDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (!d.moved && d.id) selectShort(d.id, true);
  };
  /**
   * The pointer handling of a lane of spans (the Sound and Zoom lanes): a span is dragged to move it, its edges to trim
   * it, a click selects it; the empty lane draws a new one.
   */
  const spanLane = <T extends Span>(dragRef: { current: SpanDrag | null }, lane: { attr: string; handleAttr: string; list: () => T[]; add: (from: number, to: number) => T | null; update: (id: string, patch: { from?: number; to?: number }) => void; move: (id: string, from: number) => void; select: (id: string, jump?: boolean) => void; label: (s: T) => string; drawn: string }) => ({
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !timelineRef.current) return;
      e.stopPropagation();
      const t = timeAtPointer(timelineRef.current, e.clientX, !e.altKey);
      const target = e.target as HTMLElement;
      const id = (target.closest(`[${lane.attr}]`) as HTMLElement | null)?.getAttribute(lane.attr) ?? null;
      const handle = (target.getAttribute(lane.handleAttr) as "from" | "to" | null) ?? undefined;
      const s = id ? lane.list().find((x) => x.id === id) : null;
      e.currentTarget.setPointerCapture(e.pointerId);
      if (s) {
        dragRef.current = { id: s.id, kind: handle ?? "move", startT: t, from: s.from, to: s.to, moved: false };
        lane.select(s.id);
      } else dragRef.current = { id: null, kind: "draw", startT: t, from: t, to: t, moved: false };
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      if (!d || !timelineRef.current) return;
      const t = timeAtPointer(timelineRef.current, e.clientX, !e.altKey);
      const delta = t - d.startT;
      if (!d.moved && Math.abs(delta) * pxPerSec < 3) return;
      d.moved = true;
      if (d.kind === "draw") {
        const from = Math.min(d.startT, t), to = Math.max(d.startT, t);
        if (!d.id) {
          if (to - from < MIN_REGION_SECONDS) return;
          d.id = lane.add(from, to)?.id ?? null;
        } else lane.update(d.id, { from, to });
      } else if (d.kind === "move") lane.move(d.id!, d.from + delta);
      else if (d.kind === "from") lane.update(d.id!, { from: Math.min(d.to - MIN_REGION_SECONDS, d.from + delta) });
      else lane.update(d.id!, { to: Math.max(d.from + MIN_REGION_SECONDS, d.to + delta) });
      showHoverTime(t);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      if (!d.id) return;
      if (!d.moved) lane.select(d.id, true);
      else {
        const s = lane.list().find((x) => x.id === d.id);
        if (s) setStatus(d.kind === "draw" ? `${lane.label(s)} from ${fmtTime(s.from)} to ${fmtTime(s.to)} — ${lane.drawn}` : `${lane.label(s)} now from ${fmtTime(s.from)} to ${fmtTime(s.to)}`);
      }
    },
  });
  const soundLane = spanLane(regionDragRef, { attr: "data-sound-region", handleAttr: "data-region-handle", list: () => projectRef.current?.regions ?? [], add: (from, to) => addRegion(from, to), update: updateRegion, move: moveRegionTo, select: selectRegion, label: regionLabel, drawn: "its levels are in the Audio tab; drag it along the Sound lane, its edges to trim it" });
  const zoomLane = spanLane(zoomDragRef, { attr: "data-zoom-span", handleAttr: "data-zoom-handle", list: () => resolveZooms(projectRef.current?.zooms, placeClips(projectRef.current?.clips ?? [])), add: addZoom, update: updateZoom, move: moveZoomTo, select: selectZoom, label: (z) => `Zoom ${zoomLabel(z)}`, drawn: "drag the box on the picture to the part to show, wheel to push further in; the Crop tab has the sliders" });
  /* The Music lane in Short mode: the active short's bar is dragged to slide the song under the short, its edges to set where the music begins and ends; another short's bar selects that short. */
  const musicDragRef = useRef<{ shortId: string; trackId: string; kind: "slip" | "from" | "to"; startT: number; track0: MusicTrack; moved: boolean; label?: string } | null>(null);
  const onMusicLanePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !timelineRef.current) return;
    const target = e.target as HTMLElement;
    const bar = target.closest("[data-short-music]") as HTMLElement | null;
    if (!bar) return; // the empty lane scrubs like the ruler
    e.stopPropagation();
    const trackId = bar.dataset.shortMusic ?? "", shortId = bar.dataset.shortMusicOf ?? "";
    const x = shorts.find((y) => y.id === shortId);
    const track = x ? shortMusicOf(x, project.media).find((m) => m.id === trackId) : undefined;
    if (!x || !track) return;
    if (x.id !== activeShort?.id) {
      selectShort(x.id, true);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    musicDragRef.current = { shortId, trackId, kind: (target.dataset.shortMusicHandle as "from" | "to" | undefined) ?? "slip", startT: timeAtPointer(timelineRef.current, e.clientX, false), track0: track, moved: false };
  };
  const onMusicLanePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = musicDragRef.current;
    if (!d || !timelineRef.current) return;
    const t = timeAtPointer(timelineRef.current, e.clientX, false);
    const delta = t - d.startT;
    if (!d.moved && Math.abs(delta) * pxPerSec < 3) return;
    d.moved = true;
    const x = shorts.find((y) => y.id === d.shortId);
    if (!x) return;
    const songLen = project.media[d.track0.media]?.duration ?? d.track0.out, shortLen = x.to - x.from;
    let next: MusicTrack;
    if (d.kind === "slip") {
      // The waveform follows the pointer: dragged right, earlier parts of the song come under the short's start.
      let inPoint = d.track0.in - delta;
      const g = d.track0.beats;
      if (g) {
        const within = SNAP_PX / pxPerSec;
        let best: number | null = null;
        for (const b of g.drop !== null ? [g.drop, ...g.beats] : g.beats) if (Math.abs(b - inPoint) <= within && (best === null || Math.abs(b - inPoint) < Math.abs(best - inPoint))) best = b;
        if (best !== null) inPoint = best;
      }
      next = slipTrack(d.track0, inPoint, songLen);
      d.label = `${fmtTime(next.in)} into the song`;
    } else if (d.kind === "from") {
      next = trimTrackStart(d.track0, d.track0.start + delta, shortLen);
      d.label = `music from ${fmtTime(next.start)} into the short`;
    } else {
      next = trimTrackEnd(d.track0, Math.min(shortLen, d.track0.start + musicLength(d.track0)) + delta, shortLen, songLen);
      d.label = next.out >= songLen - 1e-3 ? "music to the short's end" : `music to ${fmtTime(next.start + musicLength(next))} into the short`;
    }
    setShortMusic(d.shortId, (tracks) => tracks.map((m) => (m.id === d.trackId ? next : m)));
  };
  const onMusicLanePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = musicDragRef.current;
    if (!d) return;
    musicDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (!d.moved) setTab("shorts");
  };
  const onTimelinePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubRef.current) return;
    scrubRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setSeekToken((x) => x + 1);
    showHoverTime(timeAtPointer(e.currentTarget, e.clientX, !e.altKey));
  };
  const onTimelinePointerLeave = () => {
    if (hoverLineRef.current) hoverLineRef.current.style.display = "none";
  };
  /**
   * Change the zoom keeping the playhead where it is on screen (or centred if it was out of view); with an anchor
   * (the pointer, for wheel zoom) that point stays put instead and the playhead is only nudged into view.
   */
  const zoomTo = useCallback((z: number, anchor?: { t: number; x: number }) => {
    const el = timelineRef.current;
    const from = zoomRef.current;
    const next = Math.max(1, Math.min(ZOOM_MAX, z));
    if (next === from) return;
    const pxNow = pxRef.current, pxNext = (pxNow / from) * next;
    setZoom(next);
    if (!el) return;
    const view = el.clientWidth;
    const ph = playheadRef.current * pxNext;
    let left: number;
    if (anchor) {
      left = anchor.t * pxNext - anchor.x;
      if (ph < left + 16) left = ph - 16;
      else if (ph > left + view - 16) left = ph - view + 16;
    } else {
      const phNow = playheadRef.current * pxNow - el.scrollLeft;
      left = phNow >= 0 && phNow <= view ? ph - phNow : ph - view / 2;
    }
    scrollAfterZoomRef.current = Math.max(0, left);
  }, []);
  // Fit a span (a selected short) to the timeline's full width and scroll to its start.
  const fitTimelineToShort = useCallback((from: number, to: number) => {
    const el = timelineRef.current;
    if (!el) return;
    const span = Math.max(0.1, to - from);
    const fit = Math.max(1, Math.min(ZOOM_MAX, (durationRef.current / span) * 0.94));
    const px = (el.clientWidth / Math.max(10, durationRef.current)) * fit;
    const left = Math.max(0, from * px - 24);
    if (Math.abs(fit - zoomRef.current) > 1e-3) {
      setZoom(fit);
      scrollAfterZoomRef.current = left;
    } else el.scrollLeft = left;
  }, []);
  // The scroll position for a new zoom is applied once the wider lane is in the DOM, before it paints.
  useLayoutEffect(() => {
    const el = timelineRef.current, left = scrollAfterZoomRef.current;
    if (!el || left === null) return;
    scrollAfterZoomRef.current = null;
    el.scrollLeft = left;
  }, [zoom]);
  // ⌘/Ctrl + wheel over the timeline zooms around the pointer; a plain wheel scrolls as usual.
  useEffect(() => {
    const el = timelineRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left;
      zoomTo(zoomRef.current * Math.exp(-e.deltaY * 0.005), { t: (x + el.scrollLeft) / pxRef.current, x });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomTo]);
  // While playing, the view follows the playhead: when it runs off the right edge the timeline scrolls on — unless the
  // user scrolled the timeline by hand, which stops the following until play or pause brings the playhead back.
  const followRef = useRef(true);
  // Where the editor itself last scrolled the lane to: a scroll event landing there is the editor's own, anything
  // else is the user's hand (a counter would drift when the browser merges two of our scrolls into one event).
  const ownTargetRef = useRef<number | null>(null);
  const scrollTimelineTo = useCallback((left: number) => {
    const el = timelineRef.current;
    if (!el) return;
    const next = Math.max(0, Math.min(left, el.scrollWidth - el.clientWidth));
    if (Math.abs(el.scrollLeft - next) < 1) return;
    ownTargetRef.current = next;
    el.scrollLeft = next;
  }, []);
  const onTimelineScroll = () => {
    const el = timelineRef.current;
    if (!el) return;
    if (ownTargetRef.current !== null && Math.abs(el.scrollLeft - ownTargetRef.current) < 1.5) {
      ownTargetRef.current = null;
      return;
    }
    ownTargetRef.current = null;
    if (playingRef.current) followRef.current = false;
  };
  useEffect(() => {
    if (!playing || scrubRef.current || !followRef.current) return;
    const el = timelineRef.current;
    if (!el) return;
    const px = playhead * pxPerSec, view = el.clientWidth;
    if (px < el.scrollLeft || px > el.scrollLeft + view - 24) scrollTimelineTo(px - view * 0.2);
  }, [playhead, playing, pxPerSec, scrollTimelineTo]);
  // Play or pause: follow again, and bring the playhead into view if it is off screen.
  useEffect(() => {
    followRef.current = true;
    const el = timelineRef.current;
    if (!el) return;
    const px = playheadRef.current * pxRef.current, view = el.clientWidth;
    if (px < el.scrollLeft + 8 || px > el.scrollLeft + view - 8) scrollTimelineTo(px - view * 0.3);
  }, [playing, scrollTimelineTo]);
  const stepBack = useRepeat((shift) => stepTo(playheadRef.current - (shift ? 1 : 1 / fpsRef.current)));
  const stepForward = useRepeat((shift) => stepTo(playheadRef.current + (shift ? 1 : 1 / fpsRef.current)));
  /* A landscape music track is dragged along its lane to move it, snapping to the video's start, the cuts and the crossfade point after the track before it (⌥ drags freely); the move is committed once, when the pointer lifts. */
  const beginMusicMove = (e: React.PointerEvent<HTMLButtonElement>, m: MusicTrack) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    musicMoveRef.current = { id: m.id, start0: m.start, start: m.start, startX: e.clientX, moved: false, pointerId: e.pointerId };
  };
  const moveMusicMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = musicMoveRef.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.startX) < 4) return;
    d.moved = true;
    const track = project.music.find((m) => m.id === d.id);
    if (!track) return;
    let start = clampMusicStart(d.start0 + (e.clientX - d.startX) / pxPerSec, track, duration);
    if (!e.altKey) {
      const tol = SNAP_PX / pxPerSec;
      const marks = [0, ...visibleCuts(placed), ...project.music.filter((m) => m.id !== d.id && m.lane === track.lane).flatMap((m) => [m.start + musicLength(m) - fill.overlap, m.start + musicLength(m)])];
      let best = start, dist = tol;
      for (const x of marks) {
        const dd = Math.abs(x - start);
        if (dd < dist) {
          best = clampMusicStart(x, track, duration);
          dist = dd;
        }
      }
      start = best;
    }
    d.start = start;
    e.currentTarget.style.left = `${start * pxPerSec}px`;
    if (hoverLineRef.current) hoverLineRef.current.style.left = `${start * pxPerSec}px`;
    showHoverTime(start);
  };
  const endMusicMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = musicMoveRef.current;
    if (!d) return;
    musicMoveRef.current = null;
    if (e.currentTarget.hasPointerCapture(d.pointerId)) e.currentTarget.releasePointerCapture(d.pointerId);
    if (!d.moved) return;
    suppressClickRef.current = true;
    const start = Math.round(d.start * 100) / 100;
    updateMusic(d.id, { start });
    setSelectedMusic(d.id);
    setStatus(`${project.media[project.music.find((m) => m.id === d.id)?.media ?? ""]?.name ?? "The track"} now starts at ${fmtTime(start)}`);
  };
  /** Dragging a drive clip along the lane moves it before the clip the pointer is over (intro scenes stay put). */
  const beginClipDrag = (e: React.PointerEvent<HTMLButtonElement>, c: (typeof placed)[number]) => {
    if (e.button !== 0 || c.introRole) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    clipDragRef.current = { id: c.id, startX: e.clientX, moved: false, pointerId: e.pointerId, before: undefined };
  };
  const moveClipDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = clipDragRef.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.startX) < 5) return;
    d.moved = true;
    const el = timelineRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const t = (e.clientX - r.left + el.scrollLeft) / pxPerSec;
    const main = placed.filter((c) => !c.introRole);
    let idx = main.findIndex((c) => t < (c.start + c.end) / 2);
    if (idx < 0) idx = main.length;
    d.before = idx < main.length ? main[idx].id : null;
    const x = idx < main.length ? main[idx].start : (main[main.length - 1]?.end ?? 0);
    if (dropLineRef.current) {
      dropLineRef.current.style.display = "block";
      dropLineRef.current.style.left = `${x * pxPerSec - 1}px`;
    }
  };
  const endClipDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = clipDragRef.current;
    if (!d) return;
    clipDragRef.current = null;
    if (dropLineRef.current) dropLineRef.current.style.display = "none";
    if (e.currentTarget.hasPointerCapture(d.pointerId)) e.currentTarget.releasePointerCapture(d.pointerId);
    if (!d.moved || d.before === undefined) return;
    suppressClickRef.current = true;
    const before = d.before;
    setProject((p) => ({ ...p, clips: reorderClip(p.clips, d.id, before) }));
    setSelected(d.id);
  };
  const first = project.media[project.clips[0]?.media ?? ""];
  const sourceAspect = first?.width && first.height ? first.width / first.height : 16 / 9;
  // The preview takes the export frame's shape, so a vertical cut is seen as it will come out.
  const underMedia = under ? project.media[under.clip.media] : null;
  const previewAspect = pictureView && under && underMedia?.width && underMedia.height ? pictureAspect(under.clip.transform, underMedia.width, underMedia.height) : frameAspect(previewFrame, first?.width || 16, first?.height || 9);
  // The selected label's box on the preview (fractions of the frame), while it is on: what the drag handle sits over.
  const shownLabels = drawnView.labels ?? [];
  const selLabel = selectedLabel ? shownLabels.find((l) => l.id === selectedLabel) : undefined;
  const selArt = selLabel ? labelArt.get(labelSource(selLabel)) : undefined;
  const labelRect = useMemo(() => {
    if (!selLabel || !selArt || pictureView || playhead < selLabel.start || playhead > selLabel.start + selLabel.duration) return null;
    const b = labelBox(selLabel, selArt.width / selArt.height, 1, 1 / previewAspect, drawnView.safeArea);
    return { x: b.x, y: b.y * previewAspect, w: b.w, h: b.h * previewAspect };
  }, [selLabel, selArt, pictureView, playhead, previewAspect, drawnView.safeArea]);
  /** The window on the clip under the playhead, as fractions of its picture: the overlay of the picture view (a drag shows where it is going). */
  const windowRect = useMemo(() => {
    if (!under || !underMedia?.width || !underMedia.height) return null;
    const quarter = under.clip.transform.rotate % 2 === 1;
    // Picking a zoom's area: the box of its full push, wherever the playhead is inside it.
    if (pickingZoom) {
      const z = dragZoom ?? pickingZoom;
      return windowInPicture(under.clip.transform.crop, reframeAt(frameKeysOf(under.clip.id), under.sourceTime), frameAspect(previewFrame, underMedia.width, underMedia.height), underMedia.width, underMedia.height, quarter, { zoom: z.zoom, cx: z.cx, cy: z.cy });
    }
    if (!framedPreview) return null;
    const key = dragKey ?? reframeAt(frameKeysOf(under.clip.id), under.sourceTime);
    return windowInPicture(under.clip.transform.crop, key, frameAspect(previewFrame, underMedia.width, underMedia.height), underMedia.width, underMedia.height, quarter);
  }, [under, framedPreview, underMedia, dragKey, previewFrame, pickingZoom, dragZoom, frameKeysOf]);
  const thumbH = Math.min(THUMB_HEIGHT, first?.height ?? THUMB_HEIGHT);
  const thumbSize = `${Math.round((sourceAspect * thumbH) / 2) * 2}×${thumbH}`;

  // The timeline panel, rendered under the row or alone while an export runs.
  // The lanes share the panel's height by flex: the video lane three parts, each title row and music lane one, with
  // floors so a short panel still shows every lane; nothing scrolls vertically.
  const laneVideo = { flex: "3 1 0px", minHeight: 28 } as const;
  // The Intro lane tops the timeline whenever an intro exists (landscape only): it lays out the intro's scenes and card.
  const showIntroLane = !shortMode && !!introReg;
  const laneIntro = { flex: "1 1 0px", minHeight: 20 } as const;
  const laneTitles = { flex: `${titleLaneOf.count} 1 0px`, minHeight: Math.max(0, titleLaneOf.count * 20 - 2) } as const;
  const laneMusic = { flex: "1 1 0px", minHeight: 18 } as const;
  /** Short mode: the three landscape lanes give way to one lane with the shorts' own songs, tall enough for a waveform. */
  const laneShortMusic = { flex: "1.8 1 0px", minHeight: 30 } as const;
  // The shorts lane shows whenever there are shorts, and in Short mode from the start.
  const showShortsLane = shortMode || shorts.length > 0;
  const laneShorts = { flex: "1 1 0px", minHeight: 22 } as const;
  // The Sound lane (regions) shows in landscape whenever there is footage to mark.
  const showSoundLane = !shortMode && project.clips.length > 0;
  const laneRegions = { flex: "1 1 0px", minHeight: 20 } as const;
  // The smallest the timeline pane may be: every lane at its floor plus the header, the hint line and padding. The rows
  // split holds it as a hard floor, so a notice or a result card above the rows squeezes the preview, never the lanes.
  const timelineFloor = 216 + 20 * titleLaneOf.count + (showIntroLane ? 24 : 0) + (showShortsLane ? 26 : 0) + (showSoundLane ? 48 : 0) - (shortMode ? 32 : 0);
  const timelinePanel = (
      <div className="panel flex h-full min-h-0 flex-col select-none overflow-hidden p-2" data-timeline>
        <div className="mb-1.5 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
          <span className="readout">Timeline</span>
          <span className="text-[11.5px] text-faint tabular">{placed.length ? `${placed.length} clip${placed.length === 1 ? "" : "s"} · ${fmtTime(duration)}` : "empty"}</span>
          <label className="ml-auto flex items-center gap-1.5 text-[12px] text-muted">
            Zoom
            <input type="range" min={1} max={ZOOM_MAX} step={1} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} className={cn(RANGE, "w-28 max-sm:w-16")} aria-label="Timeline zoom" title="Zoom (⌘/Ctrl + wheel over the timeline zooms around the pointer)" />
          </label>
          <button type="button" onClick={() => zoomTo(1)} disabled={zoom === 1} className={cn(GHOST, "h-7 px-2 text-[12px]")} title="Fit the whole timeline in view">
            Fit
          </button>
          <button type="button" onClick={() => setShortcutsOpen(true)} className={cn(GHOST, "h-7 px-2 text-[12px]")} title="Every keyboard shortcut (?)" aria-label="Keyboard shortcuts" data-shortcuts>
            <Keyboard size={13} /> <span className="max-sm:hidden">Shortcuts</span>
          </button>
        </div>
        <div className="flex min-h-0 flex-1" data-timeline-lanes>
          <div className="flex min-h-0 w-14 shrink-0 flex-col overflow-hidden pr-1.5 text-right text-[10.5px] leading-none text-faint select-none" style={{ paddingBottom: scrollbarH }} aria-hidden>
            <div className="h-5 shrink-0" />
            {showIntroLane && <div className="mt-1 flex items-center justify-end" style={laneIntro} title="Where each intro scene is borrowed from in the original footage">Intro</div>}
            <div className="mt-1 flex items-center justify-end" style={laneVideo}>Video</div>
            {showShortsLane && <div className="mt-1 flex items-center justify-end" style={laneShorts}>Shorts</div>}
            <div className="mt-1 flex items-center justify-end" style={laneTitles}>Titles</div>
            {showSoundLane && <div className="mt-1 flex items-center justify-end" style={laneRegions} title="Sound regions: parts of the video mixed their own way (Audio tab)">Sound</div>}
            {showSoundLane && <div className="mt-1 flex items-center justify-end" style={laneRegions} title="Zooms: parts of the video pushed into a point of the picture (Crop tab)">Zoom</div>}
            {shortMode ? (
              <div className="mt-1 flex items-center justify-end" style={laneShortMusic} title="Each short's own song; the landscape lanes play no part in a short">Music</div>
            ) : (
              [0, 1, 2].map((lane) => (
                <div key={lane} className="mt-1 flex items-center justify-end" style={laneMusic}>Music {lane + 1}</div>
              ))
            )}
          </div>
        <div ref={timelineRef} className="relative min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-hidden" onScroll={onTimelineScroll} onPointerDown={onTimelinePointerDown} onPointerMove={onTimelinePointerMove} onPointerUp={onTimelinePointerUp} onPointerCancel={onTimelinePointerUp} onPointerLeave={onTimelinePointerLeave} data-timeline-scroll>
          <div className="relative flex h-full flex-col" style={{ width: Math.max(100, Math.max(duration, musicFarEnd) * pxPerSec + 40) }}>
            {/* ruler */}
            <div className="h-5 shrink-0 cursor-ew-resize border-b border-edge text-[10px] text-faint" data-ruler title="Click or drag to scrub; snaps to cuts (hold ⌥ to scrub freely)">
              {Array.from({ length: Math.ceil(duration / rulerStep(duration, zoom)) + 1 }, (_, i) => i * rulerStep(duration, zoom)).map((t) => (
                <span key={t} className="absolute top-0" style={{ left: t * pxPerSec }}>
                  {fmtTime(t)}
                </span>
              ))}
              {beatTicks.map((t) => (
                <span key={t} className="pointer-events-none absolute bottom-0 h-1.5 w-px bg-accent/70" style={{ left: t * pxPerSec }} data-beat-tick={t} />
              ))}
            </div>
            {/* intro lane — markers over the ORIGINAL footage showing where each intro scene is borrowed from */}
            {showIntroLane && introReg && (
              <div className="relative mt-1" style={laneIntro} data-intro-lane>
                {introSources.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => { setTab("intro"); stepTo((s.from + s.to) / 2); }}
                    className="absolute top-0 flex h-full items-center justify-center overflow-hidden rounded-[3px] border border-[#8b5cf6]/70 bg-[#8b5cf6]/25 px-1 text-[10px] leading-none text-ink hover:bg-[#8b5cf6]/40"
                    style={{ left: s.from * pxPerSec, width: Math.max(3, (s.to - s.from) * pxPerSec) }}
                    title={`Intro scene ${s.n} is borrowed from here · ${fmtTime(s.to - s.from)} — click to jump to the original footage`}
                    data-intro-scene={s.id}
                  >
                    {s.n}
                  </button>
                ))}
              </div>
            )}
            {/* video lane */}
            <div className="relative mt-1" style={laneVideo} data-video-lane>
              {regionTints("camera")}
              {placed.map((c, i) => {
                // Joined clips draw as one continuous bar: no edge or gap at the hidden cut, and only the first carries a label.
                const { joinsNext, runCount, runEnd } = runInfo[i];
                return (
                  <button
                    key={c.id}
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      beginClipDrag(e, c);
                    }}
                    onPointerMove={moveClipDrag}
                    onPointerUp={endClipDrag}
                    onPointerCancel={endClipDrag}
                    onClick={() => {
                      if (suppressClickRef.current) {
                        suppressClickRef.current = false;
                        return;
                      }
                      setSelected(c.id);
                      setSelectedMusic(null);
                      setSelectedTransition(null);
                      setSelectedRegion(null);
                      setSelectedZoom(null);
                      setPlayhead(c.start);
                      setSeekToken((t) => t + 1);
                    }}
                    className={cn("absolute top-0 flex h-full flex-col justify-center overflow-hidden border text-left text-[11.5px]", c.joinedToPrevious ? "rounded-l-none border-l-0 pl-0" : "rounded-l-[var(--radius-sm)] pl-2", joinsNext ? "rounded-r-none border-r-0 pr-0" : "rounded-r-[var(--radius-sm)] pr-2", selectedRun.has(c.id) ? "border-accent bg-accent-soft text-ink" : c.introRole && introReg && i <= introReg.scenes.length ? "border-[#d9a400]/60 bg-[#d9a400]/15 text-muted" : "border-edge bg-raised text-muted")}
                    style={{ left: c.start * pxPerSec, width: Math.max(4, (c.end - c.start) * pxPerSec - (joinsNext ? 0 : 1)) }}
                    title={`${c.introRole === "card" ? "Intro title card · " : c.introRole ? "Intro scene · " : ""}${project.media[c.media]?.name} ${fmtTime(c.in)}–${fmtTime(c.out)}${c.joinedToPrevious ? " · joined to the previous clip" : ""}${describeWhere(project, project.media[c.media]) ? ` · ${describeWhere(project, project.media[c.media])}` : ""}${c.introRole ? "" : " · drag to move it"}`}
                    data-clip={c.id}
                    data-joined={c.joinedToPrevious ? "true" : undefined}
                    data-intro-clip={c.introRole}
                  >
                    {c.reframe?.keys.map((k) => {
                      const at = c.start + (k.t - c.in) / clipSpeed(c);
                      if (at < c.start - 1e-6 || at > c.end + 1e-6) return null;
                      return <span key={k.t} className={cn("pointer-events-none absolute bottom-0.5 h-2 w-2 rotate-45 border border-white/80", k.hold ? "bg-warn" : "bg-accent")} style={{ left: (at - c.start) * pxPerSec - 4 }} title={`Window key at ${fmtTime(at)}${k.hold ? " (held)" : ""}`} data-key-mark={k.t} />;
                    })}
                    {!c.joinedToPrevious && (
                      <>
                        <span className="block truncate font-medium">
                          {c.introRole === "card" ? "Title card" : c.introRole ? `Intro ${introReg ? introReg.scenes.findIndex((s) => s.id === c.id) + 1 : ""}` : project.media[c.media]?.name}
                          {runCount > 1 ? ` +${runCount - 1}` : ""}
                        </span>
                        <span className="block truncate text-faint">
                          {clipSpeed(c) !== 1 ? `${clipSpeed(c)}× · ` : ""}
                          {c.grade.lut !== "none" || c.grade.exposure || c.grade.saturation !== 1 ? "graded · " : ""}
                          {c.transform.rotate || c.transform.straighten || c.transform.crop.w !== 1 || c.transform.crop.h !== 1 ? "cropped · " : ""}
                          {runCount > 1 ? `${runCount} joined · ${fmtTime(runEnd - c.start)}` : fmtTime(c.end - c.start)}
                        </span>
                      </>
                    )}
                  </button>
                );
              })}
              {range && <div className="pointer-events-none absolute top-0 h-full border-x-2 border-accent bg-accent/10" style={{ left: range.from * pxPerSec, width: (range.to - range.from) * pxPerSec }} title={`Export range ${fmtTime(range.from)} → ${fmtTime(range.to)}`} data-export-band />}
              {job?.kind === "export" && job.progress && job.label !== "Test render" && <div className="pointer-events-none absolute top-0 h-full bg-accent/25" style={{ left: (range?.from ?? 0) * pxPerSec, width: Math.max(0, job.progress.timelineT) * pxPerSec }} title={`Rendered up to ${fmtTime((range?.from ?? 0) + job.progress.timelineT)}`} data-export-progress-band />}
              {windows.map((w) => (
                <button
                  key={w.incoming.id}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    setTab("trim");
                    focusTransition(w.incoming.id);
                  }}
                  className={cn("absolute top-0 flex h-full items-center justify-center border-x border-ink/60 bg-white/50 text-[11px] text-ink hover:bg-white/70", selectedTransition === w.incoming.id && "bg-accent-soft ring-2 ring-accent")}
                  style={{ left: w.start * pxPerSec, width: Math.max(8, (w.end - w.start) * pxPerSec) }}
                  title={`${TRANSITIONS.find((t) => t.kind === w.kind)?.name} · ${(w.end - w.start).toFixed(2)} s${w.note ? ` — ${w.note}` : ""} — click to change or remove`}
                  aria-label={`Transition at ${fmtTime(w.cut)}`}
                  data-transition
                >
                  ⋈
                </button>
              ))}
              {activeStops.map((st) => (
                <button
                  key={stopKey(st)}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    setTab("trim");
                    stepTo(st.stillFrom);
                  }}
                  className="absolute top-0 h-full border-x border-[#e5484d]/70 bg-[repeating-linear-gradient(135deg,rgba(229,72,77,0.35)_0_4px,transparent_4px_8px)] hover:bg-[#e5484d]/25"
                  style={{ left: st.from * pxPerSec, width: Math.max(3, (st.to - st.from) * pxPerSec) }}
                  title={`Stop: still for ${st.seconds.toFixed(1)} s — Cut out in Trim removes this part`}
                  aria-label={`Stop at ${fmtTime(st.stillFrom)}`}
                  data-stop-band
                />
              ))}
            </div>
            {/* shorts lane: each short a span to drag or trim; the empty lane draws a new one */}
            {showShortsLane && (
              <div className="relative mt-1" style={laneShorts} data-shorts-lane onPointerDown={onShortsLanePointerDown} onPointerMove={onShortsLanePointerMove} onPointerUp={onShortsLanePointerUp} onPointerCancel={onShortsLanePointerUp}>
                {!shorts.length && <div className="pointer-events-none absolute inset-0 flex items-center rounded-[3px] border border-dashed border-edge px-2 text-[10.5px] text-faint">Drag here to draw a short, or press N at the playhead</div>}
                {shorts.map((x, i) => {
                  const active = activeShort?.id === x.id;
                  return (
                    <div key={x.id} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") selectShort(x.id); }} className={cn("absolute top-0 flex h-full cursor-grab items-center overflow-hidden rounded-[3px] border px-1.5 text-[10.5px] select-none", active ? "z-10 border-accent bg-accent/30 text-ink" : "border-edge bg-accent/10 text-muted", x.loop !== "off" && "border-dashed")} style={{ left: x.from * pxPerSec, width: Math.max(6, (x.to - x.from) * pxPerSec) }} title={`${x.name} · ${fmtTime(x.from)}–${fmtTime(x.to)} · drag to move it, its edges to trim it`} data-short-span={x.id} data-active={active ? "true" : "false"}>
                      <span className="pointer-events-none truncate">{String(i + 1).padStart(2, "0")} {x.name} · {(x.to - x.from).toFixed(1)} s</span>
                      <span className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-accent/60" data-short-handle="from" />
                      <span className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-accent/60" data-short-handle="to" />
                    </div>
                  );
                })}
              </div>
            )}
            {/* title lanes: overlapping titles stack */}
            <div className="relative mt-1" style={laneTitles} data-title-lane>
              {!project.titles.length && !project.labels?.length && project.clips.length > 0 && <div className="pointer-events-none absolute inset-0 flex items-center rounded-[3px] border border-dashed border-edge px-2 text-[10.5px] text-faint">Titles, lower thirds and labels from the Titles tab land here</div>}
              {project.titles.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    setTab("titles");
                    focusTitle(t);
                  }}
                  className={cn("absolute truncate rounded-[3px] bg-[#e5484d]/70 px-1 text-left text-[10.5px] text-white", selectedTitle === t.id && "ring-2 ring-white/90", (shortMode ? t.short !== activeShort?.id : !!t.short) && "opacity-35")}
                  style={{ left: t.start * pxPerSec, width: Math.max(4, t.duration * pxPerSec), top: `${((titleLaneOf.lanes[t.id] ?? 0) / titleLaneOf.count) * 100}%`, height: `calc(${100 / titleLaneOf.count}% - 2px)` }}
                  title={t.text}
                >
                  {t.text}
                </button>
              ))}
              {(project.labels ?? []).map((raw) => {
                const l = labelDrag?.id === raw.id ? { ...raw, ...labelDrag.patch } : raw;
                return (
                  <div
                    key={l.id}
                    role="button"
                    tabIndex={0}
                    onPointerDown={(e) => onLabelBarDown(e, raw)}
                    onPointerMove={onLabelBarMove}
                    onPointerUp={onLabelBarUp}
                    onPointerCancel={onLabelBarUp}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        setTab("titles");
                        focusLabel(raw);
                      }
                    }}
                    className={cn("absolute flex cursor-grab touch-none items-center gap-1 truncate rounded-[3px] bg-[#0d9488]/80 px-1 text-left text-[10.5px] text-white select-none", selectedLabel === l.id && "ring-2 ring-white/90", (shortMode ? l.short !== activeShort?.id : !!l.short) && "opacity-35")}
                    style={{ left: l.start * pxPerSec, width: Math.max(4, l.duration * pxPerSec), top: `${((titleLaneOf.lanes[l.id] ?? 0) / titleLaneOf.count) * 100}%`, height: `calc(${100 / titleLaneOf.count}% - 2px)` }}
                    title={`${labelName(project, l)} — a label: drag to move it, drag an edge to trim it, click to open it`}
                    data-label-bar={l.id}
                  >
                    <ImageIcon size={10} className="shrink-0" />
                    <span className="truncate">{labelName(project, l)}</span>
                  </div>
                );
              })}
            </div>
            {/* sound lane: each region a span to drag or trim; the empty lane draws a new one */}
            {showSoundLane && (
              <div className="relative mt-1" style={laneRegions} data-sound-lane onPointerDown={soundLane.onPointerDown} onPointerMove={soundLane.onPointerMove} onPointerUp={soundLane.onPointerUp} onPointerCancel={soundLane.onPointerUp}>
                {!regions.length && <div className="pointer-events-none absolute inset-0 flex items-center rounded-[3px] border border-dashed border-edge px-2 text-[10.5px] text-faint">Sound: drag here to mark a part with the video&apos;s own sound, or quieter music — the Audio tab sets its levels</div>}
                {regions.map((r) => {
                  const sel = selectedRegion === r.id;
                  return (
                    <div key={r.id} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") selectRegion(r.id, true); }} className={cn("absolute top-0 flex h-full cursor-grab items-center overflow-hidden rounded-[3px] border px-1.5 text-[10.5px] select-none", sel ? "z-10 border-ink bg-[#3fb27f]/40 text-ink" : "border-transparent bg-[#3fb27f]/25 text-muted hover:bg-[#3fb27f]/35")} style={{ left: r.from * pxPerSec, width: Math.max(4, (r.to - r.from) * pxPerSec) }} title={`${regionLabel(r)} · ${fmtTime(r.from)}–${fmtTime(r.to)} — drag to move it, its edges to trim it; Delete removes it once selected`} data-sound-region={r.id}>
                      <span className="pointer-events-none truncate">{r.name ? `${r.name} · ` : ""}{regionLabel(r)}</span>
                      <span className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-[#3fb27f]/70" data-region-handle="from" />
                      <span className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-[#3fb27f]/70" data-region-handle="to" />
                    </div>
                  );
                })}
              </div>
            )}
            {/* zoom lane: each zoom a span to drag or trim; the empty lane draws a new one */}
            {showSoundLane && (
              <div className="relative mt-1" style={laneRegions} data-zoom-lane onPointerDown={zoomLane.onPointerDown} onPointerMove={zoomLane.onPointerMove} onPointerUp={zoomLane.onPointerUp} onPointerCancel={zoomLane.onPointerUp}>
                {!zooms.length && <div className="pointer-events-none absolute inset-0 flex items-center rounded-[3px] border border-dashed border-edge px-2 text-[10.5px] text-faint">Zoom: drag here to push into a part of the picture, or press Z at the playhead — then drag the box on the preview to the part to show</div>}
                {zooms.map((z) => {
                  const sel = selectedZoom === z.id;
                  return (
                    <div key={z.id} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") selectZoom(z.id, true); }} className={cn("absolute top-0 flex h-full cursor-grab items-center overflow-hidden rounded-[3px] border px-1.5 text-[10.5px] select-none", sel ? "z-10 border-ink bg-[#d97706]/40 text-ink" : "border-transparent bg-[#d97706]/25 text-muted hover:bg-[#d97706]/35")} style={{ left: z.from * pxPerSec, width: Math.max(4, (z.to - z.from) * pxPerSec) }} title={`Zoom ${zoomLabel(z)} · ${fmtTime(z.from)}–${fmtTime(z.to)} — drag to move it, its edges to trim it, click to select it and go to its middle; Delete removes it once selected`} data-zoom-span={z.id}>
                      <span className="pointer-events-none truncate">{z.name ? `${z.name} · ` : ""}{zoomLabel(z)}</span>
                      <span className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-[#d97706]/70" data-zoom-handle="from" />
                      <span className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-[#d97706]/70" data-zoom-handle="to" />
                    </div>
                  );
                })}
              </div>
            )}
            {/* music: in Short mode one lane with every short's own song; otherwise the three landscape lanes */}
            {shortMode && (
              <div className="relative mt-1" style={laneShortMusic} data-short-music-lane onPointerDown={onMusicLanePointerDown} onPointerMove={onMusicLanePointerMove} onPointerUp={onMusicLanePointerUp} onPointerCancel={onMusicLanePointerUp} onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); addDropped(e.dataTransfer); }}>
                {activeShort && !shortMusicOf(activeShort, project.media).length && (
                  <div className="pointer-events-none absolute inset-y-0 flex items-center rounded-[3px] border border-dashed border-accent/60 px-2 text-[10.5px] text-faint" style={{ left: activeShort.from * pxPerSec, width: Math.max(6, (activeShort.to - activeShort.from) * pxPerSec) }} data-short-music-empty>
                    <span className="truncate">Drop a song here, or pick one in the Shorts tab</span>
                  </div>
                )}
                {shorts.map((x) =>
                  shortMusicOf(x, project.media).map((m) => {
                    const start = x.from + m.start, end = Math.min(x.to, start + musicLength(m));
                    if (end <= start + 1e-6) return null;
                    const active = x.id === activeShort?.id;
                    const song = project.media[m.media];
                    const w = Math.max(6, (end - start) * pxPerSec);
                    const tail = active && x.to - end > 0.05 ? (x.to - end) * pxPerSec : 0;
                    return (
                      <Fragment key={m.id}>
                        <div
                          role="button"
                          tabIndex={active ? 0 : -1}
                          onKeyDown={(e) => { if (e.key === "Enter") setTab("shorts"); }}
                          className={cn("absolute top-0 flex h-full items-start overflow-hidden rounded-[3px] border select-none", active ? "z-10 cursor-grab border-accent bg-accent/15 text-ink" : "border-edge bg-raised/70 text-muted opacity-40 hover:opacity-70", m.muted && "opacity-30")}
                          style={{ left: start * pxPerSec, width: w }}
                          title={active ? `${song?.name ?? "song"} from ${fmtTime(m.in)} — drag the waveform to choose where in the song the short starts, its edges to set where the music begins and ends in the short` : `${x.name}: ${song?.name ?? "song"} from ${fmtTime(m.in)} — click to work on that short`}
                          data-short-music={m.id}
                          data-short-music-of={x.id}
                          data-active={active ? "true" : "false"}
                        >
                          <WaveBars peaks={songPeaks[m.media] ?? null} songSeconds={song?.duration ?? m.out} from={m.in} to={m.in + (end - start)} width={w} className={active ? "text-accent" : "text-muted"} dim={!active} />
                          <span className="pointer-events-none relative mx-1 mt-0.5 max-w-[calc(100%-8px)] truncate rounded-[2px] bg-surface/75 px-1 text-[10.5px] leading-4">{song?.name ?? "song"} · from {fmtTime(m.in)}{m.muted ? " · muted" : m.gainDb <= -60 ? " · off" : ""}</span>
                          {active && (
                            <>
                              <span className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-accent/60" data-short-music-handle="from" title="Where the music begins in the short" />
                              <span className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-accent/60" data-short-music-handle="to" title="Where the music ends in the short (at the short's end it runs to the song's end)" />
                            </>
                          )}
                        </div>
                        {tail > 10 && (
                          <div className="pointer-events-none absolute top-0 flex h-full items-center truncate rounded-[3px] border border-dashed border-edge px-1.5 text-[10.5px] text-faint" style={{ left: end * pxPerSec, width: tail }} title="The song runs out (or is trimmed) before the short ends" data-song-runs-out>
                            {m.out < (song?.duration ?? m.out) - 1e-3 ? "trimmed" : "the song runs out"} · {fmtTime(x.to - end)} without music
                          </div>
                        )}
                      </Fragment>
                    );
                  }),
                )}
              </div>
            )}
            {!shortMode && [0, 1, 2].map((lane) => (
              <div key={lane} className="relative mt-1" style={laneMusic} data-music-lane={lane}>
                {regionTints("music")}
                {lane === 0 && !project.music.length && project.clips.length > 0 && <div className="pointer-events-none absolute inset-0 flex items-center rounded-[3px] border border-dashed border-edge px-2 text-[10.5px] text-faint">Drop music onto the preview, or add it from the Audio tab</div>}
                {project.music.filter((m) => m.lane === lane).map((m) => (
                  <Fragment key={m.id}>
                  <button
                    type="button"
                    onPointerDown={(e) => beginMusicMove(e, m)}
                    onPointerMove={moveMusicMove}
                    onPointerUp={endMusicMove}
                    onPointerCancel={endMusicMove}
                    onClick={() => {
                      if (suppressClickRef.current) {
                        suppressClickRef.current = false;
                        return;
                      }
                      setSelectedMusic(m.id);
                      setSelected(null);
                      setSelectedRegion(null);
                      setSelectedZoom(null);
                      setTab("audio");
                    }}
                    className={cn("absolute top-0 h-full cursor-grab truncate rounded-[3px] border px-1.5 text-left text-[11px] active:cursor-grabbing", selectedMusic === m.id ? "border-ink" : "border-transparent", hoverSong === m.media && "ring-2 ring-accent", m.muted && "opacity-40")}
                    style={{ left: m.start * pxPerSec, width: Math.max(4, (effectiveMusicEnd(m, duration) - m.start) * pxPerSec), backgroundColor: LANE_COLORS[lane] + "66" }}
                    title={`${project.media[m.media]?.name} — drag to move it along the lane (⌥ without snapping); Delete removes it once selected`}
                    data-music-track={m.id}
                    data-music-of={m.media}
                  >
                    {project.media[m.media]?.name} {m.gainDb <= -60 ? "(off)" : `${m.gainDb} dB`}
                    {musicUnused(m, duration) > 0 && m.start < duration ? " · cut at the end" : ""}
                  </button>
                  {musicUnused(m, duration) > 0 && (
                    <div
                      className="pointer-events-none absolute top-0 flex h-full items-center truncate rounded-r-[3px] border border-l-0 border-dashed border-edge bg-[repeating-linear-gradient(135deg,rgba(128,128,128,0.28)_0_4px,transparent_4px_8px)] px-1.5 text-[10.5px] text-faint"
                      style={{ left: Math.max(m.start, effectiveMusicEnd(m, duration)) * pxPerSec, width: Math.max(4, musicUnused(m, duration) * pxPerSec) }}
                      title={`${fmtTime(musicUnused(m, duration))} of ${project.media[m.media]?.name} runs past the end of the video and is not used`}
                      data-music-unused={m.id}
                    >
                      {m.start >= duration ? "not used — starts after the video ends" : `not used · ${fmtTime(musicUnused(m, duration))} past the end`}
                    </div>
                  )}
                  </Fragment>
                ))}
              </div>
            ))}
            {musicFarEnd > duration + 0.01 && (
              <div className="pointer-events-none absolute top-5 bottom-0 border-l border-dashed border-edge bg-ink/[0.04]" style={{ left: duration * pxPerSec, width: (musicFarEnd - duration) * pxPerSec + 40 }} data-beyond-video>
                <span className="absolute top-0.5 left-1.5 whitespace-nowrap text-[10px] text-faint">end of video — nothing past here is used</span>
              </div>
            )}
            {/* hover time, drop target, playhead */}
            <div ref={hoverLineRef} className="pointer-events-none absolute top-0 bottom-0 z-10 w-px bg-ink/30" style={{ display: "none" }} data-hover-line>
              <span ref={hoverLabelRef} data-hover-label className="absolute top-0 left-1 rounded-[3px] bg-black/75 px-1 font-mono text-[10px] leading-4 text-white tabular" />
            </div>
            <div ref={dropLineRef} className="pointer-events-none absolute top-5 bottom-0 z-10 w-0.5 bg-accent" style={{ display: "none" }} data-drop-line />
            {grabStart != null && (
              <div className="pointer-events-none absolute top-5 bottom-0 z-10 border-x border-[#8b5cf6] bg-[#8b5cf6]/20" style={{ left: Math.min(grabStart, playhead) * pxPerSec, width: Math.abs(playhead - grabStart) * pxPerSec }} data-grab-range>
                <span className="absolute top-0.5 left-1 whitespace-nowrap rounded-[3px] bg-[#8b5cf6] px-1 text-[10px] leading-4 text-white">scene +{fmtTime(Math.abs(playhead - grabStart))}</span>
              </div>
            )}
            {cutStart != null && (
              <div className="pointer-events-none absolute top-5 bottom-0 z-10 border-x border-[#e5484d] bg-[#e5484d]/20" style={{ left: Math.min(cutStart, playhead) * pxPerSec, width: Math.abs(playhead - cutStart) * pxPerSec }} data-cut-range>
                <span className="absolute top-0.5 left-1 whitespace-nowrap rounded-[3px] bg-[#e5484d] px-1 text-[10px] leading-4 text-white">cut −{fmtTime(Math.abs(playhead - cutStart))}</span>
              </div>
            )}
            <div className="pointer-events-none absolute bottom-0 top-0 w-px bg-[#e5484d]" style={{ left: playhead * pxPerSec }} />
            <div className="pointer-events-none absolute top-0 h-0 w-0 border-x-[5px] border-t-[6px] border-x-transparent border-t-[#e5484d]" style={{ left: playhead * pxPerSec - 5 }} data-playhead-handle />
          </div>
        </div>
        </div>
        <p className="mt-1.5 shrink-0 truncate text-[11.5px] text-faint">
          Click the ruler to seek · Space plays, hold it for double speed · hold Control to skim the cuts · Q, W and C trim and split · X cuts out a stretch (press at its start, again at its end) · S saves the frame (⇧S full-size JPEG, ⌥S PNG) · <kbd className="rounded border border-edge px-1 font-mono">?</kbd> lists every shortcut.
        </p>
      </div>
  );

  // The editor fills the viewport but is never shorter than its content needs: a min-height, not a fixed height, so a tall
  // report card plus a many-laned timeline make the editor grow and the page scroll instead of spilling over the page below.
  return (
    <div ref={rootRef} className={cn("flex flex-col", focus ? "min-h-[calc(100dvh-16px)] gap-2" : "min-h-[calc(100dvh-var(--editor-top,240px))] gap-3")} style={{ "--rows-min": `${(job?.kind === "export" ? 0 : 260 + 12) + timelineFloor}px` } as CSSProperties} data-video-editor data-focus-layout={focus ? "on" : "off"}>
      {/* project bar */}
      <input ref={templateJsonInput} type="file" accept=".json,application/json" hidden onChange={(e) => e.target.files?.[0] && void importTemplateJson(e.target.files[0])} data-template-input />
      <input ref={relinkInput} type="file" accept="video/*,audio/*,.mp4,.mov,.mp3,.m4a,.wav,.aac,.flac,.ogg" multiple hidden onChange={(e) => e.target.files?.length && void linkFiles(Array.from(e.target.files))} data-relink-input />
      <div className={cn("panel flex flex-wrap items-center gap-2 p-2", focus && "hidden")} data-project-bar>
        <button type="button" onClick={chooseFolder} className={cn(GHOST, "h-9")} disabled={!hasFileSystemAccess()}>
          <FolderOpen size={14} /> {folder ? folder : "Choose project folder"}
        </button>
        <input value={project.name} onChange={(e) => setProject((p) => ({ ...p, name: e.target.value }))} className={cn(INPUT, "w-48")} aria-label="Project name" />
        <div className="flex items-center rounded-[var(--radius-sm)] border border-edge p-0.5 text-[12px]" role="group" aria-label="Editor mode" data-mode={shortMode ? "short" : "landscape"}>
          <button type="button" onClick={() => setMode("landscape")} aria-pressed={!shortMode} className={cn("h-7 rounded-[var(--radius-sm)] px-2", !shortMode ? "bg-accent text-on-accent" : "text-muted hover:text-ink")} title="The landscape edit: the whole timeline, exported as one file" data-mode-landscape>
            Landscape
          </button>
          <button type="button" onClick={() => setMode("short")} aria-pressed={shortMode} className={cn("flex h-7 items-center gap-1 rounded-[var(--radius-sm)] px-2", shortMode ? "bg-accent text-on-accent" : "text-muted hover:text-ink")} title="Short mode: vertical shorts cut from this timeline, one at a time, in the phone's shape" data-mode-short>
            <Smartphone size={12} /> Short
          </button>
        </div>
        <button type="button" onClick={() => void store.save(project)} disabled={!folder} className={GHOST}>
          <Save size={13} /> Save
        </button>
        <button type="button" onClick={undo} disabled={!history.length} className={GHOST}>
          Undo
        </button>
        <button type="button" onClick={() => setClearOpen(true)} className={cn(GHOST, "hover:border-danger hover:text-danger")} title="Start over: forget this project in the browser, optionally delete its files from the folder">
          <Trash2 size={13} /> Clear
        </button>
        <span className="text-[12px] text-faint" data-status>{status}</span>
        {recovered && <span className="rounded-[var(--radius-sm)] bg-accent-soft px-2 py-0.5 text-[12px] text-accent">Recovered unsaved work from the autosave</span>}
        {!hasFileSystemAccess() && <span className="text-[12px] text-warn">Needs Chrome or Edge for folder access, proxies and 8K export.</span>}
        {support && !support.hevc && <span className="text-[12px] text-warn">No hardware HEVC 8K encoder found here — exports will use H.264 or need a lower resolution.</span>}
        <div className="ml-auto flex items-center gap-2">
          <input ref={fileInput} type="file" accept="video/*,.mp4,.mov" multiple hidden onChange={(e) => e.target.files && void addVideos(Array.from(e.target.files))} />
          <button type="button" onClick={() => void pickFiles("video")} className={cn(PRIMARY, "h-8 px-3 text-[13px]")}>
            <Upload size={13} /> Add recordings
          </button>
        </div>
      </div>
      {missingMedia.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-warn/40 bg-warn/10 px-3 py-2 text-[13px]">
          <AlertTriangle size={14} className="text-warn" />
          <span className="min-w-0 flex-1" data-missing-notice data-reconnectable={reconnectable}>
            {missingMedia.length === 1 ? "One file can" : `${missingMedia.length} files can`}&apos;t be found right now: {nameSome(missingMedia.map((id) => project.media[id]?.name ?? id))}. The timeline is intact
            {reconnectable > 0 ? "; the browser hands back files outside the project folder only after a click — press Reconnect, and tick “Allow on every visit” in its prompt to make this the last time." : `; pick the file${missingMedia.length === 1 ? "" : "s"} again to preview and export.`}
          </span>
          {whereSummary(project, missingMedia.map((id) => project.media[id]).filter(Boolean)) && (
            <span className="basis-full text-[12px] text-faint" data-missing-where>
              Last seen {whereSummary(project, missingMedia.map((id) => project.media[id]).filter(Boolean))}.
            </span>
          )}
          <button type="button" onClick={() => void rememberFolder()} disabled={!hasFileSystemAccess()} className={cn(GHOST, "ml-auto")} title="Point at the folder the files live in: their paths inside it are recorded, missing ones are found there by name, and next time they are located without asking" data-remember-folder>
            Remember a folder…
          </button>
          {reconnectable > 0 && (
            <button type="button" onClick={() => void reconnectFiles()} className={cn(GHOST, "border-accent text-accent")} data-reconnect>
              Reconnect {reconnectable} file{reconnectable === 1 ? "" : "s"}
            </button>
          )}
          <button type="button" onClick={() => void relinkFiles()} className={cn(GHOST, reconnectable > 0 ? "" : "border-accent text-accent")} data-locate>
            Locate files…
          </button>
        </div>
      )}
      {error && (
        <p className="flex items-center gap-1.5 text-[13px] text-danger">
          <AlertTriangle size={14} /> {error}
          <button type="button" onClick={() => setError(null)} className="ml-2 text-faint hover:text-ink">
            dismiss
          </button>
        </p>
      )}
      {job?.kind === "export" && <ExportRun job={job} events={events} skipped={skipped} liveRef={liveRef} liveAt={liveAt} onPause={() => setExportPaused(true)} onResume={() => setExportPaused(false)} onStop={() => job.abort.abort()} />}
      {done && job?.kind !== "export" && (
        /* The result card never takes the preview's room: past two fifths of the viewport it scrolls within itself. A
           viewport unit (not a percentage of the editor) so the cap resolves whether or not the editor's height is fixed. */
        <div className="min-h-0 max-h-[42dvh] shrink-0 overflow-y-auto" data-done-scroll>
        <ExportDone
          done={done}
          busy={!!job}
          account={account}
          onSaveReport={saveReport}
          onDismiss={() => setDone(null)}
          onAgain={() => {
            setDone(null);
            setTab("export");
            setExportView("setup");
          }}
          onFiles={() => {
            setTab("export");
            setExportView("files");
          }}
          onRecheck={(depth) => void checkWritten(done.name, depth)}
          onCancelCheck={() => cancelDoctor(done.name)}
          canFix={canFix}
          onFixFinding={(f) => void fixFinding(done.name, f, "done")}
          onResume={() => void runExport(resumable)}
          onDiscard={() => void discardParts()}
          onFix={() => {
            setTab("export");
            setExportView("files");
            void fixByName(done.name);
          }}
        />
        </div>
      )}
      {job && job.kind !== "export" && (
        <div className="panel flex items-center gap-3 p-2 text-[13px]">
          <Loader size={14} className="animate-spin text-accent" />
          <span className="text-ink">{job.label}</span>
          <span className="text-muted">{job.message}</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
            <div className="h-full bg-accent transition-[width]" style={{ width: `${Math.round(job.fraction * 100)}%` }} />
          </div>
          <span className="font-mono text-[12px] text-muted tabular">{Math.round(job.fraction * 100)}%</span>
          <button type="button" onClick={() => job.abort.abort()} className={GHOST}>
            Cancel
          </button>
        </div>
      )}

      {/* preview + inspector — a split pane (the tools fold away to leave the picture and the timeline), hidden while an export runs */}
      {/* preview + tools over the timeline: a vertical split, the row's height yours to drag; while an export runs the row is
          kept mounted but out of sight (the run view stands in for it) and the timeline takes the room */}
      <SplitPane id="video-editor-rows" direction="vertical" defaultRatio={0.64} minFirst={260} minSecond={timelineFloor} floor="second" collapsible="second" firstLabel="preview and tools" secondLabel="timeline" stackBelow="lg" gap={12} className="min-h-[var(--rows-min)] flex-1 max-lg:!min-h-0 max-lg:!flex-none" hidden={job?.kind === "export" ? "first" : null} first={
      <SplitPane id="video-editor-main" direction="horizontal" defaultRatio={0.6} minFirst={320} minSecond={300} collapsible="both" firstLabel="preview" secondLabel="tools" className="h-full min-h-0 gap-0" first={<>
        <div className="panel flex h-full min-h-0 flex-col p-2">
          {/* The stage takes what the row leaves; the picture is the largest box of the video's shape that fits it. */}
          <div ref={stageRef} className="flex min-h-0 flex-1 items-center justify-center overflow-hidden" data-preview-stage>
          <div
            ref={previewBoxRef}
            className={cn("group relative overflow-hidden rounded-[var(--radius-sm)] bg-black", dragOver && "ring-2 ring-accent")}
            style={stage && stage.h > 40 ? { width: Math.min(stage.w, stage.h * previewAspect), height: Math.min(stage.w, stage.h * previewAspect) / previewAspect } : { width: "100%", aspectRatio: String(previewAspect) }}
            onDoubleClick={toggleFullscreen}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              addDropped(e.dataTransfer);
            }}
          >
            <video ref={videoRef} playsInline className="absolute inset-0 h-full w-full object-contain opacity-0" />
            <video ref={altRef} muted playsInline className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-0" />
            <canvas ref={canvasRef} width={previewAspect >= 1 ? 1280 : Math.round(1280 * previewAspect)} height={previewAspect >= 1 ? Math.round(1280 / previewAspect) : 1280} className="absolute inset-0 h-full w-full object-contain" data-preview-canvas />
            {pictureView && windowRect && (
              <div ref={windowOverlayRef} className="absolute inset-0 cursor-move touch-none select-none" data-window-view onPointerDown={onWindowPointerDown} onPointerMove={onWindowPointerMove} onPointerUp={onWindowPointerUp} onPointerCancel={onWindowPointerUp}>
                <div className="pointer-events-none absolute rounded-[2px] border-2 border-accent shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]" style={{ left: `${windowRect.x * 100}%`, top: `${windowRect.y * 100}%`, width: `${windowRect.w * 100}%`, height: `${windowRect.h * 100}%` }} data-window-rect />
                <div className="pointer-events-none absolute right-2 bottom-2 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white" data-window-hint>
                  {pickingZoom ? "drag the box to the part to show · wheel to push further in or out · click to centre it there" : "drag to place the window · wheel to zoom · click to centre it there · K keys it here"}
                </div>
              </div>
            )}
            {selLabel && labelRect && (
              <div
                className="absolute cursor-move touch-none rounded-[2px] border border-dashed border-white/90 shadow-[0_0_0_1px_rgba(0,0,0,0.5)] select-none"
                style={{ left: `${labelRect.x * 100}%`, top: `${labelRect.y * 100}%`, width: `${labelRect.w * 100}%`, height: `${labelRect.h * 100}%`, transform: selLabel.rotate ? `rotate(${selLabel.rotate}deg)` : undefined }}
                onPointerDown={(e) => onLabelBoxDown(e, selLabel)}
                onPointerMove={onLabelBoxMove}
                onPointerUp={onLabelBoxUp}
                onPointerCancel={onLabelBoxUp}
                onDoubleClick={(e) => e.stopPropagation()}
                title="Drag to place this label"
                data-label-box={selLabel.id}
              />
            )}
            {shortMode && activeShort && (
              <>
                {ghost && !pictureView && view.safeArea && <SafeGhost safe={view.safeArea} />}
                <div className="pointer-events-none absolute bottom-2 left-2 rounded-[var(--radius-sm)] bg-black/60 px-2 py-0.5 font-mono text-[11px] text-white tabular" data-short-clock>
                  {fmtTime(Math.max(0, playhead - activeShort.from), first?.fps)} / {fmtTime(activeShort.to - activeShort.from)} · {String(shortIndex).padStart(2, "0")} {activeShort.name}
                </div>
                <button type="button" onClick={() => setGhost((g) => !g)} aria-pressed={ghost} className="absolute top-2 left-2 rounded-[var(--radius-sm)] bg-black/50 px-1.5 py-0.5 text-[11px] text-white/90 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 hover:bg-black/70" title="Show what the platforms' own buttons and captions cover" data-ghost-toggle>
                  {ghost ? "Hide the phone's UI" : "Show the phone's UI"}
                </button>
              </>
            )}
            {project.clips.length > 0 && (
              <button type="button" onClick={toggleFullscreen} aria-label={fullscreen ? "Exit full screen" : "Full screen"} title={fullscreen ? "Exit full screen (Esc)" : "Full screen (double-click the preview)"} className="absolute top-2 right-2 rounded-[var(--radius-sm)] bg-black/50 p-1.5 text-white/90 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 hover:bg-black/70">
                {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
            )}
            {rendered && (
              <div className="absolute inset-0 z-20 flex flex-col bg-black" data-rendered-preview>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-black/70 px-3 py-1.5 text-[12px] text-white">
                  <span className="font-medium">Rendered preview</span>
                  <span className="text-white/70">
                    {rendered.width}×{rendered.height} · {fmtTime(rendered.from)}–{fmtTime(rendered.to)} · {rendered.proxies ? "from proxies" : "from the originals"} · {fmtBytes(rendered.bytes)} · {fmtDuration(rendered.ms)}
                  </span>
                  <span className="text-white/60">This is the export itself, small: transitions, looks, titles and steady lights as they will come out.</span>
                  <button type="button" onClick={() => setRendered(null)} className="ml-auto flex h-7 items-center gap-1 rounded-[var(--radius-sm)] bg-white/15 px-2.5 text-[12px] hover:bg-white/25" data-rendered-close>
                    <X size={12} /> Back to live preview
                  </button>
                </div>
                <video
                  ref={renderedVideoRef}
                  src={rendered.url}
                  controls
                  autoPlay
                  playsInline
                  className="min-h-0 flex-1 bg-black object-contain"
                  onTimeUpdate={(e) => {
                    if (!e.currentTarget.paused) setPlayhead(Math.min(duration, rendered.from + e.currentTarget.currentTime));
                  }}
                  data-rendered-video
                />
              </div>
            )}
            {(boost || skim || speed > 4) && (
              <div className="pointer-events-none absolute top-2 left-2 flex max-w-[calc(100%-4rem)] items-center gap-1.5 rounded-[var(--radius-sm)] bg-black/60 px-2 py-1 text-[12px] text-white backdrop-blur-sm" data-preview-badge>
                {boost && <span data-boost>{rate}× while held{speed * 2 > MAX_PREVIEW_RATE ? ` · ${MAX_PREVIEW_RATE}× is the browser's ceiling` : ""}</span>}
                {skim && <span data-skim>skimming the cuts · {SKIM_S} s either side</span>}
                {!boost && !skim && speed > 4 && <span title="Browsers silence video above 4×, and the music preview stops too; export is unaffected">silent above 4×</span>}
              </div>
            )}
            {fullscreen && (
              <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 bg-gradient-to-t from-black/70 to-transparent px-4 pt-8 pb-3 text-white opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                <button type="button" onClick={togglePlay} className="flex h-9 items-center gap-1.5 rounded-[var(--radius-sm)] bg-white/15 px-3 text-[13px] hover:bg-white/25">
                  {playing ? <Pause size={14} /> : <Play size={14} />}
                  {playing ? "Pause" : "Play"}
                </button>
                <span className="font-mono text-[13px] tabular">
                  {fmtTime(playhead, first?.fps)} <span className="text-white/60">/ {fmtTime(duration)}</span>
                </span>
                {under && <span className="truncate text-[12px] text-white/60">{project.media[under.clip.media]?.name}</span>}
                <span className="text-[12px] text-white/60">
                  {rate}×{boost ? " held" : ""}
                  {skim ? " · skimming the cuts" : ""}
                  {loop ? " · loop" : ""}
                  {previewMuted ? " · muted" : ""}
                </span>
                <button type="button" onClick={() => setFsTimeline((v) => !v)} aria-pressed={fsTimeline} className={cn("h-8 rounded-[var(--radius-sm)] px-2.5 text-[12px]", fsTimeline ? "bg-white/25" : "bg-white/10 hover:bg-white/20")} title="Show or hide the timeline summary (T)">
                  Timeline
                </button>
                <button type="button" onClick={() => void saveFrame("thumb")} disabled={!!job} className="flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] bg-white/10 px-2.5 text-[12px] hover:bg-white/20 disabled:opacity-50" title="Save this frame as a YouTube thumbnail JPEG (S); Shift+S full-size JPEG, Alt+S full-size PNG">
                  <Camera size={13} /> Save frame
                </button>
                <span className="ml-auto text-[12px] text-white/60">Space plays, hold for 2× · ←/→ step · T timeline · S saves a thumbnail · Esc leaves full screen</span>
              </div>
            )}
            {fullscreen && fsTimeline && project.clips.length > 0 && (
              <div className="absolute inset-x-0 bottom-16 px-4 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100" data-fs-timeline>
                <div
                  className="relative h-16 cursor-pointer select-none overflow-hidden rounded-[var(--radius-sm)] bg-black/55 backdrop-blur-sm"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const r = e.currentTarget.getBoundingClientRect();
                    stepTo(((e.clientX - r.left) / r.width) * duration);
                  }}
                  onDoubleClick={(e) => e.stopPropagation()}
                  title="Click to seek"
                >
                  {range && <div className="absolute inset-y-0 bg-accent/15" style={{ left: `${(range.from / duration) * 100}%`, width: `${((range.to - range.from) / duration) * 100}%` }} />}
                  {placed.map((c) => (
                    <div key={c.id} className="absolute top-1 h-5 truncate rounded-[3px] border-r border-black/40 bg-white/25 px-1 text-[10px] leading-5 text-white/90" style={{ left: `${(c.start / duration) * 100}%`, width: `${((c.end - c.start) / duration) * 100}%` }}>
                      {project.media[c.media]?.name}
                    </div>
                  ))}
                  {windows.map((w) => (
                    <div key={w.incoming.id} className="absolute top-1 h-5 bg-white/60" style={{ left: `${(w.start / duration) * 100}%`, width: `max(2px, ${((w.end - w.start) / duration) * 100}%)` }} />
                  ))}
                  {project.titles.map((t) => (
                    <div key={t.id} className="absolute h-2 truncate rounded-[2px] bg-[#e5484d]/80 px-0.5 text-[8px] leading-[8px] text-white" style={{ left: `${(t.start / duration) * 100}%`, width: `max(2px, ${(t.duration / duration) * 100}%)`, top: 28 + (titleLaneOf.lanes[t.id] ?? 0) * 9 }} title={t.text}>
                      {t.text}
                    </div>
                  ))}
                  {timelineMusic.map((m) => (
                    <div key={m.id} className="absolute bottom-1 h-2 rounded-[2px]" style={{ left: `${(m.start / duration) * 100}%`, width: `max(2px, ${((effectiveMusicEnd(m, musicEnd) - m.start) / duration) * 100}%)`, backgroundColor: LANE_COLORS[m.lane] + "cc", marginBottom: m.lane * 3 }} title={project.media[m.media]?.name} />
                  ))}
                  <div className="absolute inset-y-0 w-px bg-[#e5484d]" style={{ left: `${(Math.min(playhead, duration) / duration) * 100}%` }} />
                </div>
              </div>
            )}
            {under && !previewSrc && missingMedia.includes(under.clip.media) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-[13.5px] text-white/80">
                <AlertTriangle size={24} className="text-warn" />
                <span>Can&apos;t find {project.media[under.clip.media]?.name}</span>
                <button type="button" onClick={() => void relinkFiles()} className="rounded-[var(--radius-sm)] bg-white/15 px-3 py-1.5 text-[13px] hover:bg-white/25">
                  Locate the file…
                </button>
              </div>
            )}
            {!project.clips.length && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-[13.5px] text-white/80">
                <Clapperboard size={28} />
                <span className="text-[15px] font-medium">Drop your recordings here</span>
                <span className="max-w-sm text-[12.5px] text-white/60">Up to 8K at the original frame rate. Consecutive recordings from one camera are joined in order. Choose a project folder first so proxies and autosaves have somewhere to live.</span>
              </div>
            )}
          </div>
          </div>
          {/* Transport: one fixed row (two on phones) whose members never come and go, so the timeline below never moves; transient state is a badge on the preview. */}
          <div className="mt-2 flex items-center gap-2 max-sm:flex-wrap" data-transport>
            <div className="flex items-center gap-0.5" role="group" aria-label="Transport">
              <button type="button" onClick={() => stepTo(0)} disabled={!project.clips.length} className={cn(GHOST, "h-8 px-1.5")} title="To the start (Home)" aria-label="To the start">
                <SkipBack size={13} />
              </button>
              <button type="button" {...stepBack} disabled={!project.clips.length} className={cn(GHOST, "h-8 px-1.5")} title="Back one frame (←, ⇧ for 1 s); hold to keep stepping" aria-label="Back one frame">
                <StepBack size={13} />
              </button>
              <button type="button" onClick={togglePlay} disabled={!project.clips.length} className={cn(PRIMARY, "h-8 px-3 text-[13px]")}>
                {playing ? <Pause size={13} /> : <Play size={13} />}
                {playing ? "Pause" : "Play"}
              </button>
              <button type="button" {...stepForward} disabled={!project.clips.length} className={cn(GHOST, "h-8 px-1.5")} title="Forward one frame (→, ⇧ for 1 s); hold to keep stepping" aria-label="Forward one frame">
                <StepForward size={13} />
              </button>
              <button type="button" onClick={() => stepTo(duration)} disabled={!project.clips.length} className={cn(GHOST, "h-8 px-1.5")} title="To the end (End)" aria-label="To the end">
                <SkipForward size={13} />
              </button>
            </div>

            {timeEdit === null ? (
              <button type="button" onClick={() => setTimeEdit(fmtTime(playhead))} disabled={!project.clips.length} className="font-mono text-[13px] whitespace-nowrap text-ink tabular hover:text-accent" title="Click to type a time to go to" data-time>
                {fmtTime(playhead, first?.fps)} <span className="text-faint">/ {fmtTime(duration)}</span>
              </button>
            ) : (
              <input
                ref={(el) => el?.focus()}
                value={timeEdit}
                onChange={(e) => setTimeEdit(e.target.value)}
                onBlur={() => setTimeEdit(null)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") {
                    const t = parseTime(timeEdit);
                    if (Number.isFinite(t)) stepTo(t);
                    setTimeEdit(null);
                  } else if (e.key === "Escape") setTimeEdit(null);
                }}
                className={cn(INPUT, "h-8 w-28 font-mono text-[13px]")}
                aria-label="Go to time"
                placeholder="m:ss"
                data-time-edit
              />
            )}
            <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className={cn(SEL, "h-7 text-[12px]")} aria-label="Preview speed" title="Preview speed (export is unaffected). Hold Space to double it. Browsers silence the sound above 4× and cap playback at 16×.">
              {PREVIEW_SPEEDS.map((v) => (
                <option key={v} value={v}>
                  {v}×
                </option>
              ))}
            </select>
            <button type="button" onClick={() => setLoop((l) => !l)} aria-pressed={loop} className={cn(GHOST, "h-8 px-2 text-[12px]", loop && "border-accent text-accent")} title={shortMode && activeShort ? "Loop the short (L)" : range ? "Loop the export range (L)" : "Loop the whole timeline (L)"} aria-label={shortMode && activeShort ? "Loop the short" : range ? "Loop the export range" : "Loop the whole timeline"}>
              <Repeat size={13} />
            </button>
            <button type="button" onClick={() => setPreviewMuted((m) => !m)} aria-pressed={previewMuted} className={cn(GHOST, "h-8 px-2 text-[12px]", previewMuted && "border-accent text-accent")} title="Mute the preview (M) — export is unaffected" aria-label={previewMuted ? "Unmute preview" : "Mute preview"}>
              {previewMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
            </button>
            <div className="ml-auto flex items-center gap-2">
              <button type="button" onClick={toggleFullscreen} disabled={!project.clips.length} className={cn(GHOST, "h-8 px-2 text-[12px]")} title="Watch the preview full screen (double-click the preview)" aria-label="Full screen">
              <Maximize2 size={13} />
            </button>
              <div
                className="relative flex"
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFrameMenu(false);
                }}
            >
                <button type="button" onClick={() => void saveFrame("thumb")} disabled={!project.clips.length || !!job} className={cn(GHOST, "h-8 rounded-r-none text-[12px] whitespace-nowrap")} title={`Save this frame as a YouTube thumbnail: ${thumbSize} JPEG from the source, graded, through any transition, with titles — into the project's frames folder (S)`} data-save-frame>
                  <Camera size={12} /> Save frame <Key k="S" />
                </button>
                <button type="button" onClick={() => setFrameMenu((v) => !v)} disabled={!project.clips.length || !!job} aria-haspopup="menu" aria-expanded={frameMenu} aria-label="Other frame sizes" className={cn(GHOST, "h-8 rounded-l-none border-l-0 px-1")} data-save-frame-menu>
                  <ChevronDown size={12} />
                </button>
                {frameMenu && (
                  <div role="menu" className="panel absolute top-full right-0 z-20 mt-1 flex w-72 flex-col p-1 text-[12.5px] shadow-lg">
                    {(Object.keys(FRAME_KINDS) as FrameKind[]).map((k) => (
                      <button
                        key={k}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setFrameMenu(false);
                          void saveFrame(k);
                        }}
                        className="flex items-start gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left hover:bg-raised"
                      >
                        <Camera size={13} className="mt-0.5 shrink-0 text-faint" />
                        <span>
                          <span className="text-ink">{FRAME_KINDS[k].label}</span>
                          <span className="block text-[11.5px] text-faint">
                            {k === "thumb" ? `${thumbSize} · ` : first?.width ? `${first.width}×${first.height} · ` : ""}
                            {FRAME_KINDS[k].note}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
            </div>
            </div>
          </div>
          <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] sm:h-7 sm:flex-nowrap" data-clip-status>
            {under && (
              <span className="min-w-0 flex-1 truncate text-[12px] text-faint max-sm:basis-full">
                {project.media[under.clip.media]?.name} · {project.proxies[under.clip.media]?.ready ? `${project.preview.proxyHeight}p proxy` : project.preview.proxyHeight ? "full-res (no proxy yet)" : "full-res"}
              </span>
            )}
            {!under && <span className="min-w-0 flex-1 truncate text-[12px] text-faint max-sm:basis-full">{project.clips.length ? "Between clips" : "No recordings yet"}</span>}
            <button type="button" onClick={() => void renderPreview()} disabled={!placed.length || !!job} className={cn(GHOST, "h-7 px-2 text-[12px]")} title="Render the real export at a small size for 30 s around the playhead and play it here (settings in the Export tab)" data-render-preview>
              <Clapperboard size={12} /> Render preview
            </button>
            <label className="flex items-center gap-1.5 text-[12px] text-muted" title="Smaller proxies render faster and scrub more smoothly; larger ones show the grade in more detail. Export always uses the originals.">
              Proxy
              <select
                value={project.preview.proxyHeight}
                onChange={(e) => {
                  const h = Number(e.target.value) as ProxyHeight;
                  previewRef.current = h;
                  setProject((p) => ({ ...p, preview: { ...p.preview, proxyHeight: h } }));
                  // Choosing a size renders the proxies straight away (existing ones at that size are reused).
                  void rebuildProxies(h, false);
                }}
                className={cn(SEL, "h-7 max-w-[12rem] text-[12px]")} aria-label="Proxy size"
              >
                <option value={1080}>1080p</option>
                <option value={720}>720p</option>
                <option value={360}>360p</option>
                <option value={0}>Off — play the originals</option>
              </select>
            </label>
            <button type="button" onClick={() => void rebuildProxies()} disabled={!project.clips.length || !!job || !folder} className={cn(GHOST, "h-7 text-[12px]")} title="Render the proxies again at the chosen size">
              Rebuild proxies
            </button>
          </div>
        </div>

        </>} second={<>
        {/* The inspector never grows past the preview: it scrolls inside, so the timeline stays within reach. */}
        <div className="relative h-full min-h-0 max-lg:min-h-[360px]">
          <div className="panel flex min-w-0 flex-col max-lg:max-h-[60vh] lg:absolute lg:inset-0">
          <div role="tablist" aria-label="Inspector" className="flex shrink-0 overflow-x-auto border-b border-edge px-1 [scrollbar-width:none]">
            {TABS.map(([id, label, Icon]) => (
              <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="inspector-panel" onClick={() => setTab(id)} className={cn("-mb-px flex h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 border-b-2 px-1 text-[11px] leading-none whitespace-nowrap transition-colors", tab === id ? "border-accent font-medium text-ink" : "border-transparent text-muted hover:text-ink")}>
                <Icon size={15} className={tab === id ? "text-accent" : undefined} />
                {label}
              </button>
            ))}
          </div>
          <div id="inspector-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 text-[13px]">
            {tab === "trim" && (
              <>
                <p className="text-muted">{current ? `${project.media[current.media]?.name} · ${fmtTime(current.in)} → ${fmtTime(current.out)} (${fmtTime(current.out - current.in)})` : "Select a clip on the timeline, or move the playhead and use the buttons."}</p>
                <div className="grid grid-cols-2 gap-1.5" data-trim-actions>
                  <button type="button" disabled={!under} onClick={trimActions.splitHere} className={GHOST} title="Cut the clip under the playhead in two (C)" data-split>
                    <Scissors size={13} /> Split at playhead <Key k="C" />
                  </button>
                  <button type="button" disabled={!project.clips.length} onClick={() => trimActions.cutHere()} className={cn(GHOST, cutStart != null && "border-[#e5484d] text-[#e5484d] hover:text-[#e5484d]")} title="Cut out a tunnel, red light or any stretch while watching: press once where it starts, again where it ends — everything between is removed (across clips too) and the footage closes up, playing on from the join. Esc cancels. (X)" data-cut-range-btn>
                    <Scissors size={13} /> {cutStart != null ? "End cut & remove" : "Cut out a stretch"} <Key k="X" />
                  </button>
                  <button
                    type="button"
                    disabled={!current || !mergeKind}
                    onClick={trimActions.mergeSelected}
                    className={GHOST}
                    title={`${mergeKind === "merge" ? "The next clip is the rest of this recording: make them one clip again, with no cut" : mergeKind === "join" ? "Hide the cut to the next clip: no marker or transition, and it takes this clip's grade, crop and audio so the seam is invisible" : "Select a clip that has one after it"} (J)`}
                    data-merge-next
                  >
                    {mergeKind === "join" ? "Join with next" : "Merge with next"} <Key k="J" />
                  </button>
                  {current?.joinedToPrevious && (
                    <button type="button" onClick={trimActions.unjoinSelected} className={GHOST} title="Show the cut before this clip again (⇧J)" data-unjoin>
                      Unjoin from previous <Key k="⇧J" />
                    </button>
                  )}
                  <button type="button" disabled={!under} onClick={trimActions.trimStartHere} className={GHOST} title="Drop everything before the playhead from the clip under it; the playhead then sits on the clip's new first frame (Q)" data-trim-start>
                    Trim start to here <Key k="Q" />
                  </button>
                  <button type="button" disabled={!under} onClick={trimActions.trimEndHere} className={GHOST} title="Drop everything after the playhead from the clip under it (W)" data-trim-end>
                    Trim end to here <Key k="W" />
                  </button>
                  <button type="button" disabled={!current} onClick={trimActions.deleteSelected} className={cn(GHOST, "hover:border-danger hover:text-danger")} title="Remove the selected clip from the timeline (⌫)" data-delete-clip>
                    <Trash2 size={13} /> Delete clip <Key k="⌫" />
                  </button>
                  <button type="button" disabled={!current || placed.findIndex((c) => c.id === current.id) === 0} onClick={() => trimActions.moveSelected(-1)} className={GHOST} title="Play this clip before the previous one ([)" data-move-earlier>
                    ◀ Move earlier <Key k="[" />
                  </button>
                  <button type="button" disabled={!current || placed.findIndex((c) => c.id === current.id) === placed.length - 1} onClick={() => trimActions.moveSelected(1)} className={GHOST} title="Play this clip after the next one (])" data-move-later>
                    Move later ▶ <Key k="]" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-edge p-2" data-speed-box>
                  <label className="flex items-center gap-1.5 text-[12.5px] text-muted">
                    Speed
                    <select value={current ? clipSpeed(current) : 1} disabled={!current} onChange={(e) => current && update(current.id, { speed: Number(e.target.value) })} className={cn(SEL, "h-7 text-[12px]")} aria-label="Clip speed" title="Play this clip faster (time-lapse) or slower (slow motion); it gets shorter or longer on the timeline and the export follows">
                      {(current && !(CLIP_SPEEDS as readonly number[]).includes(clipSpeed(current)) ? [...CLIP_SPEEDS, clipSpeed(current)].sort((a, b) => a - b) : [...CLIP_SPEEDS]).map((v) => (
                        <option key={v} value={v}>
                          {v}×
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5 text-[12.5px] text-muted" title={`Or type any speed from ${MIN_CLIP_SPEED}× to ${MAX_CLIP_SPEED}× — Enter or leaving the field applies it`}>
                    or
                    <input
                      key={current ? `${current.id}:${clipSpeed(current)}` : "none"}
                      type="number"
                      min={MIN_CLIP_SPEED}
                      max={MAX_CLIP_SPEED}
                      step={0.05}
                      defaultValue={current ? clipSpeed(current) : 1}
                      disabled={!current}
                      onBlur={(e) => {
                        const v = Number(e.target.value);
                        if (current && Number.isFinite(v) && v >= MIN_CLIP_SPEED && v <= MAX_CLIP_SPEED && v !== clipSpeed(current)) update(current.id, { speed: Math.round(v * 100) / 100 });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                      }}
                      className={cn(INPUT, "h-7 w-20 font-mono text-[12px]")}
                      aria-label="Clip speed, typed"
                      data-speed-input
                    />
                    ×
                  </label>
                  {current && clipSpeed(current) !== 1 && (
                    <span className="text-[12px] text-faint">
                      {fmtTime(current.out - current.in)} of footage plays in {fmtTime(clipLength(current))}
                      {clipSpeed(current) > MAX_AUDIBLE_SPEED || clipSpeed(current) < MIN_AUDIBLE_SPEED ? " · original sound off at this speed" : " · original sound follows (pitch shifts)"}
                    </span>
                  )}
                  <button type="button" disabled={!current || project.clips.length < 2} onClick={() => current && setProject((p) => ({ ...p, clips: p.clips.map((c) => ({ ...c, speed: clipSpeed(current) })) }))} className={cn(GHOST, "ml-auto h-7 text-[12px]")} title="Give every clip this clip's speed">
                    Apply speed to all
                  </button>
                </div>
                {currentRun.length > 1 && (
                  <p className="text-[12px] text-faint" data-run-note>
                    Part of a joined run of {currentRun.length} clips shown as one shot: grade, crop, audio and speed changes apply to all of them. Split or unjoin to break it up.
                  </p>
                )}
                <RangeCut duration={duration} onCut={(a, b) => setProject((p) => ({ ...p, clips: removeRange(p.clips, a, b) }))} />
                <div className="space-y-2 rounded-[var(--radius-sm)] border border-edge p-2" data-stops>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-ink">Stops</span>
                    <span className="text-[12px] text-faint" data-stops-summary>
                      {project.stops ? (stops.length ? `${stops.length} found · ${fmtTime(stopsTotal(activeStops))} to cut` : "none found") : "not scanned yet"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted">
                    Still for at least
                    <input type="number" min={0.5} step={0.5} value={stopMin} onChange={(e) => setStopSettings({ minSeconds: Math.max(0.5, Number(e.target.value) || 0.5) })} className={cn(INPUT, "w-16 font-mono")} aria-label="Minimum stop in seconds" />
                    s · keep
                    <input type="number" min={0} step={0.25} value={stopMargin} onChange={(e) => setStopSettings({ margin: Math.max(0, Number(e.target.value) || 0) })} className={cn(INPUT, "w-16 font-mono")} aria-label="Seconds kept at each end" />
                    s at each end
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={() => void scanStops()} disabled={!placed.length || !!job} className={GHOST} data-scan-stops>
                      <Search size={13} /> {project.stops ? "Scan again" : "Scan for stops"}
                    </button>
                    <button type="button" onClick={cutStops} disabled={!activeStops.length || !!job} className={cn(PRIMARY, "h-8 px-3 text-[13px]")} data-cut-stops>
                      <Scissors size={13} /> Cut out {activeStops.length || ""} {activeStops.length === 1 ? "stop" : "stops"}
                      {activeStops.length ? ` · −${fmtTime(stopsTotal(activeStops))}` : ""}
                    </button>
                    {project.stops && (
                      <button type="button" onClick={() => setProject((p) => ({ ...p, stops: null }))} disabled={!!job} className={GHOST} title="Drop the scan results">
                        Forget
                      </button>
                    )}
                  </div>
                  {stops.length > 0 && (
                    <ul className="max-h-44 space-y-0.5 overflow-y-auto text-[12.5px]" data-stop-list>
                      {stops.map((st, i) => {
                        const key = stopKey(st), skipped = isSkipped(key);
                        return (
                          <li key={key} className={cn("flex items-center gap-2", skipped && "opacity-50")} data-stop data-stop-from={st.stillFrom.toFixed(2)} data-stop-to={st.stillTo.toFixed(2)}>
                            <input type="checkbox" checked={!skipped} onChange={() => toggleStop(key)} aria-label={`Cut stop ${i + 1}`} className="accent-[var(--accent)]" />
                            <button type="button" onClick={() => stepTo(st.stillFrom)} className="font-mono text-ink tabular hover:text-accent" title="Jump to this stop">
                              {fmtTime(st.stillFrom)} → {fmtTime(st.stillTo)}
                            </button>
                            <span className="text-muted">{st.seconds.toFixed(1)} s still</span>
                            <span className="ml-auto font-mono text-faint tabular">−{(st.to - st.from).toFixed(1)} s</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <p className="text-[12px] text-faint">Where the picture stands still — a paused talk, an idle camera, a red light — it barely changes from frame to frame, so every stretch stiller than the recording&apos;s own baseline counts. Scanning decodes the proxies when there are any and is many times faster with them; 8K originals take a while. The margin keeps the picture settling and moving again on either side of each cut.</p>
                </div>
                <div className={cn("space-y-2 rounded-[var(--radius-sm)] border p-2", selectedWindow ? "border-accent" : "border-edge")} data-transition-box>
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="font-medium text-ink">{selectedWindow ? `Transition at ${fmtTime(selectedWindow.cut)}` : "Transitions"}</span>
                    <span className="text-faint">{visibleCuts(placed).length ? `${windows.length} of ${visibleCuts(placed).length} cut${visibleCuts(placed).length === 1 ? "" : "s"}` : "no cuts yet"}</span>
                  </div>
                  <select value={selectedWindow?.kind ?? project.transition.kind} onChange={(e) => changeTransition({ kind: e.target.value as TransitionKind })} className={SEL} aria-label="Transition">
                    {TRANSITIONS.map((t) => (
                      <option key={t.kind} value={t.kind}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-[12px] text-faint">{TRANSITIONS.find((t) => t.kind === (selectedWindow?.kind ?? project.transition.kind))?.hint}</p>
                  {selectedWindow?.note && (
                    <div className="space-y-1">
                      <p className={cn("text-[12px]", selectedWindow.fit === "none" ? "text-danger" : "text-warn")} data-transition-note={selectedWindow.fit}>
                        {selectedWindow.note}
                      </p>
                      {selectedWindow.fit !== "full" && (
                        <button type="button" onClick={() => makeRoomAt(selectedWindow.incoming.id)} className={cn(GHOST, "h-7 text-[12px]")} title="Trim the clips' own ends so the transition runs in full; the trimmed footage plays under it" data-make-room>
                          Make room
                        </button>
                      )}
                    </div>
                  )}
                  <Slider label="Length" value={selectedWindow ? selectedWindow.incoming.transitionIn!.duration : project.transition.duration} min={0.25} max={3} step={0.25} onChange={(v) => changeTransition({ duration: v })} format={(v) => `${v} s, centred on the cut`} />
                  <div className="flex flex-wrap gap-1.5">
                    {selectedWindow ? (
                      <button
                        type="button"
                        onClick={() => {
                          setProject((p) => ({ ...p, clips: setTransition(p.clips, selectedWindow.incoming.id, null) }));
                          setSelectedTransition(null);
                        }}
                        className={cn(GHOST, "hover:border-danger hover:text-danger")}
                      >
                        <Trash2 size={13} /> Remove this transition
                      </button>
                    ) : (
                      <button type="button" onClick={addTransitionAtPlayhead} disabled={!project.clips.length} className={cn(GHOST, "border-accent text-accent")} title="Splits the clip at the playhead if it is not already on a cut">
                        + Add at playhead
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const room = makeRoomForAll(applyTransitionToAll(project.clips, selectedWindow?.incoming.transitionIn ?? project.transition), project.media);
                        setProject((p) => ({ ...p, clips: room.clips }));
                        if (room.cuts) setStatus(`Made room at ${room.cuts} cut${room.cuts === 1 ? "" : "s"}: ${room.trimmed.toFixed(1)} s of the clips' own ends in all play under the transitions; ⌘Z undoes it`);
                      }} disabled={placed.length < 2} className={GHOST} title="Put this transition on every cut">
                      Apply to all cuts
                    </button>
                    {windows.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setProject((p) => ({ ...p, clips: applyTransitionToAll(p.clips, null) }));
                          setSelectedTransition(null);
                        }}
                        className={GHOST}
                      >
                        Remove all
                      </button>
                    )}
                  </div>
                  <p className="text-[12px] text-faint">{selectedWindow ? "Changes here affect this cut only. Delete removes it." : "Adding at the playhead splits the clip there if it is not already on a cut. Click a ⋈ marker on the timeline to change or remove a transition."}</p>
                </div>
                {current && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[12.5px] text-muted">
                      In (s)
                      <input type="number" step={0.01} value={current.in} onChange={(e) => update(current.id, { in: Math.max(0, Math.min(current.out - 0.1, Number(e.target.value))) })} className={cn(INPUT, "mt-1 font-mono")} />
                    </label>
                    <label className="text-[12.5px] text-muted">
                      Out (s)
                      <input type="number" step={0.01} value={current.out} onChange={(e) => update(current.id, { out: Math.min(project.media[current.media]?.duration ?? current.out, Math.max(current.in + 0.1, Number(e.target.value))) })} className={cn(INPUT, "mt-1 font-mono")} />
                    </label>
                  </div>
                )}
                {placed.some((c) => !c.introRole) && (
                  <div className="space-y-2 rounded-[var(--radius-sm)] border border-edge p-2" data-reorder>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-medium text-ink">
                        <ArrowUpDown size={13} /> Order clips
                      </span>
                      <span className="text-[12px] text-faint tabular">{placed.filter((c) => !c.introRole).length} clips</span>
                    </div>
                    <p className="text-[12px] text-faint">
                      Put the recordings back in the order they were shot — by the date and time in the file name (DJI, GoPro, Pixel and the like) or by the time stored inside each file. Split pieces of one recording stay together; anything with no known time stays at the end. ⌘Z undoes it.
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button type="button" onClick={() => orderClips("name")} disabled={!nameOrder.known} className={GHOST} title="Order by the timestamp in each file's name" data-order-name>
                        <FileText size={13} /> By file name {nameOrder.known ? (nameOrder.inOrder ? "· in order" : `· ${nameOrder.moved} to move`) : "· none named"}
                      </button>
                      <button type="button" onClick={() => orderClips("recorded")} disabled={!recordedOrder.known || recordedBusy} className={GHOST} title="Order by the recorded time stored inside each file" data-order-recorded>
                        <Clock size={13} /> By recorded time {recordedBusy ? "· reading…" : recordedOrder.known ? (recordedOrder.inOrder ? "· in order" : `· ${recordedOrder.moved} to move`) : "· not read yet"}
                      </button>
                    </div>
                    <ul className="max-h-60 space-y-0.5 overflow-y-auto" data-clip-meta-list>
                      {placed.filter((c) => !c.introRole).map((c, i) => {
                        const m = project.media[c.media];
                        const nameT = m ? recordingKey(m.name).time : 0;
                        const recT = m?.recordedAt;
                        const sel = c.id === selected;
                        const sizeStr = m ? (m.size >= 1e9 ? `${(m.size / 1e9).toFixed(2)} GB` : `${Math.round(m.size / 1e6)} MB`) : "";
                        return (
                          <li key={c.id} className={cn("rounded-[3px] border px-1.5 py-1", sel ? "border-accent bg-accent/10" : "border-transparent hover:border-edge")} data-clip-row data-clip-id={c.id}>
                            <button type="button" onClick={() => { setSelected(c.id); stepTo(c.start + 0.001); }} className="flex w-full items-center gap-2 text-left text-[12.5px]">
                              <span className="font-mono text-faint tabular">{String(i + 1).padStart(2, "0")}</span>
                              <span className="truncate text-ink">{m?.name ?? c.media}</span>
                              <span className="ml-auto font-mono text-faint tabular">{fmtTime(clipLength(c))}</span>
                            </button>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pl-6 font-mono text-[11px] text-faint tabular">
                              <span title="Date and time in the file name" className="flex items-center gap-1" data-clip-name-time={nameT || ""}>
                                <FileText size={11} /> {nameT ? fmtStamp(nameT) : "—"}
                              </span>
                              <span title="Recorded time stored inside the file" className="flex items-center gap-1" data-clip-rec-time={recT ?? ""}>
                                <Clock size={11} /> {recT != null ? fmtStamp(recT) : m?.recordedAtNote ? "none" : "…"}
                              </span>
                              {m?.width && m?.height ? <span>{m.width}×{m.height}</span> : null}
                              {m?.fps ? <span>{Math.round(m.fps)} fps</span> : null}
                              {m?.codec ? <span className="uppercase">{m.codec}</span> : null}
                              {sizeStr ? <span>{sizeStr}</span> : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </>
            )}
            {tab === "intro" && (
              <>
                <div className="sticky top-0 z-10 -mx-3 -mt-3 flex flex-wrap items-center gap-1.5 bg-surface px-3 pt-3 pb-2">
                  <span className="order-last ml-auto flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <label className="flex items-center gap-1 text-[11.5px] text-muted" title="Importing a template will leave the intro's scenes, order, look and card exactly as they are">
                      <input type="checkbox" checked={importKeepIntro} onChange={(e) => setImportKeepIntro(e.target.checked)} className="accent-[var(--accent)]" data-import-keep-intro /> keep intro
                    </label>
                    <button type="button" onClick={downloadTemplate} className={GHOST} title="One JSON for the intro and the titles, ready to hand to an LLM to fill in" data-template-download>
                      <Download size={12} /> Template JSON
                    </button>
                    <button type="button" onClick={() => templateJsonInput.current?.click()} className={GHOST} title="Load a filled template back in: intro and titles" data-template-import>
                      <Upload size={12} /> Import JSON
                    </button>
                  </span>
                  <button type="button" onClick={() => void makeIntro()} disabled={!placed.length || !!job} className={PRIMARY} data-make-intro>
                    <Sparkles size={14} /> {introReg ? "Make it again" : "Make an intro from the liveliest moments"}
                  </button>
                  <button
                    type="button"
                    onClick={useThisMoment}
                    disabled={!canUseMoment}
                    className={GHOST}
                    data-add-scene
                    title={
                      !mainClips(placed).length
                        ? "No footage to lift a scene from"
                        : canUseMoment
                          ? "Lift a scene from the frame under the playhead into the intro"
                          : "Move the playhead past the intro, into the main video, to lift a scene"
                    }
                  >
                    + Use this moment
                  </button>
                  <button
                    type="button"
                    onClick={grabScene}
                    disabled={!canUseMoment && grabStart == null}
                    className={cn(GHOST, grabStart != null && "border-[#8b5cf6] text-[#8b5cf6] hover:text-[#8b5cf6]")}
                    data-grab-scene
                    title="Grab a stretch into the intro while watching: press once where it starts, again where it ends (or pause/seek to take the default length). A span that runs past the clip's end stops there. Esc cancels. (A)"
                  >
                    {grabStart != null ? "End grab & add" : "Grab a stretch"} <Key k="A" />
                  </button>
                  {introReg && (
                    <>
                      <button type="button" onClick={previewIntro} className={GHOST} data-preview-intro>
                        <Play size={12} /> Preview intro
                      </button>
                      <button type="button" onClick={() => applyIntro((p) => removeIntro(p.clips))} className={cn(GHOST, "ml-auto hover:border-danger hover:text-danger")} data-remove-intro>
                        <Trash2 size={12} /> Remove intro
                      </button>
                    </>
                  )}
                </div>
                {/* Opening reveal — applies to the very first frame, whether or not there is an intro. */}
                <div className="space-y-1 rounded-[var(--radius-sm)] border border-edge p-2 text-[12px] text-muted" data-opening data-opening-kind={project.opening?.kind ?? "none"}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="readout">Opening</span>
                    <select value={project.opening?.kind ?? "none"} onChange={(e) => setOpeningKind(e.target.value as OpeningKind | "none")} className={cn(SEL, "h-7 text-[12px]")} aria-label="Opening reveal">
                      <option value="none">None (straight to the first frame)</option>
                      {OPENINGS.map((o) => (
                        <option key={o.kind} value={o.kind}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                    {project.opening && (
                      <label className="flex items-center gap-1">
                        over
                        <input type="number" min={0.1} max={5} step={0.1} value={Number(project.opening.duration.toFixed(2))} onChange={(e) => setOpeningDuration(Number(e.target.value))} className={cn(INPUT, "h-7 w-16 font-mono")} aria-label="Opening seconds" /> s
                      </label>
                    )}
                  </div>
                  <p className="text-faint">
                    {project.opening
                      ? `${OPENINGS.find((o) => o.kind === project.opening!.kind)?.hint} The first frame already shows the picture — it never opens on black.`
                      : "The video opens straight on the first frame. Pick a reveal to have a shape open out over it — it never starts on black."}
                  </p>
                </div>
                {!introReg && (
                  <p className="text-muted">
                    A cold open: a few of the video’s liveliest moments cut together in a look, ending on a title card, before the
                    video proper starts. Three easy ways to build one — press <span className="text-ink">Make an intro</span> for an
                    automatic starter; play the video and tap <span className="text-ink">+ Use this moment</span> at each shot you want;
                    or press <span className="text-ink">A</span> where a good stretch starts and again where it ends to grab exactly that span
                    (pause or seek instead of the second tap to take the default length). Then swap scenes, reorder them, retime them or change the look.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2 text-[12px] text-muted">
                  <label>
                    Scenes
                    <input type="number" min={1} step={1} value={introCount} onChange={(e) => setIntroCount(Math.max(1, Math.round(Number(e.target.value) || 6)))} className={cn(INPUT, "mt-0.5 font-mono")} aria-label="Scenes" />
                  </label>
                  <label>
                    Seconds per scene
                    <input type="number" min={minSceneSeconds(introStyle(project.intro.style))} max={6} step={0.1} value={Number(sceneSecondsFor(project).toFixed(2))} onChange={(e) => setIntro({ sceneSeconds: Math.max(minSceneSeconds(introStyle(project.intro.style)), Math.min(6, Number(e.target.value) || 1)) })} className={cn(INPUT, "mt-0.5 font-mono")} aria-label="Seconds per scene" />
                  </label>
                  <label className="col-span-2 flex items-start gap-1.5">
                    <input type="checkbox" checked={introScan} onChange={(e) => setIntroScan(e.target.checked)} className="mt-0.5 accent-[var(--accent)]" />
                    <span>Look for lively moments (motion and contrast) rather than spacing the scenes evenly</span>
                  </label>
                  {introScan && scanPlan && <p className="col-span-2 text-faint">{scanPlan.hint}</p>}
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px] text-muted" data-intro-motion>
                  <label>
                    <span className="flex items-center justify-between">Intro speed <span className="tabular text-faint">{(project.intro.speed ?? 1).toFixed(2)}×</span></span>
                    <input type="range" min={MIN_INTRO_SPEED} max={MAX_INTRO_SPEED} step={0.05} value={project.intro.speed ?? 1} onChange={(e) => setIntro({ speed: Number(e.target.value) })} onDoubleClick={() => setIntro({ speed: 1 })} className={cn(RANGE, "mt-1")} aria-label="Intro speed" title="How fast the intro scenes play, on top of the look (double-click to reset)" data-intro-speed />
                  </label>
                  <label>
                    <span className="flex items-center justify-between">Intro zoom <span className="tabular text-faint">{(project.intro.zoom ?? 1).toFixed(2)}×</span></span>
                    <input type="range" min={MIN_INTRO_ZOOM} max={MAX_INTRO_ZOOM} step={0.05} value={project.intro.zoom ?? 1} onChange={(e) => setIntro({ zoom: Number(e.target.value) })} onDoubleClick={() => setIntro({ zoom: 1 })} className={cn(RANGE, "mt-1")} aria-label="Intro zoom" title="An extra push into the whole intro, on top of the look (double-click to reset)" data-intro-zoom />
                  </label>
                  <p className="col-span-2 text-faint">Play the intro faster or slower, and push it in or out — the intro only; the main video is untouched.</p>
                </div>
                <div>
                  <p className="mb-1 text-[12px] text-muted">Look</p>
                  <div className="grid grid-cols-2 gap-1" role="radiogroup" aria-label="Intro look">
                    {INTRO_STYLES.map((s) => (
                      <button key={s.id} type="button" role="radio" aria-checked={project.intro.style === s.id} onClick={() => setIntro({ style: s.id })} title={s.hint} className={cn("rounded-[var(--radius-sm)] border px-2 py-1 text-left", project.intro.style === s.id ? "border-accent bg-accent-soft text-ink" : "border-edge text-muted hover:border-accent")} data-intro-style={s.id}>
                        <span className="block text-[12.5px] font-medium">{s.name}</span>
                        <span className="block text-[11px] text-faint">{s.hint}</span>
                      </button>
                    ))}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted" role="radiogroup" aria-label="Ending" data-intro-outro>
                    <span>Ending</span>
                    <label className="flex items-center gap-1">
                      <input type="radio" name="intro-outro" checked={(project.intro.outro ?? "look") === "look"} onChange={() => setIntro({ outro: "look" })} className="accent-[var(--accent)]" /> the look’s own ({TRANSITIONS.find((x) => x.kind === introStyle(project.intro.style).outro.kind)?.name.toLowerCase() ?? introStyle(project.intro.style).outro.kind})
                    </label>
                    <label className="flex items-center gap-1">
                      <input type="radio" name="intro-outro" checked={project.intro.outro === "open"} onChange={() => setIntro({ outro: "open" })} className="accent-[var(--accent)]" /> open to the full frame
                    </label>
                    <span className="basis-full text-faint">
                      {project.intro.outro === "open"
                        ? introStyle(project.intro.style).fx.letterbox
                          ? "The title fades and the bars slide away over a dissolve into the video."
                          : "The title fades over a dissolve into the video (this look has no bars to open)."
                        : "The look’s own transition into the video; the card’s title and effects fade out with the picture."}
                    </span>
                  </div>
                </div>
                {introReg && (
                  <>
                    <p className="text-[12px] text-faint" data-intro-summary>
                      {describeIntro(project)}. Titles and the export range moved with the main video; music stays where it is and plays under the intro.
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <span className="readout">Scenes</span>
                      <div className="flex gap-0.5" role="group" aria-label="Scene view">
                        <button type="button" aria-pressed={introSceneView === "list"} onClick={() => setIntroView("list")} className={cn("rounded-[var(--radius-sm)] border p-1", introSceneView === "list" ? "border-accent text-accent" : "border-edge text-faint hover:text-ink")} title="List view" aria-label="List view" data-scene-view="list">
                          <List size={14} />
                        </button>
                        <button type="button" aria-pressed={introSceneView === "grid"} onClick={() => setIntroView("grid")} className={cn("rounded-[var(--radius-sm)] border p-1", introSceneView === "grid" ? "border-accent text-accent" : "border-edge text-faint hover:text-ink")} title="Grid view — thumbnails only, easier to reorder many" aria-label="Grid view" data-scene-view="grid">
                          <LayoutGrid size={14} />
                        </button>
                      </div>
                    </div>
                    {introSceneView === "list" ? (
                      <div className="space-y-1" data-intro-scenes data-view="list">
                        {[...introReg.scenes, ...(introReg.card ? [introReg.card] : [])].map((c, i) => {
                          const isCard = c.introRole === "card";
                          const thumb = thumbs.get(c.id);
                          const dragging = sceneDrag?.id === c.id;
                          const dropHere = sceneDrag && sceneDrag.id !== c.id && sceneDrag.overId === c.id;
                          return (
                            <div
                              key={c.id}
                              className={cn(
                                "flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-edge p-1 transition-shadow",
                                dragging && "opacity-40",
                                dropHere && (sceneDrag!.after ? "shadow-[inset_0_-2px_0_0_var(--accent)]" : "shadow-[inset_0_2px_0_0_var(--accent)]"),
                              )}
                              data-intro-scene={isCard ? "card" : i}
                              data-scene-id={c.id}
                              {...sceneDropTarget(c.id, isCard, "y")}
                            >
                              {!isCard ? (
                                <span {...sceneDragStart(c.id)} className="shrink-0 cursor-grab touch-none px-0.5 text-faint hover:text-ink active:cursor-grabbing" title="Drag to reorder" aria-label={`Drag scene ${i + 1} to reorder`} data-scene-handle={i}>
                                  <GripVertical size={15} />
                                </span>
                              ) : (
                                <span className="w-[19px] shrink-0" aria-hidden />
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setPlayhead(c.start + Math.min(0.3, (c.end - c.start) / 2));
                                  setSeekToken((x) => x + 1);
                                }}
                                className="shrink-0 overflow-hidden rounded-[3px] bg-black"
                                style={{ width: 96, height: 54 }}
                                title="Show it in the preview"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived object URL, not an asset */}
                                {thumb ? <img src={thumb} alt="" width={96} height={54} className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center text-[10px] text-white/50">…</span>}
                              </button>
                              <div className="min-w-0 flex-1 text-[12px]">
                                <div className="truncate text-ink">
                                  {isCard ? "Title card" : `Scene ${i + 1}`} <span className="text-faint">· {project.media[c.media]?.name} at {fmtTime(c.in)}</span>
                                </div>
                                <label className="flex items-center gap-1 text-muted">
                                  <input type="number" min={0.3} max={isCard ? 10 : 6} step={0.1} value={Number((c.end - c.start).toFixed(2))} onChange={(e) => applyIntro((p) => setSceneSeconds(p, c.id, Number(e.target.value) || 1))} className={cn(INPUT, "h-6 w-16 font-mono text-[11.5px]")} aria-label={isCard ? "Card seconds" : `Scene ${i + 1} seconds`} /> s{clipSpeed(c) !== 1 && <span className="text-faint">· {clipSpeed(c)}×</span>}
                                </label>
                              </div>
                              {!isCard && (
                                <>
                                  <button type="button" onClick={() => applyIntro((p) => moveScene(p, c.id, -1))} disabled={i === 0} className="text-faint hover:text-ink disabled:opacity-30" aria-label="Move earlier">
                                    <ChevronUp size={14} />
                                  </button>
                                  <button type="button" onClick={() => applyIntro((p) => moveScene(p, c.id, 1))} disabled={i === introReg.scenes.length - 1} className="text-faint hover:text-ink disabled:opacity-30" aria-label="Move later">
                                    <ChevronDown size={14} />
                                  </button>
                                </>
                              )}
                              <button type="button" onClick={() => (isCard ? setCard({ enabled: false }) : applyIntro((p) => removeScene(p, c.id)))} className="text-faint hover:text-danger" aria-label={isCard ? "Remove the title card" : `Remove scene ${i + 1}`}>
                                <Trash2 size={13} />
                              </button>
                            </div>
                          );
                        })}
                        {introReg.scenes.length > 1 && <p className="px-1 text-[11px] text-faint">Drag a scene by its handle to reorder, or use the ↑↓ arrows.</p>}
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4" data-intro-scenes data-view="grid">
                        {[...introReg.scenes, ...(introReg.card ? [introReg.card] : [])].map((c, i) => {
                          const isCard = c.introRole === "card";
                          const thumb = thumbs.get(c.id);
                          const dragging = sceneDrag?.id === c.id;
                          const dropHere = sceneDrag && sceneDrag.id !== c.id && sceneDrag.overId === c.id;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              {...(isCard ? {} : sceneDragStart(c.id))}
                              {...sceneDropTarget(c.id, isCard, "x")}
                              onClick={() => {
                                setPlayhead(c.start + Math.min(0.3, (c.end - c.start) / 2));
                                setSeekToken((x) => x + 1);
                              }}
                              className={cn(
                                "group relative aspect-video overflow-hidden rounded-[var(--radius-sm)] border bg-black transition-shadow",
                                isCard ? "border-dashed border-edge" : "cursor-grab border-edge active:cursor-grabbing",
                                dragging && "opacity-40",
                                dropHere && (sceneDrag!.after ? "shadow-[inset_-3px_0_0_0_var(--accent)]" : "shadow-[inset_3px_0_0_0_var(--accent)]"),
                              )}
                              data-intro-scene={isCard ? "card" : i}
                              data-scene-id={c.id}
                              title={isCard ? "Title card (always last)" : `Scene ${i + 1} — drag to reorder, click to preview`}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived object URL, not an asset */}
                              {thumb ? <img src={thumb} alt="" draggable={false} className="pointer-events-none h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center text-[10px] text-white/50">…</span>}
                              {!isCard && <span className="absolute left-0.5 top-0.5 rounded bg-black/60 px-1 text-[10px] font-medium tabular text-white">{i + 1}</span>}
                              {isCard && <span className="absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-center text-[10px] text-white">Card</span>}
                              {!isCard && (
                                <span
                                  role="button"
                                  tabIndex={0}
                                  aria-label={`Remove scene ${i + 1}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    applyIntro((p) => removeScene(p, c.id));
                                  }}
                                  className="absolute right-0.5 top-0.5 hidden rounded bg-black/60 p-0.5 text-white hover:text-danger group-hover:block"
                                >
                                  <X size={11} />
                                </span>
                              )}
                            </button>
                          );
                        })}
                        {introReg.scenes.length > 1 && <p className="col-span-full px-0.5 text-[11px] text-faint">Drag a thumbnail to reorder; click to preview it.</p>}
                      </div>
                    )}
                    <div className="space-y-1.5 rounded-[var(--radius-sm)] border border-edge p-2 text-[12px] text-muted" data-intro-card>
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-1.5 font-medium text-ink">
                          <input type="checkbox" checked={hasCard(project.intro.card)} onChange={(e) => setCard({ enabled: e.target.checked, seconds: e.target.checked && !(project.intro.card.seconds > 0) ? DEFAULT_CARD.seconds : project.intro.card.seconds })} className="accent-[var(--accent)]" data-card-enabled /> Title card
                        </label>
                        {hasCard(project.intro.card) && (
                          <label className="flex items-center gap-1">
                            <input type="number" min={0.5} max={10} step={0.5} value={project.intro.card.seconds} onChange={(e) => setCard({ seconds: Math.max(0.5, Math.min(10, Number(e.target.value) || 0.5)) })} className={cn(INPUT, "h-6 w-16 font-mono")} aria-label="Card seconds" /> s
                          </label>
                        )}
                      </div>
                      {hasCard(project.intro.card) ? (
                        <>
                          <input value={project.intro.card.text} onChange={(e) => setCard({ text: e.target.value })} placeholder={project.name} className={INPUT} aria-label="Card title" />
                          <input value={project.intro.card.subtitle} onChange={(e) => setCard({ subtitle: e.target.value })} placeholder="Subtitle (optional): a place, a date" className={INPUT} aria-label="Card subtitle" />
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-card-style>
                            <span className="grid grid-cols-3 gap-0.5" title="Where the title sits" role="group" aria-label="Card position">
                              {TITLE_POSITIONS.map((pos) => (
                                <button key={pos} type="button" onClick={() => setCard({ position: pos })} aria-label={POSITION_NAMES[pos]} title={POSITION_NAMES[pos]} aria-pressed={introCard.position === pos} className={cn("h-4 w-4 rounded-[2px] border", introCard.position === pos ? "border-accent bg-accent" : "border-edge bg-base hover:border-accent")} data-card-position={pos} />
                              ))}
                            </span>
                            <label className="flex items-center gap-1">
                              Text
                              <input type="color" value={toHex(introCard.color)} onChange={(e) => setCard({ color: e.target.value })} className="h-6 w-8 cursor-pointer rounded border border-edge bg-base p-0" aria-label="Card text colour" />
                            </label>
                            <label className="flex items-center gap-1">
                              Font
                              <select
                                value={introCard.font in TITLE_FONTS || TITLE_FAMILIES.includes(introCard.font) || localFonts?.includes(introCard.font) ? introCard.font : "__other"}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  if (v === "__installed") return void listLocalFonts();
                                  setCard({ font: v === "__other" ? "" : v });
                                }}
                                className={cn(SEL, "h-6 max-w-[160px] text-[12px]")}
                                aria-label="Card font"
                              >
                                <optgroup label="Presets">
                                  {(Object.keys(TITLE_FONTS) as TitleFont[]).map((f) => (
                                    <option key={f} value={f}>
                                      {f}
                                    </option>
                                  ))}
                                </optgroup>
                                <optgroup label="Common families">
                                  {TITLE_FAMILIES.map((f) => (
                                    <option key={f} value={f}>
                                      {f}
                                    </option>
                                  ))}
                                </optgroup>
                                {localFonts ? (
                                  <optgroup label={`Installed (${localFonts.length})`}>
                                    {localFonts.map((f) => (
                                      <option key={f} value={f}>
                                        {f}
                                      </option>
                                    ))}
                                  </optgroup>
                                ) : (
                                  <option value="__installed">Installed fonts…</option>
                                )}
                                <option value="__other">Other family…</option>
                              </select>
                              {!(introCard.font in TITLE_FONTS || TITLE_FAMILIES.includes(introCard.font) || localFonts?.includes(introCard.font)) && <input value={introCard.font} onChange={(e) => setCard({ font: e.target.value })} placeholder="Family name" className={cn(INPUT, "h-6 w-32 text-[12px]")} aria-label="Card font family name" style={{ fontFamily: introCard.font ? `"${introCard.font}"` : undefined }} />}
                            </label>
                            <label className="flex min-w-[140px] flex-1 items-center gap-1">
                              Size
                              <input type="range" min={0.04} max={0.2} step={0.005} value={introCard.size} onChange={(e) => setCard({ size: Number(e.target.value) })} className={RANGE} aria-label="Card text size" />
                              <span className="font-mono tabular">{Math.round(introCard.size * 100)}%</span>
                            </label>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-card-footage>
                            <label className="flex min-w-[140px] flex-1 items-center gap-1" title="How dark the footage goes under the title">
                              Dim
                              <input type="range" min={0} max={0.9} step={0.05} value={introCard.dim} onChange={(e) => setCard({ dim: Number(e.target.value) })} className={RANGE} aria-label="Dim the footage" />
                              <span className="font-mono tabular">{Math.round(introCard.dim * 100)}%</span>
                            </label>
                            <label className="flex items-center gap-1">
                              <input type="checkbox" checked={introCard.blur} onChange={(e) => setCard({ blur: e.target.checked })} className="accent-[var(--accent)]" /> soften the footage
                            </label>
                            <label className="flex items-center gap-1">
                              <input type="checkbox" checked={introCard.caps} onChange={(e) => setCard({ caps: e.target.checked })} className="accent-[var(--accent)]" /> subtitle in capitals
                            </label>
                            <label className="flex items-center gap-1">
                              Fade in
                              <input type="number" min={0} max={2} step={0.1} value={introCard.fade} onChange={(e) => setCard({ fade: Math.max(0, Math.min(2, Number(e.target.value) || 0)) })} className={cn(INPUT, "h-6 w-16 font-mono")} aria-label="Card fade in seconds" /> s
                            </label>
                          </div>
                        </>
                      ) : (
                        <p className="text-faint">The intro ends on its last scene; tick Title card to end on the project name instead.</p>
                      )}
                      <label className="flex items-center gap-1.5">
                        <input type="checkbox" checked={project.intro.keepAudio} onChange={(e) => setIntro({ keepAudio: e.target.checked })} className="accent-[var(--accent)]" /> keep the scenes’ own sound (otherwise they play quiet under the music)
                      </label>
                    </div>
                  </>
                )}
              </>
            )}
            {tab === "transform" && ((current || (shortMode && frameClip)) ? (
              <>
                {current && (<>
                <div className="space-y-2 rounded-[var(--radius-sm)] border border-edge p-2" data-obscure>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink">Obscure part of this clip</span>
                    <button type="button" className={GHOST} onClick={() => update(current.id, { obscure: [...(current.obscure ?? []), { id: newId(), kind: "blur", x: 0.35, y: 0.35, w: 0.3, h: 0.3, strength: 0.03 }] })}>
                      <Plus size={13} /> Add area
                    </button>
                  </div>
                  <p className="text-[12px] text-faint">Areas stay fixed in the output frame for the whole clip. Split the clip to obscure only part of a scene. Use a black cover to hide details completely.</p>
                  {(current.obscure ?? []).map((area, index) => {
                    const change = (patch: Partial<typeof area>) => update(current.id, { obscure: normalizeObscure(current.obscure!.map((a) => a.id === area.id ? { ...a, ...patch } : a)) });
                    return <div key={area.id} className="space-y-2 border-t border-edge pt-2" data-obscure-area>
                      <div className="flex items-center gap-2">
                        <span className="text-muted">Area {index + 1}</span>
                        <select className={SEL} aria-label={`Area ${index + 1} effect`} value={area.kind} onChange={(e) => change({ kind: e.target.value as typeof area.kind })}>
                          <option value="blur">Blur</option>
                          <option value="pixelate">Pixelate</option>
                          <option value="black">Black cover</option>
                        </select>
                        <button type="button" className={cn(GHOST, "ml-auto")} aria-label={`Remove area ${index + 1}`} onClick={() => update(current.id, { obscure: current.obscure!.filter((a) => a.id !== area.id) })}><Trash2 size={13} /></button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {(["x", "y", "w", "h"] as const).map((key) => <Slider key={key} label={`Area ${index + 1} ${{ x: "left", y: "top", w: "width", h: "height" }[key]}`} value={area[key]} min={key === "w" || key === "h" ? 0.01 : 0} max={key === "x" ? 1 - area.w : key === "y" ? 1 - area.h : key === "w" ? 1 - area.x : 1 - area.y} step={0.005} onChange={(value) => change({ [key]: value })} format={(v) => `${Math.round(v * 100)}%`} />)}
                      </div>
                      {area.kind !== "black" && <Slider label={`Area ${index + 1} strength`} value={area.strength} min={0.005} max={0.1} step={0.005} onChange={(strength) => change({ strength })} format={(v) => `${Math.round(v * 1000)}`} />}
                    </div>;
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-muted">Rotate</span>
                  {([0, 1, 2, 3] as const).map((q) => (
                    <button key={q} type="button" onClick={() => update(current.id, { transform: { ...current.transform, rotate: q } })} className={cn("h-7 rounded-[var(--radius-sm)] border px-2 text-[12.5px]", current.transform.rotate === q ? "border-accent bg-accent-soft text-accent" : "border-edge text-muted")}>
                      {q * 90}°
                    </button>
                  ))}
                </div>
                <Slider label="Straighten" value={current.transform.straighten} min={-10} max={10} step={0.1} onChange={(v) => update(current.id, { transform: { ...current.transform, straighten: v } })} format={(v) => `${v.toFixed(1)}°`} />
                <div className="grid grid-cols-2 gap-2">
                  {(["x", "y", "w", "h"] as const).map((k) => (
                    <Slider key={k} label={{ x: "Crop left", y: "Crop top", w: "Crop width", h: "Crop height" }[k]} value={current.transform.crop[k]} min={k === "w" || k === "h" ? 0.1 : 0} max={1} step={0.005} onChange={(v) => update(current.id, { transform: { ...current.transform, crop: { ...current.transform.crop, [k]: v } } })} format={(v) => `${Math.round(v * 100)}%`} />
                  ))}
                </div>
                </>)}
                {frameClip && (frameChosen !== "source" || shortMode || frameClip.reframe) &&
                  (() => {
                    const clip = frameClip!;
                    const keys = frameKeysOf(clip.id) ?? [];
                    const here = under?.clip.id === clip.id ? under.sourceTime : clip.in;
                    const key = keyFor(keys, here);
                    const onKey = keyIndexAt(keys, here) >= 0;
                    const setHere = (patch: Partial<ReframeKey>) => writeWindowKey(clip.id, { ...key, ...patch });
                    const nextClip = placed[placed.findIndex((c) => c.id === clip.id) + 1];
                    const frameName = FRAME_LABELS[frameChosen === "source" ? "9:16" : frameChosen];
                    return (
                      <div className="space-y-2 rounded-[var(--radius-sm)] border border-edge p-2" data-reframe>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[12.5px] text-ink" title="A frame narrower than the recording shows a window of it; a key says where the window sits at an instant, and it eases between keys">
                            Window — where the {frameName} frame looks{shortMode ? " (this short)" : ""}
                          </span>
                          <span className="text-[12px] text-faint" data-keys-summary>
                            {describeKeys(keys)}
                            {keys.length ? (onKey ? " · on a key" : " · between keys") : ""}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <Slider label="Across" value={key.cx} min={0} max={1} step={0.005} onChange={(v) => setHere({ cx: v })} format={(v) => `${v === 0.5 ? "centre" : `${Math.round((v - 0.5) * 200)}%`}`} />
                          <Slider label="Up / down" value={key.cy} min={0} max={1} step={0.005} onChange={(v) => setHere({ cy: v })} format={(v) => `${v === 0.5 ? "centre" : `${Math.round((v - 0.5) * 200)}%`}`} />
                          <Slider label="Zoom" value={key.zoom} min={1} max={MAX_REFRAME_ZOOM} step={0.05} onChange={(v) => setHere({ zoom: v })} format={(v) => `${v.toFixed(2)}×`} />
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button type="button" onClick={windowKeyHere} className={cn(GHOST, "h-7 text-[12px]")} title="Write the window as it is here as a key at this frame (K)" data-key-here>
                            Key here
                          </button>
                          <button type="button" onClick={removeWindowKeyHere} disabled={!onKey} className={cn(GHOST, "h-7 text-[12px]")} title="Delete the key at this frame (⇧K)" data-key-remove>
                            Delete key
                          </button>
                          <label className="flex items-center gap-1 text-[12px] text-muted" title="Hold this window until the next key instead of easing towards it">
                            <input type="checkbox" checked={!!key.hold} onChange={(e) => setHere({ hold: e.target.checked })} className="accent-[var(--accent)]" data-key-hold /> hold
                          </label>
                          <button type="button" onClick={() => jumpWindowKey(-1)} disabled={!keyAround(keys, here, -1)} className={cn(GHOST, "h-7 px-1.5 text-[12px]")} title="The previous key (⌥←)" data-key-prev>
                            ‹ key
                          </button>
                          <button type="button" onClick={() => jumpWindowKey(1)} disabled={!keyAround(keys, here, 1)} className={cn(GHOST, "h-7 px-1.5 text-[12px]")} title="The next key (⌥→)" data-key-next>
                            key ›
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button type="button" onClick={() => setWindowView((v) => !v)} aria-pressed={windowView} className={cn(GHOST, "h-7 text-[12px]", windowView && "border-accent text-accent")} title="The whole picture with the window drawn over it: drag it, click where the road goes, wheel to zoom" data-window-view-toggle>
                            {windowView ? "Show the frame" : "Show the whole picture"}
                          </button>
                          <button type="button" onClick={() => void trackWindow("track")} disabled={!!job} className={cn(GHOST, "h-7 text-[12px]")} title="Keys on where the picture moves at each instant" data-track>
                            Track
                          </button>
                          <button type="button" onClick={() => void trackWindow("road")} disabled={!!job} className={cn(GHOST, "h-7 text-[12px]")} title="Experimental: keys on where the lane edges meet, the motion where it is unsure" data-road>
                            Road
                          </button>
                          <button type="button" onClick={() => setFrameKeys(clip.id, smoothKeys(keys))} disabled={keys.length < 3} className={cn(GHOST, "h-7 text-[12px]")} title="Each key averaged with its neighbours" data-keys-smooth>
                            Smooth
                          </button>
                          <button type="button" onClick={() => setFrameKeys(clip.id, thinKeys(keys))} disabled={keys.length < 3} className={cn(GHOST, "h-7 text-[12px]")} title="Keys the eased path already passes are dropped" data-keys-thin>
                            Thin
                          </button>
                          <button type="button" onClick={copyKeysToNext} disabled={!keys.length || !nextClip} className={cn(GHOST, "h-7 text-[12px]")} title="The same windows at the same offsets on the next clip" data-keys-copy>
                            Copy to next clip
                          </button>
                          <button type="button" onClick={() => setFrameKeys(clip.id, [])} disabled={!keys.length} className={cn(GHOST, "h-7 text-[12px]")} data-reframe-reset>
                            Centre
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5" data-steps-row>
                          <span className="text-[12px] text-muted">Steps</span>
                          <select value={stepSeconds} onChange={(e) => setStepSeconds(Number(e.target.value))} className={cn(INPUT, "h-7")} aria-label="Step length" data-step-seconds>
                            {[0.5, 1, 2].map((v) => (
                              <option key={v} value={v}>
                                {v} s
                              </option>
                            ))}
                          </select>
                          <button type="button" onClick={layOutSteps} className={cn(GHOST, "h-7 text-[12px]")} title="A key at every step across the short's part of this clip, from the window as it is; then click a step and drag the window there — the motion glides through the keys" data-lay-steps>
                            Lay out steps
                          </button>
                          <span className="text-[12px] text-faint" data-steps-count>{stepKeys.length ? `${stepKeys.length} steps` : "no steps yet"}</span>
                        </div>
                        {stepKeys.length > 0 &&
                          (() => {
                            const pc = placed.find((c) => c.id === clip.id);
                            const m = project.media[clip.media];
                            if (!pc || !m?.width || !m.height) return null;
                            const aspect = frameAspect(previewFrame === "source" ? "9:16" : previewFrame, m.width, m.height);
                            void stepThumbVersion;
                            return (
                              <div className="flex gap-1 overflow-x-auto pb-1" data-steps-strip>
                                {stepKeys.map((k, i) => {
                                  const at = pc.start + (k.t - clip.in) / clipSpeed(clip);
                                  const onStep = under?.clip.id === clip.id && Math.abs(under.sourceTime - k.t) <= 1 / 120;
                                  const rect = windowInPicture(clip.transform.crop, k, aspect, m.width!, m.height!, clip.transform.rotate % 2 === 1);
                                  const thumb = stepThumbs.current.get(`${clip.media}:${k.t.toFixed(2)}`);
                                  return (
                                    <button key={k.t} type="button" onClick={() => { setWindowView(true); stepTo(at); }} className={cn("w-[96px] shrink-0 overflow-hidden rounded border bg-black text-left", onStep ? "border-accent ring-1 ring-accent" : "border-edge")} title={`Step ${i + 1} at ${fmtTime(at)} — click to go there and place the window`} data-step={i} data-on-step={onStep ? "true" : "false"}>
                                      <div className="relative aspect-video w-full">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        {thumb ? <img src={thumb} alt="" className="h-full w-full object-cover" /> : null}
                                        <span className="pointer-events-none absolute border border-accent bg-accent/15" style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }} data-step-rect />
                                      </div>
                                      <span className="block truncate px-1 text-[10px] text-faint">
                                        {i + 1} · {fmtTime(at)}
                                        {k.zoom !== 1 ? ` · ${k.zoom.toFixed(2)}×` : ""}
                                        {k.hold ? " · held" : ""}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })()}
                        <p className="text-[12px] text-faint">Lay out steps for a key every second across the short, click each step and place the window; or follow by hand: show the whole picture, step with ← and →, and click where the road goes at a few frames. The window glides through the keys without stopping, zoom included. Track keys the window on where the picture moves; Road (experimental) on where the lane edges meet, falling back to Track where it is unsure.</p>
                      </div>
                    );
                  })()}
                {current && (
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => update(current.id, { transform: { ...NEUTRAL_TRANSFORM, crop: { ...NEUTRAL_TRANSFORM.crop } } })} className={GHOST}>
                    Reset
                  </button>
                  <button type="button" onClick={() => setProject((p) => ({ ...p, clips: p.clips.map((c) => ({ ...c, transform: { ...current.transform, crop: { ...current.transform.crop } } })) }))} className={GHOST}>
                    Apply to all clips
                  </button>
                </div>
                )}
              </>
            ) : <p className="text-muted">{shortMode ? "Move the playhead over the short’s footage, then frame it with the Window below." : "Select a clip to rotate, straighten or crop it."}</p>)}
            {tab === "transform" && !shortMode && (
              <div className="space-y-2 rounded-[var(--radius-sm)] border border-edge p-2" data-zooms>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium text-ink">Zooms</span>
                  <span className="text-[12px] text-faint" data-zooms-summary>{describeZooms(zooms, duration)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button type="button" onClick={addZoomAtPlayhead} disabled={!duration} className={GHOST} title={`A zoom from the playhead to the next cut (when that is within 30 s, else 4 s long), ${DEFAULT_ZOOM}× on the centre — then drag the box on the picture (Z)`} data-add-zoom-playhead>
                    <ZoomIn size={13} /> At the playhead
                  </button>
                  <button type="button" onClick={addZoomOverClip} disabled={!current} className={GHOST} title="A zoom over the whole of the selected clip" data-add-zoom-clip>
                    <ZoomIn size={13} /> Over the selected clip
                  </button>
                  <button type="button" onClick={removeAllZooms} disabled={!zooms.length} className={cn(GHOST, "hover:border-danger hover:text-danger")} title="Take every zoom away; the picture plays whole again" data-remove-all-zooms>
                    <Trash2 size={13} /> Remove all
                  </button>
                  <button type="button" onClick={() => setPickArea((v) => !v)} aria-pressed={pickArea} disabled={!currentZoom} className={cn(GHOST, "ml-auto", pickArea && currentZoom && "border-accent text-accent")} title="On: the preview shows the whole picture with the selected zoom's box to drag (wheel to push further in). Off: the preview plays the zoomed result." data-zoom-pick>
                    {pickArea && currentZoom ? "Picking the area" : "Pick the area"}
                  </button>
                </div>
                {zooms.length > 0 && (
                  <ul className="divide-y divide-edge rounded-[var(--radius-sm)] border border-edge" data-zoom-list>
                    {zooms.map((z, i) => {
                      const sel = selectedZoom === z.id;
                      const maxEase = Math.max(0.1, Math.min(MAX_ZOOM_EASE, Math.round(((z.to - z.from) / 2) * 10) / 10));
                      const pos = (v: number) => (Math.abs(v - 0.5) < 0.0025 ? "centre" : `${v > 0.5 ? "+" : ""}${Math.round((v - 0.5) * 200)}%`);
                      return (
                        <li key={z.id} className={cn("space-y-1.5 px-2 py-1.5 text-[12.5px]", sel && "bg-accent/10")} data-zoom-row={z.id} data-zoom-selected={sel ? "1" : "0"}>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <button type="button" onClick={() => selectZoom(z.id, true)} className={cn("font-medium text-ink hover:underline", sel && "text-accent")} title="Select the zoom and go to its middle, where the push is full" data-zoom-select>
                              {i + 1}. {fmtTime(z.from)}–{fmtTime(z.to)}
                            </button>
                            <span className="text-faint tabular">{fmtTime(z.to - z.from)}</span>
                            <label className="flex items-center gap-1 text-[12px] text-muted">
                              from
                              <input type="text" key={`from-${z.from}`} defaultValue={fmtTime(z.from)} onBlur={(e) => { const t = parseTime(e.target.value); if (Number.isFinite(t)) updateZoom(z.id, { from: Math.min(t, z.to - MIN_REGION_SECONDS) }); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} className={cn(INPUT, "h-7 w-16 font-mono text-[12px]")} aria-label="Zoom start" data-zoom-from />
                            </label>
                            <label className="flex items-center gap-1 text-[12px] text-muted">
                              to
                              <input type="text" key={`to-${z.to}`} defaultValue={fmtTime(z.to)} onBlur={(e) => { const t = parseTime(e.target.value); if (Number.isFinite(t)) updateZoom(z.id, { to: Math.max(t, z.from + MIN_REGION_SECONDS) }); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} className={cn(INPUT, "h-7 w-16 font-mono text-[12px]")} aria-label="Zoom end" data-zoom-to />
                            </label>
                            <input type="text" value={z.name ?? ""} onChange={(e) => updateZoom(z.id, { name: e.target.value || undefined })} onKeyDown={(e) => e.stopPropagation()} placeholder="a name, if you like" className={cn(INPUT, "h-7 w-36 text-[12px]")} aria-label="Zoom name" data-zoom-name />
                            <button type="button" onClick={() => removeZoom(z.id)} className="ml-auto text-faint hover:text-danger" title="Remove this zoom" aria-label={`Remove zoom ${i + 1}`} data-zoom-remove>
                              <Trash2 size={13} />
                            </button>
                          </div>
                          <div className="grid gap-x-4 gap-y-1 sm:grid-cols-4">
                            <label className="block text-[12.5px] text-muted">
                              <span className="flex items-center justify-between gap-2">
                                Zoom
                                <span className="font-mono tabular text-ink" data-zoom-factor={z.zoom}>{z.zoom.toFixed(2)}×</span>
                              </span>
                              <input type="range" min={1} max={MAX_REFRAME_ZOOM} step={0.05} value={z.zoom} onChange={(e) => updateZoom(z.id, { zoom: Number(e.target.value) })} className={cn(RANGE, "mt-1")} aria-label="How far in" data-zoom-factor-slider />
                            </label>
                            <label className="block text-[12.5px] text-muted">
                              <span className="flex items-center justify-between gap-2">
                                Ease
                                <span className="font-mono tabular text-ink" data-zoom-ease={z.ease}>{Math.min(z.ease, maxEase).toFixed(1)} s</span>
                              </span>
                              <input type="range" min={0} max={maxEase} step={0.1} value={Math.min(z.ease, maxEase)} onChange={(e) => updateZoom(z.id, { ease: Number(e.target.value) })} className={cn(RANGE, "mt-1")} aria-label="Seconds the push in and the pull out each take" title="Seconds the push in and the pull out each take; 0 cuts straight in" data-zoom-ease-slider />
                            </label>
                            <label className="block text-[12.5px] text-muted">
                              <span className="flex items-center justify-between gap-2">
                                Across
                                <span className="font-mono tabular text-ink" data-zoom-cx={z.cx}>{pos(z.cx)}</span>
                              </span>
                              <input type="range" min={0} max={1} step={0.005} value={z.cx} onChange={(e) => updateZoom(z.id, { cx: Number(e.target.value) })} className={cn(RANGE, "mt-1")} aria-label="Where across the picture" data-zoom-cx-slider />
                            </label>
                            <label className="block text-[12.5px] text-muted">
                              <span className="flex items-center justify-between gap-2">
                                Up / down
                                <span className="font-mono tabular text-ink" data-zoom-cy={z.cy}>{pos(z.cy)}</span>
                              </span>
                              <input type="range" min={0} max={1} step={0.005} value={z.cy} onChange={(e) => updateZoom(z.id, { cy: Number(e.target.value) })} className={cn(RANGE, "mt-1")} aria-label="Where up or down the picture" data-zoom-cy-slider />
                            </label>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <p className="text-[12px] text-faint">
                  Mark the parts of the video that should push into a point of the picture: the frame closes in over the ease, holds on the part you chose, and opens out again. Select a zoom and drag its box on the preview (wheel to push further in), or set the sliders; Z marks one at the playhead. Smart copy re-encodes only the zoomed stretch, and a short cut from these seconds keeps the zooms inside its own window.
                </p>
              </div>
            )}
            {tab === "colour" && (current ? (
              <>
                <LookPicker
                  grade={current.grade}
                  onKind={(kind) => update(current.id, { grade: { ...current.grade, lut: kind } })}
                  customName={project.customLut?.name ?? null}
                  onLoadCube={() => cubeInput.current?.click()}
                  fileLuts={fileLuts}
                  video={frameVideo}
                  playhead={playhead}
                  playing={playing}
                />
                <input ref={cubeInput} type="file" accept=".cube" hidden onChange={(e) => e.target.files?.[0] && void loadCube(e.target.files[0], current.id)} />
                <p className="text-[12px] text-faint">
                  {isFileLutKind(current.grade.lut) && !fileLuts && " Loading DJI's LUT file… "}
                  <button type="button" onClick={() => cubeInput.current?.click()} className="underline decoration-dotted underline-offset-2 hover:text-accent">
                    {project.customLut ? "Replace the .cube" : "Load a .cube"}
                  </button>
                  {current.grade.lut !== "none" && current.grade.lut !== "custom" && (
                    <>
                      {" · "}
                      <button
                        type="button"
                        onClick={() => {
                          const kind = current.grade.lut;
                          const lut = isFileLutKind(kind) ? fileLuts?.[kind] : buildDlogLut(kind as MathLutKind);
                          if (!lut) return setError("DJI's LUT file is still loading — try again in a moment.");
                          const blob = new Blob([lutToCube(lut)], { type: "text/plain" });
                          const a = document.createElement("a");
                          a.href = URL.createObjectURL(blob);
                          a.download = `bench-${kind}.cube`;
                          a.click();
                          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
                        }}
                        className="underline decoration-dotted underline-offset-2 hover:text-accent"
                        title="Save this conversion as a 33-point .cube for Resolve, Premiere or Final Cut"
                      >
                        Download as .cube
                      </button>
                    </>
                  )}

                </p>
                <Slider label="Exposure" value={current.grade.exposure} min={-3} max={3} step={0.05} onChange={(v) => update(current.id, { grade: { ...current.grade, exposure: v } })} format={(v) => `${v > 0 ? "+" : ""}${v.toFixed(2)} EV`} />
                <Slider label="Temperature" value={current.grade.temperature} min={-100} max={100} step={1} onChange={(v) => update(current.id, { grade: { ...current.grade, temperature: v } })} format={(v) => (v > 0 ? `warm +${v}` : v < 0 ? `cool ${v}` : "neutral")} />
                <Slider label="Tint" value={current.grade.tint} min={-100} max={100} step={1} onChange={(v) => update(current.id, { grade: { ...current.grade, tint: v } })} format={(v) => (v > 0 ? `magenta +${v}` : v < 0 ? `green ${v}` : "neutral")} />
                <Slider label="Contrast" value={current.grade.contrast} min={0.5} max={1.8} step={0.01} onChange={(v) => update(current.id, { grade: { ...current.grade, contrast: v } })} format={(v) => v.toFixed(2)} />
                <Slider label="Saturation" value={current.grade.saturation} min={0} max={2} step={0.01} onChange={(v) => update(current.id, { grade: { ...current.grade, saturation: v } })} format={(v) => v.toFixed(2)} />
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => update(current.id, { grade: { ...NEUTRAL_GRADE } })} className={GHOST}>
                    Reset
                  </button>
                  <button type="button" onClick={() => setProject((p) => ({ ...p, clips: applyGradeTo(p.clips, current.id, "all") }))} className={cn(GHOST, "border-accent text-accent")}>
                    Apply this look to all clips
                  </button>
                </div>
                <p className="text-[12px] text-faint">Grading re-encodes that clip on export; with no grade, rotation or crop the clip is copied without re-encoding.</p>
              </>
            ) : <p className="text-muted">Select a clip to grade it. Apply the LUT once, then copy the look to every clip so the whole edit matches.</p>)}
            {tab === "audio" && (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input ref={musicInput} type="file" accept="audio/*" multiple hidden onChange={(e) => e.target.files && void addMusic(Array.from(e.target.files))} />
                  <button type="button" onClick={() => void pickFiles("audio")} className={GHOST} title={shortMode ? "A song for the short being worked on" : "Add one song or many at once"}>
                    <Music size={13} /> {shortMode ? "Add a song to the short" : "Add music"}
                  </button>
                  {current && (
                    <>
                      <span className="ml-2 text-muted">Original audio</span>
                      <label className="flex items-center gap-1 text-muted">
                        <input type="checkbox" checked={current.muted} onChange={(e) => update(current.id, { muted: e.target.checked })} className="accent-[var(--accent)]" /> mute
                      </label>
                    </>
                  )}
                </div>
                {shortMode && (
                  <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-edge p-2 text-[12px] text-muted" data-short-music-audio-note>
                    <span className="min-w-0 flex-1">In Short mode each short carries its own music, set in the Shorts tab; the landscape lanes play no part in a short and keep what they have for the landscape export.</span>
                    <button type="button" onClick={() => setTab("shorts")} className={cn(GHOST, "h-7 text-[12px]")} data-open-short-music>
                      <Music size={12} /> The short&apos;s music
                    </button>
                  </div>
                )}
                {!shortMode && (
                <div className="space-y-2 rounded-[var(--radius-sm)] border border-edge p-2" data-music-fill>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-medium text-ink">Songs</span>
                    <span className="text-[12px] text-faint" data-music-fill-summary>{describeLibrary(project, duration)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={() => fillMusic()} disabled={(!pool.length && !fill.first && !fill.last) || !duration} className={cn(PRIMARY, "h-8 px-3 text-[13px]")} title="Lay the songs end to end over the whole video in a fresh order; the lanes are replaced (⌘Z brings them back)" data-fill-music>
                      <Shuffle size={13} /> {project.music.length ? "Shuffle again" : "Shuffle & fill the video"}
                    </button>
                    <button type="button" onClick={clearMusic} disabled={!project.music.length} className={GHOST} title="Take every placement off the lanes; the songs stay in the library" data-clear-music>
                      <X size={13} /> Clear the lanes
                    </button>
                    <button type="button" onClick={() => removeSongsFromProject(library.map((s) => s.media.id))} disabled={!library.length} className={cn(GHOST, "hover:border-danger hover:text-danger")} title="Take every song out of the project — off the lanes, out of the shorts and the library; the files stay on disk" data-remove-all-songs>
                      <Trash2 size={13} /> Remove all songs
                    </button>
                    <label className="ml-auto flex items-center gap-1 text-[12px] text-muted" title="Shuffled: a fresh random order each time, liked songs more often. As listed: the library's order, round and round.">
                      Order
                      <select value={fill.order} onChange={(e) => patchFill({ order: e.target.value as FillOrder })} className={cn(SEL, "h-7 text-[12px]")} data-fill-order>
                        <option value="shuffle">Shuffled</option>
                        <option value="listed">As listed</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-1 text-[12px] text-muted">
                      crossfade
                      <input type="number" min={0} max={10} step={0.5} value={fill.overlap} onChange={(e) => patchFill({ overlap: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })} className={cn(INPUT, "h-7 w-14 font-mono")} aria-label="Crossfade seconds" data-fill-overlap />
                      s
                    </label>
                  </div>
                  {library.length > 0 && (
                    <ul className="divide-y divide-edge rounded-[var(--radius-sm)] border border-edge" data-song-list>
                      {library.map((s) => {
                        const id = s.media.id;
                        const out = !s.prefs.use && !s.first && !s.last;
                        return (
                          <li key={id} className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 px-2 py-1.5 text-[12.5px]", out && "opacity-60")} onMouseEnter={() => setHoverSong(id)} onMouseLeave={() => setHoverSong((h) => (h === id ? null : h))} data-song-row={id} data-song-like={s.prefs.like} data-song-in={s.prefs.use ? "1" : "0"}>
                            <button type="button" onClick={() => patchSongPrefs(id, { like: cycleLike(s.prefs.like) })} className={cn("inline-flex h-6 w-9 shrink-0 items-center justify-center gap-0.5 rounded-[3px] border border-transparent hover:border-edge", s.prefs.like ? "text-[#e5484d]" : "text-faint")} title={LIKE_LABELS[s.prefs.like]} aria-label={LIKE_LABELS[s.prefs.like]} data-song-like-button>
                              <Heart size={13} fill={s.prefs.like ? "currentColor" : "none"} />
                              {s.prefs.like === 2 && <Heart size={13} fill="currentColor" />}
                            </button>
                            <span className="min-w-0 flex-1 truncate font-medium text-ink" title={describeWhere(project, s.media) || s.media.name}>
                              {s.media.name}
                            </span>
                            <span className="font-mono text-faint tabular">{fmtTime(s.media.duration)}</span>
                            <label className="flex items-center gap-1 text-muted" title="Unticked, the shuffle leaves this song out; it stays in the library and may still open or close the video">
                              <input type="checkbox" checked={s.prefs.use} onChange={(e) => patchSongPrefs(id, { use: e.target.checked })} className="accent-[var(--accent)]" data-song-use /> in the shuffle
                            </label>
                            <button type="button" onClick={() => patchFill({ first: s.first ? null : id })} aria-pressed={s.first} className={cn(GHOST, "h-6 px-1.5 text-[11.5px]", s.first && "border-accent text-accent")} title={s.first ? "Opens the video — click to leave the opening to the shuffle" : "The video opens with this song"} data-song-first>
                              Opens
                            </button>
                            <button type="button" onClick={() => patchFill({ last: s.last ? null : id })} aria-pressed={s.last} className={cn(GHOST, "h-6 px-1.5 text-[11.5px]", s.last && "border-accent text-accent")} title={s.last ? "Closes the video — click to leave the ending to the shuffle" : "The video closes with this song, its end at the video's end"} data-song-last>
                              Closes
                            </button>
                            <span className="w-28 text-right text-[11.5px] text-faint tabular" data-song-placements={s.placements}>
                              {s.placements ? `${s.placements}× · ${fmtTime(s.seconds)}` : "not placed"}
                            </span>
                            <button type="button" onClick={() => void listen(id)} aria-pressed={auditioning === id} className={cn(GHOST, "h-6 px-1.5 text-[11.5px]", auditioning === id && "border-accent text-accent")} title={auditioning === id ? "Stop listening" : `Hear ${LISTEN_SECONDS} s of the song on its own, from its drop once the beat is known`} data-song-listen>
                              {auditioning === id ? <Square size={11} /> : <Play size={11} />} Listen
                            </button>
                            <button type="button" onClick={() => removeSongsFromProject([id])} className="text-faint hover:text-danger" title="Take this song out of the project: off the lanes, out of the shorts and the library; the file stays on disk" aria-label={`Remove ${s.media.name}`} data-song-remove>
                              <Trash2 size={13} />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <p className="text-[12px] text-faint">
                    Add as many songs as you like, then shuffle: they are laid end to end from the start of the video to its end, crossfading between them — a liked song comes round about twice as often, a favourite four times, never twice in a row. Opens puts a song first; Closes ends the video with one, the song before it cut where the crossfade begins. Hover a song to see its placements on the lanes, drag a placement to move it, Delete removes the selected one. Shuffle replaces the lanes; ⌘Z brings them back.
                  </p>
                </div>
                )}
                {!shortMode && (
                <div className="space-y-2 rounded-[var(--radius-sm)] border border-edge p-2" data-sound-regions>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-medium text-ink">Sound regions</span>
                    <span className="text-[12px] text-faint" data-sound-regions-summary>{describeRegions(project, duration)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={addRegionAtPlayhead} disabled={!duration} className={GHOST} title="A region from the playhead to the next cut (when that is within 30 s, else 10 s long), with the video's sound only" data-add-region-playhead>
                      <Plus size={13} /> At the playhead
                    </button>
                    <button type="button" onClick={addRegionOverClip} disabled={!current} className={GHOST} title="A region over the selected clip, with the video's sound only" data-add-region-clip>
                      <Plus size={13} /> Over the selected clip
                    </button>
                    <button type="button" onClick={removeAllRegions} disabled={!regions.length} className={cn(GHOST, "hover:border-danger hover:text-danger")} title="Take every region away; the clips and the music play at their own levels again" data-remove-all-regions>
                      <Trash2 size={13} /> Remove all
                    </button>
                  </div>
                  {regions.length > 0 && (
                    <ul className="divide-y divide-edge rounded-[var(--radius-sm)] border border-edge" data-region-list>
                      {regions.map((r, i) => {
                        const sel = selectedRegion === r.id;
                        const preset = regionPreset(r);
                        return (
                          <li key={r.id} className={cn("space-y-1.5 px-2 py-1.5 text-[12.5px]", sel && "bg-accent/10")} data-region-row={r.id} data-region-preset={preset ?? "custom"} data-region-selected={sel ? "1" : "0"}>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <button type="button" onClick={() => selectRegion(r.id, true)} className={cn("font-medium text-ink hover:underline", sel && "text-accent")} title="Select the region and go to its start" data-region-select>
                                {i + 1}. {fmtTime(r.from)}–{fmtTime(r.to)}
                              </button>
                              <span className="text-faint tabular">{fmtTime(r.to - r.from)}</span>
                              <label className="flex items-center gap-1 text-[12px] text-muted">
                                from
                                <input type="text" key={`from-${r.from}`} defaultValue={fmtTime(r.from)} onBlur={(e) => { const t = parseTime(e.target.value); if (Number.isFinite(t)) updateRegion(r.id, { from: Math.min(t, r.to - MIN_REGION_SECONDS) }); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} className={cn(INPUT, "h-7 w-16 font-mono text-[12px]")} aria-label="Region start" data-region-from />
                              </label>
                              <label className="flex items-center gap-1 text-[12px] text-muted">
                                to
                                <input type="text" key={`to-${r.to}`} defaultValue={fmtTime(r.to)} onBlur={(e) => { const t = parseTime(e.target.value); if (Number.isFinite(t)) updateRegion(r.id, { to: Math.max(t, r.from + MIN_REGION_SECONDS) }); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} className={cn(INPUT, "h-7 w-16 font-mono text-[12px]")} aria-label="Region end" data-region-to />
                              </label>
                              <input type="text" value={r.name ?? ""} onChange={(e) => updateRegion(r.id, { name: e.target.value || undefined })} onKeyDown={(e) => e.stopPropagation()} placeholder="a name, if you like" className={cn(INPUT, "h-7 w-36 text-[12px]")} aria-label="Region name" data-region-name />
                              <button type="button" onClick={() => removeRegion(r.id)} className="ml-auto text-faint hover:text-danger" title="Remove this region" aria-label={`Remove region ${i + 1}`} data-region-remove>
                                <Trash2 size={13} />
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {REGION_PRESETS.map((p) => (
                                <button key={p.id} type="button" onClick={() => updateRegion(r.id, { camera: p.camera, music: p.music })} aria-pressed={preset === p.id} className={cn(GHOST, "h-6 px-1.5 text-[11.5px]", preset === p.id && "border-accent text-accent")} title={p.hint} data-region-preset-button={p.id}>
                                  {p.name}
                                </button>
                              ))}
                              {!preset && <span className="text-[11.5px] text-faint">custom levels</span>}
                            </div>
                            <div className="grid gap-x-4 gap-y-1 sm:grid-cols-3">
                              <label className="block text-[12.5px] text-muted">
                                <span className="flex items-center justify-between gap-2">
                                  <span className="flex items-center gap-1">
                                    <input type="checkbox" checked={r.camera !== null} onChange={(e) => updateRegion(r.id, { camera: e.target.checked ? 0 : null })} className="accent-[var(--accent)]" title="Ticked, the video's own sound plays at this level inside the region; unticked, the clips keep their own levels" data-region-camera-set />
                                    Video&apos;s sound
                                  </span>
                                  <span className="font-mono tabular text-ink" data-region-camera={r.camera ?? "as-is"}>{r.camera === null ? "as the clips are" : fmtDb(r.camera)}</span>
                                </span>
                                <input type="range" min={-60} max={12} step={0.5} value={r.camera ?? levels.camera} disabled={r.camera === null} onChange={(e) => updateRegion(r.id, { camera: Number(e.target.value) })} className={cn(RANGE, "mt-1")} aria-label="The video's sound inside the region" data-region-camera-slider />
                              </label>
                              <label className="block text-[12.5px] text-muted">
                                <span className="flex items-center justify-between gap-2">
                                  <span className="flex items-center gap-1">
                                    <input type="checkbox" checked={r.music !== null} onChange={(e) => updateRegion(r.id, { music: e.target.checked ? -24 : null })} className="accent-[var(--accent)]" title="Ticked, the music is held under this level inside the region (off at the far left); unticked, it plays as placed" data-region-music-set />
                                    Music
                                  </span>
                                  <span className="font-mono tabular text-ink" data-region-music={r.music ?? "as-is"}>{r.music === null ? "as placed" : fmtDb(r.music)}</span>
                                </span>
                                <input type="range" min={-60} max={12} step={0.5} value={r.music ?? levels.music} disabled={r.music === null} onChange={(e) => updateRegion(r.id, { music: Number(e.target.value) })} className={cn(RANGE, "mt-1")} aria-label="The music inside the region" data-region-music-slider />
                              </label>
                              <label className="block text-[12.5px] text-muted">
                                <span className="flex items-center justify-between gap-2">
                                  Ramp
                                  <span className="font-mono tabular text-ink" data-region-ramp={r.ramp}>{r.ramp.toFixed(1)} s</span>
                                </span>
                                <input type="range" min={0} max={MAX_REGION_RAMP} step={0.1} value={r.ramp} onChange={(e) => updateRegion(r.id, { ramp: Number(e.target.value) })} className={cn(RANGE, "mt-1")} aria-label="Seconds the levels take to change before and after the region" title="The levels ease in over this many seconds before the region and out over as many after it" data-region-ramp-slider />
                              </label>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <p className="text-[12px] text-faint">
                    Mark the parts of the video that should be heard on their own, or with the music far under them. Inside a region the video&apos;s sound plays at the level set here and the music is held under its own, the change easing in over the ramp before the region and out after it; a muted clip stays silent. Shuffle &amp; fill leaves the parts with the music off empty and starts a fresh song after each; a short cut from these seconds keeps the same regions.
                  </p>
                </div>
                )}
                {current && (
                  <>
                    <Slider label={`Original audio gain · ${project.media[current.media]?.name}`} value={current.gainDb} min={-60} max={12} step={0.5} onChange={(v) => update(current.id, { gainDb: v })} format={(v) => (v <= -60 ? "off" : `${v > 0 ? "+" : ""}${v} dB`)} />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button type="button" onClick={() => setProject((p) => ({ ...p, clips: applyAudioTo(p.clips, current.id, "all") }))} disabled={project.clips.length < 2} className={cn(GHOST, "border-accent text-accent")} title="Give every clip this gain and mute setting">
                        Apply to all clips
                      </button>
                      <button type="button" onClick={() => update(current.id, { gainDb: levels.camera })} className={GHOST}>
                        Reset to {fmtDb(levels.camera)}
                      </button>
                      <span className="text-[12px] text-faint">New clips start at {fmtDb(levels.camera)} — the {SOUND_LABELS[project.sound ?? "footage"].toLowerCase()} mix; the Sound section of Export changes it.</span>
                    </div>
                  </>
                )}
                {shortMode ? null : currentMusic ? (
                  <div className="space-y-2 border-t border-edge pt-2">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-ink">{project.media[currentMusic.media]?.name}</span>
                      <button type="button" onClick={() => setProject((p) => ({ ...p, music: p.music.filter((m) => m.id !== currentMusic.id) }))} className="text-faint hover:text-danger">
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => setProject((p) => ({ ...p, music: reorderMusic(p.music, currentMusic.id, -1) }))} className={GHOST}>
                        ◀ Earlier on this lane
                      </button>
                      <button type="button" onClick={() => setProject((p) => ({ ...p, music: reorderMusic(p.music, currentMusic.id, 1) }))} className={GHOST}>
                        Later on this lane ▶
                      </button>
                    </div>
                    {effectiveMusicEnd(currentMusic, duration) < currentMusic.start + musicLength(currentMusic) && (
                      <p className="text-[12px] text-warn" data-music-unused-note>
                        {currentMusic.start >= duration
                          ? "Starts after the video ends, so none of it is heard — move it earlier."
                          : `Runs ${fmtTime(musicUnused(currentMusic, duration))} past the end of the video: that part is not used, and the track fades out over ${currentMusic.fadeOut || 1} s before ${fmtTime(duration)}.`}
                      </p>
                    )}
                    {describeWhere(project, project.media[currentMusic.media]) && (
                      <p className="text-[12px] text-faint" data-music-where>
                        File: {describeWhere(project, project.media[currentMusic.media])}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-[12.5px] text-muted">
                        Starts at (s)
                        <input type="number" step={0.1} min={0} max={Math.max(0, duration - 1).toFixed(1)} value={currentMusic.start} onChange={(e) => updateMusic(currentMusic.id, { start: clampMusicStart(Number(e.target.value) || 0, currentMusic, duration) })} className={cn(INPUT, "mt-1 font-mono")} aria-label="Music starts at" title="Music must begin inside the video" />
                      </label>
                      <label className="text-[12.5px] text-muted">
                        Lane
                        <select value={currentMusic.lane} onChange={(e) => updateMusic(currentMusic.id, { lane: Number(e.target.value) })} className={cn(SEL, "mt-1 w-full")}>
                          {[0, 1, 2].map((l) => (
                            <option key={l} value={l}>
                              Music {l + 1}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <Slider label="Gain" value={currentMusic.gainDb} min={-60} max={12} step={0.5} onChange={(v) => updateMusic(currentMusic.id, { gainDb: v })} format={(v) => (v <= -60 ? "off" : `${v > 0 ? "+" : ""}${v} dB`)} />
                    <div className="grid grid-cols-2 gap-2">
                      <Slider label="Fade in" value={currentMusic.fadeIn} min={0} max={15} step={0.5} onChange={(v) => updateMusic(currentMusic.id, { fadeIn: v })} format={(v) => `${v} s`} />
                      <Slider label="Fade out" value={currentMusic.fadeOut} min={0} max={15} step={0.5} onChange={(v) => updateMusic(currentMusic.id, { fadeOut: v })} format={(v) => `${v} s`} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted" data-beats-row>
                      <button type="button" onClick={() => void analyseTrackBeats(currentMusic.id)} disabled={!!job} className={cn(GHOST, "h-7 text-[12px]")} title="Find the track's tempo, beats, downbeats and drop from its samples" data-analyse-beats>
                        {currentMusic.beats ? "Analyse the beat again" : "Analyse the beat"}
                      </button>
                      <span data-beats-info>{currentMusic.beats ? `${currentMusic.beats.bpm} BPM · ${currentMusic.beats.beats.length} beats${currentMusic.beats.drop !== null ? ` · drop at ${fmtTime(currentMusic.beats.drop)}` : ""}` : "no beats yet"}</span>
                      <label className="flex items-center gap-1" title="Scrubbing, the shorts' ends and the title starts land on the nearest beat">
                        <input type="checkbox" checked={snapBeats} onChange={(e) => setSnapBeats(e.target.checked)} className="accent-[var(--accent)]" data-snap-beats /> snap to beats
                      </label>
                    </div>
                    <label className="flex items-center gap-1 text-muted">
                      <input type="checkbox" checked={currentMusic.muted} onChange={(e) => updateMusic(currentMusic.id, { muted: e.target.checked })} className="accent-[var(--accent)]" /> mute
                    </label>
                    <div>
                      <div className="flex items-center justify-between text-[12.5px] text-muted">
                        Volume keyframes
                        <button type="button" onClick={() => updateMusic(currentMusic.id, { keyframes: [...currentMusic.keyframes, { t: Math.max(0, playhead - currentMusic.start), db: currentMusic.gainDb }].sort((a, b) => a.t - b.t) })} className={GHOST}>
                          + at playhead
                        </button>
                      </div>
                      {currentMusic.keyframes.map((k, i) => (
                        <div key={i} className="mt-1 flex items-center gap-2 text-[12.5px]">
                          <span className="font-mono text-faint">{fmtTime(currentMusic.start + k.t)}</span>
                          <input type="range" min={-60} max={12} step={0.5} value={k.db} onChange={(e) => updateMusic(currentMusic.id, { keyframes: currentMusic.keyframes.map((x, j) => (j === i ? { ...x, db: Number(e.target.value) } : x)) })} className={RANGE} />
                          <span className="w-14 font-mono text-ink tabular">{k.db <= -60 ? "off" : `${k.db} dB`}</span>
                          <button type="button" onClick={() => updateMusic(currentMusic.id, { keyframes: currentMusic.keyframes.filter((_, j) => j !== i) })} className="text-faint hover:text-danger">
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                    {fades.filter((f) => f.a === currentMusic.id || f.b === currentMusic.id).map((f) => (
                      <p key={f.a + f.b} className="text-[12px] text-faint">
                        Crossfades with the neighbouring track from {fmtTime(f.from)} to {fmtTime(f.to)} ({(f.to - f.from).toFixed(1)} s, equal-power).
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="text-faint">Music lands after the previous track on its lane, overlapping by 2 s for a crossfade. Select a track on the timeline to adjust it; tracks on different lanes play together.</p>
                )}
              </>
            )}
            {tab === "titles" && (
              <>
                <div className="sticky top-0 z-10 -mx-3 -mt-3 flex flex-wrap gap-1.5 bg-surface px-3 pt-3 pb-2">
                  <button type="button" onClick={() => addTitle("intro")} className={GHOST}>
                    + Intro card
                  </button>
                  <button type="button" onClick={() => addTitle("title")} className={GHOST}>
                    + Title at playhead
                  </button>
                  <button type="button" onClick={() => addTitle("lowerThird")} className={GHOST}>
                    + Lower third
                  </button>
                  <button type="button" onClick={() => addTitle("hook")} className={GHOST} title="The big bold line that opens a short, in for its first beats" data-add-hook>
                    + Hook
                  </button>
                  <button type="button" onClick={() => addTitle("caption")} className={GHOST} title="A bold caption on a dark pill, wrapped to the frame and kept inside the platform's safe area" data-add-caption>
                    + Caption
                  </button>
                  <button type="button" onClick={() => addTitle("words", "Wait *for* it")} className={GHOST} title="A caption whose words land one by one, big and outlined; *stars* mark the highlighted words" data-add-words>
                    + Word by word
                  </button>
                  <button type="button" onClick={() => addTitle("badge", "Part {part} / {of}")} className={GHOST} title="A small badge in the corner; {part} and {of} are filled per short" data-add-badge>
                    + Part badge
                  </button>
                  <button type="button" onClick={() => addTitle("place", "{name}", "{date}")} className={GHOST} title="Where and when, low in the frame; {name} is the project's, {date} the recording's" data-add-place>
                    + Place &amp; date
                  </button>
                  <button type="button" onClick={() => addTitle("cta", "Follow for the next part")} className={GHOST} title="A call to action on a bright pill, sliding up into the safe area near the end" data-add-cta>
                    + Call to action
                  </button>
                  <button type="button" onClick={() => addTitle("counter", "120 km/h")} className={GHOST} title="A big bare number that zooms in" data-add-counter>
                    + Counter
                  </button>
                  <input ref={logoInput} type="file" accept="image/png,image/svg+xml,image/webp" hidden onChange={(e) => e.target.files?.[0] && void addLogo(e.target.files[0])} />
                  <button type="button" onClick={() => void pickLogo()} className={GHOST}>
                    {logo ? "Replace logo" : "+ Logo watermark"}
                  </button>
                  <span className="ml-auto flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={downloadTemplate} className={GHOST} title="One JSON for the intro, the titles and the labels, with this timeline and every property, ready to hand to ChatGPT or another LLM to fill in" data-template-download>
                      <Download size={12} /> Template JSON
                    </button>
                    <button type="button" onClick={() => templateJsonInput.current?.click()} className={GHOST} title="Load a filled template back in: titles, labels and intro" data-template-import>
                      <Upload size={12} /> Import JSON
                    </button>
                    {(project.titles.length > 0 || !!project.labels?.length) && (
                      <label className="flex items-center gap-1 text-[12px] text-muted" title="Otherwise imported titles and labels are added to the current ones">
                        <input type="checkbox" checked={importReplace} onChange={(e) => setImportReplace(e.target.checked)} className="accent-[var(--accent)]" /> replace current
                      </label>
                    )}
                    {hasIntro(project.clips) && (
                      <label className="flex items-center gap-1 text-[12px] text-muted" title="Importing a template will leave the intro's scenes, order, look and card exactly as they are">
                        <input type="checkbox" checked={importKeepIntro} onChange={(e) => setImportKeepIntro(e.target.checked)} className="accent-[var(--accent)]" data-import-keep-intro /> keep intro
                      </label>
                    )}
                  </span>
                </div>
                <p className="text-[12px] text-faint">{shortMode && activeShort ? `The template describes this short alone — ${activeShort.name}, its clips, its titles and its labels with times from its own start, no intro; a filled file imports into this short.` : "Download the template (one file for the intro, the titles and the labels)"}, give it to an LLM with your notes (places, people, dates), then import the JSON it returns: every title with its timing, position, colours, font and size arrives populated, and so does every label — the LLM can draw one as SVG or hand over an image or a GIF in base64.</p>
                {shortMode && activeShort && (
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <p className="text-accent" data-titles-short>Short mode: these titles belong to {String(shortIndex).padStart(2, "0")} {activeShort.name}; a new one starts inside it.</p>
                    {shorts.length > 1 && (
                      <button type="button" onClick={() => setProject((p) => copyTitlesToShorts(p, activeShort.id))} disabled={!project.titles.some((t) => t.short === activeShort.id)} className={cn(GHOST, "h-6 text-[11.5px]")} title="Every other short gets copies of these titles at the same offsets from its start; {part}, {of}, {name}, {date} and {short} are filled per short" data-titles-to-all>
                        Use these for every short
                      </button>
                    )}
                  </div>
                )}
                {view.titles.length > 0 && <p className="text-[12px] text-faint">In time order. Open one to edit it; titles that overlap in time are all drawn, so give them different positions.</p>}
                {[...view.titles]
                  .sort((a, b) => a.start - b.start)
                  .map((t) => {
                    const open = selectedTitle === t.id;
                    return (
                  <div key={t.id} className={cn("rounded-[var(--radius-sm)] border", open ? "border-accent" : "border-edge")}>
                    <div className="flex items-center gap-1.5 pr-1.5">
                      <button type="button" onClick={() => focusTitle(open ? null : t)} aria-expanded={open} className="flex h-8 min-w-0 flex-1 items-center gap-2 px-2 text-left text-[12.5px] hover:bg-raised">
                        <ChevronRight size={13} className={cn("shrink-0 text-faint transition-transform", open && "rotate-90")} />
                        <span className="shrink-0 text-[11px] uppercase tracking-wide text-faint">{KIND_LABELS[t.kind]}</span>
                        <span className="min-w-0 flex-1 truncate text-ink">{t.text || "Untitled"}</span>
                        <span className="shrink-0 font-mono text-[11px] text-faint tabular">
                          {fmtTime(t.start)}–{fmtTime(t.start + t.duration)} · {POSITION_NAMES[t.position]}
                        </span>
                      </button>
                      <button type="button" onClick={() => removeTitle(t.id)} className="text-faint hover:text-danger" aria-label="Delete title">
                        <Trash2 size={13} />
                      </button>
                    </div>
                    {open && (
                    <div className="space-y-1.5 border-t border-edge p-2">
                    <input value={t.text} onChange={(e) => setProject((p) => ({ ...p, titles: p.titles.map((x) => (x.id === t.id ? { ...x, text: e.target.value } : x)) }))} className={INPUT} aria-label="Title text" />
                    <input value={t.subtitle ?? ""} onChange={(e) => setProject((p) => ({ ...p, titles: p.titles.map((x) => (x.id === t.id ? { ...x, subtitle: e.target.value } : x)) }))} placeholder="Subtitle (optional)" className={INPUT} aria-label="Subtitle" />
                    {shorts.length > 0 && (
                      <label className="flex items-center gap-1 text-[12px] text-muted">
                        Belongs to
                        <select value={t.short ?? ""} onChange={(e) => setProject((p) => ({ ...p, titles: p.titles.map((x) => (x.id === t.id ? (e.target.value ? { ...x, short: e.target.value } : untag(x)) : x)) }))} className={cn(INPUT, "h-7")} aria-label="Belongs to" data-title-short>
                          <option value="">The landscape edit</option>
                          {shorts.map((x, i) => (
                            <option key={x.id} value={x.id}>
                              {String(i + 1).padStart(2, "0")} {x.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
                      <label className="flex items-center gap-1">
                        In
                        <select value={t.enter ?? "fade"} onChange={(e) => patchTitle(t.id, { enter: e.target.value as TitleEnter })} className={cn(INPUT, "h-7")} aria-label="Entrance" data-title-enter>
                          {TITLE_ENTERS.map((k) => (
                            <option key={k} value={k}>
                              {TITLE_ENTER_NAMES[k]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-1">
                        Out
                        <select value={t.exit ?? "fade"} onChange={(e) => patchTitle(t.id, { exit: e.target.value as TitleExit })} className={cn(INPUT, "h-7")} aria-label="Exit" data-title-exit>
                          {TITLE_EXITS.map((k) => (
                            <option key={k} value={k}>
                              {TITLE_EXIT_NAMES[k]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-1">
                        Style
                        <select value="" onChange={(e) => { const id = e.target.value; if (id) setProject((p) => ({ ...p, titles: p.titles.map((x) => (x.id === t.id ? applyTitlePreset(x, id) : x)) })); }} className={cn(INPUT, "h-7")} aria-label="Style preset" data-title-preset>
                          <option value="">preset…</option>
                          {TITLE_PRESETS.map((p) => (
                            <option key={p.id} value={p.id} title={p.hint}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-1" title="The colour of words written *like this*">
                        Highlight
                        <input type="text" value={t.highlight ?? "#ffd60a"} onChange={(e) => patchTitle(t.id, { highlight: e.target.value })} className={cn(INPUT, "h-7 w-24 font-mono")} aria-label="Highlight colour" data-title-highlight />
                      </label>
                      {(t.kind === "words" || !!t.wordAt?.length) && (
                        <label className="flex items-center gap-1" title="When each word appears, seconds after the start, e.g. 0 0.4 0.8; empty spreads them evenly before the fade">
                          Words at
                          <input type="text" key={`${t.id}:${(t.wordAt ?? []).join(",")}`} defaultValue={(t.wordAt ?? []).join(" ")} onBlur={(e) => patchTitle(t.id, { wordAt: parseWordAt(e.target.value) })} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} className={cn(INPUT, "h-7 w-40 font-mono")} aria-label="Word times" data-title-wordat />
                        </label>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[12px] text-muted">
                      <label>
                        Start (s)
                        <input type="number" step={0.1} value={t.start} onChange={(e) => setProject((p) => ({ ...p, titles: p.titles.map((x) => (x.id === t.id ? { ...x, start: Math.max(0, Number(e.target.value)) } : x)) }))} className={cn(INPUT, "mt-0.5 font-mono")} />
                      </label>
                      <label>
                        Length (s)
                        <input type="number" step={0.5} value={t.duration} onChange={(e) => setProject((p) => ({ ...p, titles: p.titles.map((x) => (x.id === t.id ? { ...x, duration: Math.max(0.5, Number(e.target.value)) } : x)) }))} className={cn(INPUT, "mt-0.5 font-mono")} />
                      </label>
                      <label>
                        Fade (s)
                        <input type="number" step={0.25} value={t.fade} onChange={(e) => setProject((p) => ({ ...p, titles: p.titles.map((x) => (x.id === t.id ? { ...x, fade: Math.max(0, Number(e.target.value)) } : x)) }))} className={cn(INPUT, "mt-0.5 font-mono")} />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] text-muted">
                      <span className="grid grid-cols-3 gap-0.5" title="Position in the frame" role="group" aria-label="Position">
                        {TITLE_POSITIONS.map((pos) => (
                          <button key={pos} type="button" onClick={() => patchTitle(t.id, { position: pos })} aria-label={POSITION_NAMES[pos]} title={POSITION_NAMES[pos]} aria-pressed={t.position === pos} className={cn("h-4 w-4 rounded-[2px] border", t.position === pos ? "border-accent bg-accent" : "border-edge bg-base hover:border-accent")} />
                        ))}
                      </span>
                      <label className="flex items-center gap-1">
                        Text
                        <input type="color" value={toHex(t.color)} onChange={(e) => patchTitle(t.id, { color: e.target.value })} className="h-6 w-8 cursor-pointer rounded border border-edge bg-base p-0" aria-label="Text colour" />
                      </label>
                      <label className="flex items-center gap-1">
                        Box
                        <select
                          value={t.background === "" ? "none" : t.background === "rgba(0,0,0,0.55)" ? "dark" : t.background === "rgba(255,255,255,0.85)" ? "light" : "custom"}
                          onChange={(e) => patchTitle(t.id, { background: e.target.value === "none" ? "" : e.target.value === "dark" ? "rgba(0,0,0,0.55)" : e.target.value === "light" ? "rgba(255,255,255,0.85)" : toHex(t.background) === "#ffffff" ? "#000000" : toHex(t.background) })}
                          className={cn(SEL, "h-6 text-[12px]")}
                          aria-label="Background"
                        >
                          <option value="none">none</option>
                          <option value="dark">dark</option>
                          <option value="light">light</option>
                          <option value="custom">custom…</option>
                        </select>
                        {t.background && !/^rgba/.test(t.background) && <input type="color" value={toHex(t.background)} onChange={(e) => patchTitle(t.id, { background: e.target.value })} className="h-6 w-8 cursor-pointer rounded border border-edge bg-base p-0" aria-label="Background colour" />}
                      </label>
                      <label className="flex items-center gap-1">
                        Font
                        <select
                          value={t.font in TITLE_FONTS || TITLE_FAMILIES.includes(t.font) || localFonts?.includes(t.font) ? t.font : "__other"}
                          onChange={(e) => {
                            const v = e.target.value;
                            if (v === "__installed") return void listLocalFonts();
                            patchTitle(t.id, { font: v === "__other" ? "" : v });
                          }}
                          className={cn(SEL, "h-6 max-w-[160px] text-[12px]")}
                          aria-label="Font"
                        >
                          <optgroup label="Presets">
                            {(Object.keys(TITLE_FONTS) as TitleFont[]).map((f) => (
                              <option key={f} value={f}>
                                {f}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Common families">
                            {TITLE_FAMILIES.map((f) => (
                              <option key={f} value={f}>
                                {f}
                              </option>
                            ))}
                          </optgroup>
                          {localFonts ? (
                            <optgroup label={`Installed (${localFonts.length})`}>
                              {localFonts.map((f) => (
                                <option key={f} value={f}>
                                  {f}
                                </option>
                              ))}
                            </optgroup>
                          ) : (
                            <option value="__installed">Installed fonts…</option>
                          )}
                          <option value="__other">Other family…</option>
                        </select>
                        {!(t.font in TITLE_FONTS || TITLE_FAMILIES.includes(t.font) || localFonts?.includes(t.font)) && <input value={t.font} onChange={(e) => patchTitle(t.id, { font: e.target.value })} placeholder="Family name" className={cn(INPUT, "h-6 w-32 text-[12px]")} aria-label="Font family name" style={{ fontFamily: t.font ? `"${t.font}"` : undefined }} />}
                      </label>
                      <label className="flex min-w-[140px] flex-1 items-center gap-1">
                        Size
                        <input type="range" min={0.02} max={0.16} step={0.005} value={t.size} onChange={(e) => patchTitle(t.id, { size: Number(e.target.value) })} className={RANGE} aria-label="Text size" />
                        <span className="font-mono tabular">{Math.round(t.size * 100)}%</span>
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] text-muted" data-style-row>
                      <label className="flex items-center gap-1">
                        Weight
                        <select value={t.weight} onChange={(e) => patchTitle(t.id, { weight: Number(e.target.value) })} className={cn(SEL, "h-6 text-[12px]")} aria-label="Weight">
                          {TITLE_WEIGHTS.map((w) => (
                            <option key={w} value={w}>
                              {w === 300 ? "Light" : w === 400 ? "Regular" : w === 500 ? "Medium" : w === 600 ? "Semibold" : w === 700 ? "Bold" : "Black"}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-1">
                        <input type="checkbox" checked={t.italic} onChange={(e) => patchTitle(t.id, { italic: e.target.checked })} className="accent-[var(--accent)]" aria-label="Italic" /> italic
                      </label>
                      <label className="flex min-w-[120px] items-center gap-1">
                        Spacing
                        <input type="range" min={-0.05} max={0.3} step={0.01} value={t.letterSpacing} onChange={(e) => patchTitle(t.id, { letterSpacing: Number(e.target.value) })} className={RANGE} aria-label="Letter spacing" />
                        <span className="font-mono tabular">{t.letterSpacing.toFixed(2)}em</span>
                      </label>
                      <label className="flex items-center gap-1">
                        Shadow
                        <select value={t.shadow} onChange={(e) => patchTitle(t.id, { shadow: e.target.value as TitleShadow })} className={cn(SEL, "h-6 text-[12px]")} aria-label="Shadow">
                          {TITLE_SHADOWS.map((sh) => (
                            <option key={sh} value={sh}>
                              {sh}
                            </option>
                          ))}
                        </select>
                        {t.shadow !== "none" && <input type="color" value={toHex(t.shadowColor) === "#ffffff" && !/^#/.test(t.shadowColor) ? "#000000" : toHex(t.shadowColor)} onChange={(e) => patchTitle(t.id, { shadowColor: e.target.value })} className="h-6 w-8 cursor-pointer rounded border border-edge bg-base p-0" aria-label="Shadow colour" />}
                      </label>
                      <label className="flex items-center gap-1">
                        Align
                        <select value={t.align} onChange={(e) => patchTitle(t.id, { align: e.target.value as TitleAlign })} className={cn(SEL, "h-6 text-[12px]")} aria-label="Align">
                          {TITLE_ALIGNS.map((al) => (
                            <option key={al} value={al}>
                              {al}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] text-muted" data-box-row>
                      <span className="text-faint">Box</span>
                      <label className="flex min-w-[120px] items-center gap-1">
                        Padding
                        <input type="range" min={0} max={1.5} step={0.05} value={t.padding} onChange={(e) => patchTitle(t.id, { padding: Number(e.target.value) })} className={RANGE} aria-label="Box padding" />
                        <span className="font-mono tabular">{t.padding.toFixed(2)}</span>
                      </label>
                      <label className="flex min-w-[110px] items-center gap-1">
                        Corners
                        <input type="range" min={0} max={1} step={0.05} value={t.radius} onChange={(e) => patchTitle(t.id, { radius: Number(e.target.value) })} className={RANGE} aria-label="Corner radius" />
                        <span className="font-mono tabular">{t.radius.toFixed(2)}</span>
                      </label>
                      <label className="flex min-w-[110px] items-center gap-1">
                        Border
                        <input type="range" min={0} max={0.3} step={0.01} value={t.borderWidth} onChange={(e) => patchTitle(t.id, { borderWidth: Number(e.target.value) })} className={RANGE} aria-label="Border width" />
                        <span className="font-mono tabular">{t.borderWidth.toFixed(2)}</span>
                      </label>
                      {t.borderWidth > 0 && <input type="color" value={toHex(t.borderColor)} onChange={(e) => patchTitle(t.id, { borderColor: e.target.value })} className="h-6 w-8 cursor-pointer rounded border border-edge bg-base p-0" aria-label="Border colour" />}
                      <span className="text-faint">× text size; the border draws even without a background</span>
                    </div>
                    </div>
                    )}
                  </div>
                    );
                  })}
                <div className="space-y-1.5 border-t border-edge pt-2" data-labels>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[12.5px] font-medium text-ink">Labels</span>
                    <span className="min-w-0 flex-1 text-[12px] text-faint" data-labels-summary>
                      {shownLabels.length ? `${shownLabels.length} picture${shownLabels.length === 1 ? "" : "s"} on the video${shortMode && activeShort ? `, in ${activeShort.name}` : ""}` : "Pictures on the video — an SVG, an image or an animated GIF — each with a place, a time and an entrance and exit."}
                    </span>
                    <input ref={labelInput} type="file" accept="image/svg+xml,image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addLabelFile(f); }} data-label-input />
                    <button type="button" onClick={() => void pickLabel()} className={GHOST} title="A picture from disk: SVG, PNG, JPEG, WebP or GIF (animated ones play). The file stays where it is" data-add-label-file>
                      + Image or GIF
                    </button>
                    <button type="button" onClick={() => setLabelPaste((v) => (v === null ? "" : null))} aria-expanded={labelPaste !== null} className={GHOST} title="Paste SVG markup or a base64 data URI; it is kept in the project" data-add-label-paste>
                      + SVG or base64
                    </button>
                  </div>
                  {labelPaste !== null && (
                    <div className="space-y-1.5 rounded-[var(--radius-sm)] border border-edge p-2" data-label-paste>
                      <textarea value={labelPaste} onChange={(e) => setLabelPaste(e.target.value)} rows={4} spellCheck={false} placeholder={'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 80">…</svg>   or   data:image/png;base64,…'} className={cn(INPUT, "h-auto py-1.5 font-mono text-[11.5px]")} aria-label="SVG markup or a base64 data URI" data-label-paste-text />
                      <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-faint">
                        <button type="button" onClick={() => void addLabelText(labelPaste)} disabled={!labelPaste.trim()} className={cn(GHOST, !labelPaste.trim() && "opacity-50")} data-label-paste-add>
                          Add at the playhead
                        </button>
                        <button type="button" onClick={() => setLabelPaste(null)} className={GHOST}>
                          Cancel
                        </button>
                        <span>SVG is drawn as a still, sharp at any size; PNG, JPEG, WebP or GIF up to {MAX_ART_BYTES / 1024 / 1024} MB. Nothing is fetched from the web.</span>
                      </div>
                    </div>
                  )}
                  {[...shownLabels]
                    .sort((a, b) => a.start - b.start)
                    .map((l) => {
                      const open = selectedLabel === l.id;
                      const src = labelSource(l);
                      const pic = labelArt.get(src);
                      const stored = l.art ? project.art?.[l.art] : undefined;
                      const kind = (pic?.type ?? stored?.type ?? "").replace("image/", "").replace("+xml", "").toUpperCase() || "image";
                      const about = pic ? `${kind} · ${pic.width}×${pic.height}${pic.frames > 1 ? ` · ${pic.frames} frames, ${pic.seconds.toFixed(2)} s a pass` : ""}${stored ? ` · ${artSize(artBytes(stored))} in the project` : " · a file on disk"}` : artProblems[src] ? artProblems[src] : l.media && missingMedia.includes(l.media) ? "its file is not at hand — see the missing-files notice" : "loading…";
                      return (
                        <div key={l.id} className={cn("rounded-[var(--radius-sm)] border", open ? "border-accent" : "border-edge")} data-label-row={l.id} data-label-selected={open || undefined}>
                          <div className="flex items-center gap-1.5 pr-1.5">
                            <button type="button" onClick={() => focusLabel(open ? null : l)} aria-expanded={open} className="flex h-8 min-w-0 flex-1 items-center gap-2 px-2 text-left text-[12.5px] hover:bg-raised" data-label-select>
                              <ChevronRight size={13} className={cn("shrink-0 text-faint transition-transform", open && "rotate-90")} />
                              <span className="shrink-0 text-[11px] uppercase tracking-wide text-faint">{kind}</span>
                              <span className="min-w-0 flex-1 truncate text-ink">{labelName(project, l)}</span>
                              <span className="shrink-0 font-mono text-[11px] text-faint tabular">
                                {fmtTime(l.start)}–{fmtTime(l.start + l.duration)} · {POSITION_NAMES[l.position]}
                              </span>
                            </button>
                            <button type="button" onClick={() => removeLabel(l.id)} className="text-faint hover:text-danger" aria-label="Delete label" data-label-remove>
                              <Trash2 size={13} />
                            </button>
                          </div>
                          {open && (
                            <div className="space-y-1.5 border-t border-edge p-2">
                              <input value={l.name ?? ""} onChange={(e) => patchLabel(l.id, { name: e.target.value })} placeholder={labelName(project, { ...l, name: undefined })} className={INPUT} aria-label="Label name" data-label-name />
                              <p className={cn("text-[12px]", pic ? "text-faint" : "text-danger")} data-label-about>
                                {about}
                                {pic?.note ? ` — ${pic.note}` : ""}
                              </p>
                              {shorts.length > 0 && (
                                <label className="flex items-center gap-1 text-[12px] text-muted">
                                  Belongs to
                                  <select value={l.short ?? ""} onChange={(e) => patchLabel(l.id, { short: e.target.value || undefined })} className={cn(INPUT, "h-7")} aria-label="Belongs to" data-label-short>
                                    <option value="">The landscape edit</option>
                                    {shorts.map((x, i) => (
                                      <option key={x.id} value={x.id}>
                                        {String(i + 1).padStart(2, "0")} {x.name}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              )}
                              <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
                                <label className="flex items-center gap-1">
                                  In
                                  <select value={l.enter ?? "fade"} onChange={(e) => patchLabel(l.id, { enter: e.target.value as LabelEnter })} className={cn(INPUT, "h-7")} aria-label="Entrance" data-label-enter>
                                    {LABEL_ENTERS.map((k) => (
                                      <option key={k} value={k}>
                                        {TITLE_ENTER_NAMES[k]}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <label className="flex items-center gap-1">
                                  Out
                                  <select value={l.exit ?? "fade"} onChange={(e) => patchLabel(l.id, { exit: e.target.value as TitleExit })} className={cn(INPUT, "h-7")} aria-label="Exit" data-label-exit>
                                    {TITLE_EXITS.map((k) => (
                                      <option key={k} value={k}>
                                        {TITLE_EXIT_NAMES[k]}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                {(pic?.frames ?? 0) > 1 && (
                                  <label className="flex items-center gap-1" title="An animated picture plays round and round, or once and then holds its last frame">
                                    Plays
                                    <select value={l.loop ?? "loop"} onChange={(e) => patchLabel(l.id, { loop: e.target.value as LabelLoop })} className={cn(INPUT, "h-7")} aria-label="Looping" data-label-loop>
                                      {LABEL_LOOPS.map((k) => (
                                        <option key={k} value={k}>
                                          {k === "loop" ? "On a loop" : "Once, then holds"}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                )}
                                <span className="grid grid-cols-3 gap-0.5" title="Position in the frame" role="group" aria-label="Position">
                                  {TITLE_POSITIONS.map((pos) => (
                                    <button key={pos} type="button" onClick={() => patchLabel(l.id, { position: pos, offsetX: 0, offsetY: 0 })} aria-label={POSITION_NAMES[pos]} title={`${POSITION_NAMES[pos]} (clears the offset)`} aria-pressed={l.position === pos} className={cn("h-4 w-4 rounded-[2px] border", l.position === pos ? "border-accent bg-accent" : "border-edge bg-base hover:border-accent")} data-label-position={pos} />
                                  ))}
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-2 text-[12px] text-muted">
                                <label>
                                  Start (s)
                                  <input type="number" step={0.1} value={l.start} onChange={(e) => patchLabel(l.id, { start: Math.max(0, Number(e.target.value)) })} className={cn(INPUT, "mt-0.5 font-mono")} data-label-start />
                                </label>
                                <label>
                                  Length (s)
                                  <input type="number" step={0.5} value={l.duration} onChange={(e) => patchLabel(l.id, { duration: Math.max(MIN_LABEL_SECONDS, Number(e.target.value)) })} className={cn(INPUT, "mt-0.5 font-mono")} data-label-length />
                                </label>
                                <label>
                                  In / out (s)
                                  <input type="number" step={0.1} min={0} value={l.fade} onChange={(e) => patchLabel(l.id, { fade: Math.max(0, Number(e.target.value)) })} className={cn(INPUT, "mt-0.5 font-mono")} data-label-fade />
                                </label>
                              </div>
                              <Slider label="Width" value={l.width} min={0.02} max={1} step={0.005} onChange={(v) => patchLabel(l.id, { width: v })} reset={0.18} format={(v) => `${(v * 100).toFixed(1)}% of the frame`} />
                              <Slider label="Opacity" value={l.opacity} min={0.05} max={1} step={0.05} onChange={(v) => patchLabel(l.id, { opacity: v })} reset={1} format={(v) => `${Math.round(v * 100)}%`} />
                              <Slider label="Rotation" value={l.rotate} min={-180} max={180} step={1} onChange={(v) => patchLabel(l.id, { rotate: v })} format={(v) => `${v}°`} />
                              <Slider label="Moved right" value={l.offsetX} min={-1} max={1} step={0.005} onChange={(v) => patchLabel(l.id, { offsetX: v })} format={(v) => `${(v * 100).toFixed(1)}% of the width`} />
                              <Slider label="Moved down" value={l.offsetY} min={-1} max={1} step={0.005} onChange={(v) => patchLabel(l.id, { offsetY: v })} format={(v) => `${(v * 100).toFixed(1)}% of the height`} />
                              <p className="text-[12px] text-faint">Drag the label on the preview to place it, or its bar on the timeline to move and trim it. Labels are drawn over the titles.</p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
                {project.watermark.media && (
                  <div className="space-y-2 border-t border-edge pt-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-muted">
                      Logo corner
                      {(["tl", "tr", "bl", "br"] as const).map((c) => (
                        <button key={c} type="button" onClick={() => setProject((p) => ({ ...p, watermark: { ...p.watermark, corner: c } }))} className={cn("h-7 rounded-[var(--radius-sm)] border px-2 text-[12px] uppercase", project.watermark.corner === c ? "border-accent bg-accent-soft text-accent" : "border-edge")}>
                          {c}
                        </button>
                      ))}
                      <button type="button" onClick={() => { setLogo(null); setProject((p) => ({ ...p, watermark: { ...p.watermark, media: null } })); }} className="ml-auto text-faint hover:text-danger">
                        remove
                      </button>
                    </div>
                    <Slider label="Logo size" value={project.watermark.size} min={0.03} max={0.3} step={0.005} onChange={(v) => setProject((p) => ({ ...p, watermark: { ...p.watermark, size: v } }))} format={(v) => `${Math.round(v * 100)}% of width`} />
                    <Slider label="Opacity" value={project.watermark.opacity} min={0.1} max={1} step={0.05} onChange={(v) => setProject((p) => ({ ...p, watermark: { ...p.watermark, opacity: v } }))} format={(v) => `${Math.round(v * 100)}%`} />
                  </div>
                )}
              </>
            )}
            {tab === "shorts" && (
              <ShortsPanel
                shorts={shorts}
                current={shortMode ? activeShort : null}
                duration={duration}
                fps={fps}
                playhead={playhead}
                busy={!!job}
                titlesCount={activeShort ? project.titles.filter((t) => t.short === activeShort.id).length : 0}
                checks={shortPreflight}
                seam={seam}
                withoutMusic={withoutMusic}
                loop={loop}
                postText={shortPost}
                onSelect={(id) => selectShort(id, true)}
                onChange={updateShort}
                onAdd={() => void addShortAt(playhead)}
                onRemove={removeShort}
                onDuplicate={duplicateShort}
                onMove={moveShort}
                onJump={stepTo}
                onMarkIn={() => shortActionsRef.current.markIn()}
                onMarkOut={() => shortActionsRef.current.markOut()}
                onNudge={(end, delta) => shortActionsRef.current.nudge(end, delta)}
                onLength={shortLength}
                onLoopToggle={() => setLoop((l) => !l)}
                onFindSeam={() => void findSeam()}
                onSuggest={(count, seconds) => void suggestShorts(count, seconds)}
                onExport={(all) => void startShortExport(all)}
                onWithoutMusic={setWithoutMusic}
                onSaveCover={() => void saveShortCover()}
                onCopyPost={() => void copyShortPost()}
                onTitles={() => setTab("titles")}
                onAction={onShortAction}
                beats={timelineMusic.find((m) => m.beats)?.beats ? { bpm: timelineMusic.find((m) => m.beats)!.beats!.bpm, count: beats.length } : null}
                hasMusic={timelineMusic.length > 0}
                onAnalyseBeats={() => { const m = timelineMusic[0]; if (m) void analyseTrackBeats(m.id); }}
                music={shortMode && activeShort ? <ShortMusicBlock short={activeShort} shorts={shorts} songs={songsOf(project.media)} media={project.media} tracks={shortMusicOf(activeShort, project.media)} peaks={(id) => songPeaks[id] ?? null} landscapeHasMusicHere={landscapeHasMusicHere} busy={!!job} onPick={pickShortSong} onAdd={() => void pickFiles("audio")} onStartAt={songStartAt} onSlip={slipShortSong} onPatch={patchShortSong} onUseForAll={songForAll} onCarry={carrySong} onFromLandscape={songFromLandscape} onJump={jumpInSong} /> : null}
                onCutToBeats={cutShortToBeats}
                onPunchIns={punchShort}
                onSlowHalf={slowShort}
                framing={shortMode && activeShort ? (() => {
                  // The slice's horizontal place, read from the clip under the playhead's window, to light the right button.
                  const sideCx = (frameClip && activeShort.reframe?.[frameClip.id]?.[0]?.cx) ?? null;
                  const side = sideCx == null ? null : sideCx < 0.34 ? "left" : sideCx > 0.66 ? "right" : "center";
                  return (
                  <div className="space-y-1.5 rounded-[var(--radius-sm)] border border-edge p-2 text-[12px]" data-short-framing data-framing-bars={activeShort.layout?.background ?? "none"} data-short-side={side ?? "default"}>
                    <div className="flex items-center gap-2">
                      <span className="readout">Framing</span>
                      <span className="text-faint">{activeShort.layout ? "this short" : "project default"}</span>
                      {activeShort.layout && (
                        <button type="button" onClick={() => setShortLayout(null)} className={cn(GHOST, "ml-auto h-6 px-1.5 text-[11px]")} title="Use the project's default framing for this short" data-framing-reset>
                          Reset
                        </button>
                      )}
                    </div>
                    <label className="flex items-center gap-2 text-muted">
                      <span className="w-10 shrink-0">Zoom</span>
                      <input type="range" min={1} max={4} step={0.1} value={activeShort.layout?.scale ?? 1} onChange={(e) => setShortLayout({ scale: Number(e.target.value) })} className={cn(RANGE, "flex-1")} aria-label="Short zoom" data-short-zoom />
                    </label>
                    <div className="flex items-center justify-between text-[10.5px] text-faint"><span>Whole landscape · bars</span><span>Fills the frame</span></div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-muted">Bars</span>
                      {LAYOUT_BACKGROUNDS.map((b) => (
                        <button key={b} type="button" onClick={() => setShortLayout({ background: b })} className={cn(GHOST, "h-7 px-2 text-[11.5px]", !!activeShort.layout && (activeShort.layout.background ?? "blur") === b && "border-accent text-accent")} data-bars={b}>
                          {BAR_LABELS[b]}
                        </button>
                      ))}
                      {activeShort.layout?.background === "colour" && (
                        <input type="color" value={activeShort.layout.colour ?? "#000000"} onChange={(e) => setShortLayout({ colour: e.target.value })} className="h-7 w-9 rounded border border-edge bg-transparent p-0.5" aria-label="Bar colour" data-bars-colour />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-muted">Side</span>
                      {([["left", "Left", 0], ["center", "Centre", 0.5], ["right", "Right", 1]] as const).map(([k, label, cx]) => (
                        <button key={k} type="button" onClick={() => setShortSide(cx)} className={cn(GHOST, "h-7 px-2 text-[11.5px]", side === k && "border-accent text-accent")} data-side={k} title={`Show the ${label.toLowerCase()} of the wide clip in this short`}>
                          {label}
                        </button>
                      ))}
                    </div>
                    <p className="text-faint">Zoom out to show the whole landscape with styled top and bottom bars; zoom in to fill the vertical frame. Edge stretch and Mirror keep a road drive looking right in the bars; the bar style shows only while there are bars. Side picks which slice of the wide clip the short shows — left, centre or right — without leaving this panel.</p>
                  </div>
                  );
                })() : null}
              />
            )}
            {tab === "export" && (
              <>
                <div className="flex items-center gap-1 rounded-[var(--radius-sm)] border border-edge p-0.5 text-[12.5px]" role="tablist" aria-label="Export views">
                  {(["setup", "files"] as const).map((v) => (
                    <button key={v} type="button" role="tab" aria-selected={exportView === v} onClick={() => setExportView(v)} className={cn("h-7 flex-1 rounded-[var(--radius-sm)] px-2 transition-colors", exportView === v ? "bg-raised font-medium text-ink" : "text-muted hover:text-ink")} data-export-view={v}>
                      {v === "setup" ? "Export" : `Files${files.length ? ` · ${files.length}` : ""}`}
                    </button>
                  ))}
                </div>
                {exportView === "files" ? (
                  <ExportFiles files={files} loading={filesLoading} onRefresh={() => void loadFiles()} onCheck={(n, depth) => void checkFile(n, depth)} onCancelCheck={cancelDoctor} canFix={canFix} onFixFinding={(n, f) => void fixFinding(n, f, "files")} onFix={(n) => void fixByName(n)} onDelete={(n) => void deleteFile(n)} fix={fixView} busy={!!job} resumable={resumableView} onResume={() => void runExport(resumable)} onDiscard={() => void discardParts()} hasFolder={store.hasFolder} />
                ) : (
                  <>
                    <ExportSummary name={exportName === null ? autoName : exportName} auto={exportName === null} onName={setExportName} folder={folder} onPickFolder={() => void chooseFolder()} lines={summaryLines} estimate={estimate} basis={estimateBasis} blockers={blockers} busy={!!job} hasClips={project.clips.length > 0} onExport={startExport} onTest={() => void renderPreview()} testLine={testLine} />
                    <PresetsRow current={matchPreset(project.export)} onPick={(id) => setProject((p) => ({ ...p, export: applyPreset(p.export, id) }))} />
                    <Preflight items={checks} onAction={onPreflightAction} />
                    <Section id="range" title="Range" summary={range ? `${fmtTime(range.from)} → ${fmtTime(range.to)} · ${fmtTime(range.to - range.from)}` : `Whole timeline · ${fmtTime(duration)}`} open={!!openSections.range} onToggle={() => toggleSection("range")} hook="export-range">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <label className="flex items-center gap-1 text-muted">
                          From
                          <input type="number" step={0.1} min={0} max={duration} value={project.export.range?.from ?? 0} onChange={(e) => setRange({ from: Number(e.target.value), to: project.export.range?.to ?? duration })} className={cn(INPUT, "w-24 font-mono")} aria-label="Export from (seconds)" />
                        </label>
                        <button type="button" onClick={() => setRange({ from: playhead, to: project.export.range?.to ?? duration })} className={GHOST} title="Start the export at the playhead">
                          ⇤ playhead
                        </button>
                        <label className="flex items-center gap-1 text-muted">
                          To
                          <input type="number" step={0.1} min={0} max={duration} value={project.export.range?.to ?? duration} onChange={(e) => setRange({ from: project.export.range?.from ?? 0, to: Number(e.target.value) })} className={cn(INPUT, "w-24 font-mono")} aria-label="Export to (seconds)" />
                        </label>
                        <button type="button" onClick={() => setRange({ from: project.export.range?.from ?? 0, to: playhead })} className={GHOST} title="End the export at the playhead">
                          playhead ⇥
                        </button>
                        {project.export.range && (
                          <button type="button" onClick={() => setRange(null)} className={GHOST}>
                            Whole timeline
                          </button>
                        )}
                      </div>
                      <p className="text-[12px] text-faint">Export a part of the timeline to check a grade quickly or to cut one section for a short; the band on the timeline shows it.</p>
                      <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
                        <Link href="/media/shorts?from=editor" className={cn(GHOST, "h-7 text-[12px]")} title="The Shorts & Reels Maker opens this project's footage, as trimmed and graded, and plans vertical shorts from it cut on the beat" data-make-shorts>
                          <Clapperboard size={12} /> Make shorts from this project
                        </Link>
                        <span>Vertical shorts, planned from the liveliest moments and cut on the beat, in their own folder.</span>
                      </div>
                    </Section>
                    <Section id="picture" title="Picture" summary={pictureLine} open={!!openSections.picture} onToggle={() => toggleSection("picture")} hook="export-picture">
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-[12.5px] text-muted">
                          Codec
                          <select value={project.export.codec} onChange={(e) => setProject((p) => ({ ...p, export: { ...p.export, codec: e.target.value as "hevc" | "avc" } }))} className={cn(SEL, "mt-1 w-full")} data-export-codec>
                            <option value="hevc">HEVC / H.265 — for 8K and 4K</option>
                            <option value="avc">H.264 — plays anywhere</option>
                          </select>
                        </label>
                        <label className="text-[12.5px] text-muted">
                          Resolution
                          <select value={String(project.export.resolution)} onChange={(e) => setProject((p) => ({ ...p, export: { ...p.export, resolution: e.target.value === "source" ? "source" : Number(e.target.value) } }))} className={cn(SEL, "mt-1 w-full")} data-export-resolution>
                            <option value="source">Source{sizeFor("source") ? ` (${sizeFor("source")})` : ""}</option>
                            <option value="2160">4K{frameChosen === "source" ? " (2160p)" : sizeFor(2160) ? ` (${sizeFor(2160)})` : ""}</option>
                            <option value="1440">1440p{frameChosen !== "source" && sizeFor(1440) ? ` (${sizeFor(1440)})` : ""}</option>
                            <option value="1080">1080p{frameChosen !== "source" && sizeFor(1080) ? ` (${sizeFor(1080)})` : ""}</option>
                          </select>
                        </label>
                        <label className="text-[12.5px] text-muted">
                          Frame
                          <select value={frameChosen} onChange={(e) => setProject((p) => ({ ...p, export: { ...p.export, frame: e.target.value as Frame } }))} className={cn(SEL, "mt-1 w-full")} data-export-frame title="A vertical, square or portrait frame shows a window of the picture — Shorts, Reels and TikTok take 9:16. Where the window sits is set per clip in Transform; the whole timeline is re-encoded">
                            {FRAMES.map((f) => (
                              <option key={f} value={f}>
                                {FRAME_LABELS[f]}
                                {f === "9:16" ? " — Shorts, Reels, TikTok" : f === "4:5" ? " — Instagram feed" : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-[12.5px] text-muted">
                          Layout
                          <select value={layoutChoice(project.layout)} disabled={frameChosen === "source"} onChange={(e) => setProject((p) => ({ ...p, layout: LAYOUT_CHOICES.find((c) => c.id === e.target.value)?.layout ?? null }))} className={cn(SEL, "mt-1 w-full")} data-export-layout title="How the frame is filled: the window alone, the whole picture fitted over a blurred copy of the window or over black, or the whole picture along one edge with the window in the rest">
                            {LAYOUT_CHOICES.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-[12.5px] text-muted">
                          Encoder
                          <select value={project.export.preset} onChange={(e) => setProject((p) => ({ ...p, export: { ...p.export, preset: e.target.value as "quality" | "balanced" | "fast" } }))} className={cn(SEL, "mt-1 w-full")} data-export-preset>
                            <option value="quality">Quality — slower, best picture</option>
                            <option value="balanced">Balanced</option>
                            <option value="fast">Fast — quicker, slightly softer</option>
                          </select>
                        </label>
                        <label className="text-[12.5px] text-muted">
                          LED flicker
                          <select value={project.export.steadyLights ?? "off"} onChange={(e) => setProject((p) => ({ ...p, export: { ...p.export, steadyLights: e.target.value as SteadyLights } }))} className={cn(SEL, "mt-1 w-full")} aria-label="LED flicker" title="LED signs and lights pulse faster than the shutter and blink on camera; Steady lights holds each light at its brightest over the last two or three frames so it stays lit. Fast-moving lights at night can leave a short trail — prefer 2 frames then">
                            <option value="off">Leave as recorded</option>
                            <option value="light">Steady lights — hold over 2 frames</option>
                            <option value="strong">Steady lights — hold over 3 frames</option>
                          </select>
                        </label>
                      </div>
                      <Slider label="Video bitrate" value={project.export.bitrateMbps} min={10} max={300} step={5} onChange={(v) => setProject((p) => ({ ...p, export: { ...p.export, bitrateMbps: v } }))} format={(v) => `${v} Mbps`} />
                      <label className="flex items-center gap-1.5 text-muted" title="Stretches with no grade, crop or scaling are copied from the recording as they are — whole keyframe groups, at the recording's own quality, with no decoding or encoding. Only the frames from a cut to the next keyframe, and those under a transition or a title, are re-encoded">
                        <input type="checkbox" checked={project.export.smartCopy} onChange={(e) => setProject((p) => ({ ...p, export: { ...p.export, smartCopy: e.target.checked } }))} className="accent-[var(--accent)]" data-export-smart-copy />
                        Smart copy — copy untouched footage as it is; re-encode only around cuts, transitions and titles
                      </label>
                      <p className="text-[12px] text-faint" data-export-reencode>
                        {estimate.copySeconds > 0 ? `${fmtTime(estimate.copySeconds)} copied as is · ` : ""}
                        {fmtTime(estimate.encodeSeconds)} re-encoded{spans.some((sp) => sp.kind === "encode") ? ` (${[...new Set(spans.flatMap((sp) => sp.reasons))].join(", ") || "titles"})` : ""}
                      </p>
                    </Section>
                    <Section id="sound" title="Sound" summary={soundLine} open={!!openSections.sound} onToggle={() => toggleSection("sound")} hook="export-sound">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1.5 text-muted">
                          Mix
                          <select value={project.sound ?? "footage"} onChange={(e) => setProject((p) => ({ ...p, sound: e.target.value as SoundMode }))} className={SEL} aria-label="Sound mode" data-sound-mode>
                            {SOUND_MODES.map((m) => (
                              <option key={m} value={m}>
                                {SOUND_LABELS[m]}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex items-center gap-1.5 text-muted">
                          AAC
                          <select value={project.export.audioBitrateKbps} onChange={(e) => setProject((p) => ({ ...p, export: { ...p.export, audioBitrateKbps: Number(e.target.value) } }))} className={SEL} aria-label="Audio bitrate" data-export-audio-bitrate>
                            {[128, 192, 256, 320].map((b) => (
                              <option key={b} value={b}>
                                {b} kbps
                              </option>
                            ))}
                          </select>
                        </label>
                        <span className="font-mono text-[12.5px] text-ink" data-sound-levels>
                          Camera sound {fmtDb(levels.camera)} · Music {fmtDb(levels.music)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-muted" data-sound-state>
                          {describeSoundState(soundSt, levels)}
                        </span>
                        {soundSt.clipsOther + soundSt.musicOther > 0 && (
                          <button type="button" onClick={() => setProject((p) => applySoundLevels(p))} className={cn(GHOST, "border-accent text-accent")} data-sound-apply>
                            Set every clip and track to these levels
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 border-t border-edge pt-1.5">
                        <button type="button" onClick={() => void measureMix()} disabled={!placed.length || !!job} className={GHOST} data-measure-loudness>
                          <Gauge size={13} /> Measure loudness
                        </button>
                        {loudness && (
                          <span className={cn("font-mono text-[12.5px]", loudness.predicted || loudness.fingerprint === audioKey ? "text-ink" : "text-faint")} data-loudness-result>
                            {loudness.predicted ? "about " : ""}
                            {describeLoudness(loudness.result)}
                            {loudness.predicted ? " after the change — measure again to confirm" : loudness.fingerprint !== audioKey ? " · measured before the last change" : ""}
                          </span>
                        )}
                        {loudness && !loudness.predicted && loudness.result.integrated !== null && Math.abs(matchGain) >= 0.5 && (
                          <button type="button" onClick={matchLevel} className={cn(GHOST, "border-accent text-accent")} data-match-level>
                            Match YouTube level ({matchGain > 0 ? "+" : ""}
                            {matchGain} dB)
                          </button>
                        )}
                      </div>
                      {loudness && !loudness.predicted && loudness.result.integrated !== null && (
                        <p className={cn("text-[12px]", loudness.result.integrated < YOUTUBE_LUFS - 3 ? "text-warn" : "text-faint")} data-loudness-verdict>
                          {loudness.result.integrated < YOUTUBE_LUFS - 1
                            ? `This mix would play ${(YOUTUBE_LUFS - loudness.result.integrated).toFixed(1)} dB quieter than YouTube's level${matchGain < YOUTUBE_LUFS - loudness.result.integrated - 0.1 ? ` — its peaks allow raising it ${matchGain} dB` : ""}.`
                            : loudness.result.integrated > YOUTUBE_LUFS + 1
                              ? `YouTube would turn this mix down by ${(loudness.result.integrated - YOUTUBE_LUFS).toFixed(1)} dB.`
                              : "At YouTube's level."}
                        </p>
                      )}
                      <p className="text-[12px] text-faint">A music video keeps the music at full level with the camera sound underneath; footage keeps its own sound in front. YouTube plays everything at {YOUTUBE_LUFS} LUFS and never turns a quiet video up; Measure runs the export&apos;s mix over the {range ? "export range" : "whole timeline"} without writing anything, and Match moves every clip and track together as far as the peaks allow.</p>
                    </Section>
                    <Section id="tags" title="File tags" summary={tagsLine} open={!!openSections.tags} onToggle={() => toggleSection("tags")} hook="export-tags">
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="col-span-2 text-muted">
                          Title
                          <input value={project.export.tags.title} onChange={(e) => setTags({ title: e.target.value })} placeholder={project.name} className={cn(INPUT, "mt-0.5")} aria-label="Tag title" data-tag-title />
                        </label>
                        <label className="text-muted">
                          Artist
                          <input value={project.export.tags.artist} onChange={(e) => setTags({ artist: e.target.value })} className={cn(INPUT, "mt-0.5")} aria-label="Tag artist" />
                        </label>
                        <label className="text-muted">
                          Album
                          <input value={project.export.tags.album} onChange={(e) => setTags({ album: e.target.value })} className={cn(INPUT, "mt-0.5")} aria-label="Tag album" />
                        </label>
                        <label className="text-muted">
                          Genre
                          <input value={project.export.tags.genre} onChange={(e) => setTags({ genre: e.target.value })} className={cn(INPUT, "mt-0.5")} aria-label="Tag genre" />
                        </label>
                        <label className="text-muted">
                          Year
                          <input value={project.export.tags.year} onChange={(e) => setTags({ year: e.target.value })} placeholder={String(new Date().getFullYear())} inputMode="numeric" className={cn(INPUT, "mt-0.5 font-mono")} aria-label="Tag year" />
                        </label>
                        <label className="text-muted">
                          Kind
                          <select value={project.export.tags.kind} onChange={(e) => setTags({ kind: e.target.value as ExportTags["kind"] })} className={cn(SEL, "mt-0.5 w-full")} aria-label="Media kind" data-tag-kind>
                            <option value="music-video">Music video</option>
                            <option value="video">Plain video</option>
                          </select>
                        </label>
                        <label className="text-muted">
                          Comment
                          <input value={project.export.tags.comment} onChange={(e) => setTags({ comment: e.target.value })} className={cn(INPUT, "mt-0.5")} aria-label="Tag comment" />
                        </label>
                      </div>
                      <p className="text-[12px] text-faint">
                        Written into the MP4 as the iTunes-style atoms ffmpeg writes. YouTube takes the title from the file; the Music category and the song credits are set on the upload page. For a file you already have, use the{" "}
                        <Link href="/media/mp4-tags" className="text-accent underline-offset-2 hover:underline">
                          MP4 tag editor
                        </Link>
                        .
                      </p>
                    </Section>
                    <Section id="options" title="Options" summary={optionsLine} open={!!openSections.options} onToggle={() => toggleSection("options")} hook="export-options">
                      <label className="flex flex-wrap items-center gap-1.5 text-muted" data-review-setting>
                        Before the export
                        <select value={project.export.review ?? "on"} onChange={(e) => setProject((p) => ({ ...p, export: { ...p.export, review: e.target.value as "on" | "off" } }))} className={cn(SEL, "h-7 text-[12px]")} aria-label="Checklist before export" title="The editor's checklist: the cuts and transitions, the intro and every title, the camera sound and the music, the loudness, the tags, the chapters and the thumbnail — summarised from the project and ticked off before the file is written" data-export-review>
                          <option value="on">show the editor&apos;s checklist, summarised from the project</option>
                          <option value="off">export straight away</option>
                        </select>
                      </label>
                      <label className="flex flex-wrap items-center gap-1.5 text-muted" data-check-setting>
                        After the export, the doctor
                        <select value={project.export.check ?? "full"} onChange={(e) => setProject((p) => ({ ...p, export: { ...p.export, check: e.target.value as "full" | "quick" | "off" } }))} className={cn(SEL, "h-7 text-[12px]")} aria-label="Check the finished file" title="The finished file is checked for the defects that stall YouTube's processing: a full scan reads every packet, decodes the whole soundtrack and the picture at every cut (minutes on a big file); a quick check reads only the index (seconds)" data-export-check>
                          <option value="full">scans the whole file — every packet, the sound, the picture at every cut</option>
                          <option value="quick">checks the index only — seconds</option>
                          <option value="off">does nothing</option>
                        </select>
                      </label>
                      <label className="flex flex-wrap items-center gap-1.5 text-muted" data-notify-setting>
                        <input type="checkbox" checked={notify} onChange={(e) => setNotifySetting(e.target.checked)} className="accent-[var(--accent)]" />
                        Notify about progress while this tab is hidden, and when an export finishes
                        {notifyPermission === "denied" && <span className="text-warn">— blocked in the browser; allow notifications for this site to get them</span>}
                        {notifyPermission === "unsupported" && <span className="text-faint">— not available in this browser</span>}
                      </label>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] text-muted" data-preview-render>
                        <span className="font-medium text-ink">Test render</span>
                        <label className="flex items-center gap-1.5">
                          Size
                          <select value={previewOpts.height} onChange={(e) => setPreviewOpts((o) => ({ ...o, height: Number(e.target.value) }))} className={cn(SEL, "h-7 text-[12px]")} aria-label="Test render size">
                            {[180, 240, 360, 540, 720].map((h) => (
                              <option key={h} value={h}>
                                {h}p
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex items-center gap-1.5">
                          Stretch
                          <select value={previewOpts.scope} onChange={(e) => setPreviewOpts((o) => ({ ...o, scope: e.target.value as typeof previewOpts.scope }))} className={cn(SEL, "h-7 text-[12px]")} aria-label="Test render stretch">
                            <option value="around">30 s around the playhead</option>
                            <option value="intro" disabled={!introReg}>The intro</option>
                            <option value="range" disabled={!range}>The export range</option>
                            <option value="all">The whole timeline</option>
                          </select>
                        </label>
                        <label className="flex items-center gap-1.5" title="Proxies decode many times faster; the originals show the true detail">
                          <input type="checkbox" checked={previewOpts.proxies} onChange={(e) => setPreviewOpts((o) => ({ ...o, proxies: e.target.checked }))} className="accent-[var(--accent)]" /> from proxies when there are any
                        </label>
                      </div>
                      <p className="text-[12px] text-faint">A test render runs the real export — the same spans, grades, transitions, intro effects, titles and steady lights — small and short, into the browser&apos;s private storage, and plays it in the preview box so cuts can be checked frame by frame. The export itself can run with the tab hidden or the window minimised: the page holds a lock so the browser does not freeze it, keeps the display awake while visible, and the tab title carries the progress.</p>
                    </Section>
                    <Section id="frames" title="Frames for an LLM" summary={llmMode === "clip" ? `${llmPerClip} per clip` : `every ${llmIntervalMin} min`} open={!!openSections.frames} onToggle={() => toggleSection("frames")} hook="export-frames">
                      <p className="text-[12px] text-faint">Graded full frames across the whole video — no titles, crop or watermark — about 100 KB each, named with the clip and the exact moment (in the video and within the clip), plus an index.txt listing them all. Hand the folder to an LLM to have it read the footage, its timings and scenes. Written into {FRAMES_DIR}/llm-….</p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-muted" data-llm-mode>
                        <label className="flex items-center gap-1.5">
                          <input type="radio" name="llm-mode" checked={llmMode === "clip"} onChange={() => setLlmMode("clip")} className="accent-[var(--accent)]" /> Per clip
                          {llmMode === "clip" && <input type="number" min={1} max={20} step={1} value={llmPerClip} onChange={(e) => setLlmPerClip(Math.max(1, Math.min(20, Math.round(Number(e.target.value) || 3))))} className={cn(INPUT, "h-7 w-14 font-mono")} aria-label="Frames per clip" data-llm-per-clip />}
                          {llmMode === "clip" && <span className="text-faint">{llmPerClip === 3 ? "begin, middle, end" : llmPerClip === 1 ? "the middle" : "spread across each clip"}</span>}
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input type="radio" name="llm-mode" checked={llmMode === "interval"} onChange={() => setLlmMode("interval")} className="accent-[var(--accent)]" /> One every
                          {llmMode === "interval" && <input type="number" min={0.1} step={0.5} value={llmIntervalMin} onChange={(e) => setLlmIntervalMin(Math.max(0.1, Number(e.target.value) || 5))} className={cn(INPUT, "h-7 w-14 font-mono")} aria-label="Minutes between frames" data-llm-interval />}
                          {llmMode === "interval" && <span className="text-faint">minutes</span>}
                        </label>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" onClick={() => void exportLlmFrames()} disabled={!project.clips.length || !!job || !store.hasFolder} className={cn(GHOST, "h-8 text-[12px]")} data-llm-frames>
                          <Camera size={13} /> Export frames
                        </button>
                        <span className="text-[12px] text-faint">{!store.hasFolder ? "Pick a project folder first" : `≈ ${llmMode === "clip" ? Math.max(1, Math.round(llmPerClip)) * placed.length : Math.max(1, Math.ceil(duration / Math.max(1, llmIntervalMin * 60)) + 1)} frames`}</span>
                      </div>
                    </Section>
                  </>
                )}
              </>
            )}
          </div>
          </div>
        </div>
      </>} />
        } second={timelinePanel} />
      {reviewOpen && (
        <ExportReview
          review={review}
          ticked={ticked}
          onTick={(id, key, on) => {
            const next = { ...ticked };
            if (on) next[id] = key;
            else delete next[id];
            saveTicks(next);
          }}
          onTickAll={(on) => saveTicks(on ? Object.fromEntries(review.items.map((i) => [i.id, i.key])) : {})}
          onAction={onReviewAction}
          onCancel={() => setReviewOpen(false)}
          onExport={() => {
            setReviewOpen(false);
            void runExport();
          }}
          busy={!!job}
          fileLine={`${fileName} · ${summaryLines.join(" · ")}`}
        />
      )}
      {shortcutsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title" data-shortcuts-dialog>
          <div className="absolute inset-0 bg-scrim" onClick={() => setShortcutsOpen(false)} />
          <div className="panel relative w-full max-w-2xl p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="shortcuts-title" className="text-[15px] font-semibold text-ink">
                Keyboard shortcuts
              </h2>
              <button type="button" onClick={() => setShortcutsOpen(false)} className={cn(GHOST, "h-7 px-2 text-[12px]")}>
                Close (Esc)
              </button>
            </div>
            <div className="grid gap-x-6 gap-y-1 text-[13px] sm:grid-cols-2">
              {SHORTCUTS.map(([keys, what]) => (
                <div key={keys} className="flex items-baseline justify-between gap-3 border-b border-edge/60 py-1">
                  <span className="text-muted">{what}</span>
                  <kbd className="shrink-0 rounded border border-edge bg-base px-1.5 font-mono text-[12px] text-ink">{keys}</kbd>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[12px] text-faint">Also: click the ruler to seek, double-click the preview for full screen, drop recordings or music onto the preview, and click a cut&apos;s marker on the timeline to change or remove its transition.</p>
          </div>
        </div>
      )}
      {clearOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="clear-project-title">
          <div className="absolute inset-0 bg-scrim" onClick={() => setClearOpen(false)} />
          <div className="relative w-full max-w-md space-y-3 rounded-[var(--radius)] border border-edge bg-base p-4 shadow-dialog">
            <h3 id="clear-project-title" className="text-[15px] font-semibold text-ink">
              Clear this project?
            </h3>
            <p className="text-[13px] text-muted">The editor forgets the project in this browser: the open timeline, its undo history and the remembered folder. Your recordings and music files are never deleted.</p>
            {folder ? (
              <div className="space-y-2 rounded-[var(--radius-sm)] border border-edge p-2 text-[13px]">
                <label className="flex items-start gap-2">
                  <input type="checkbox" checked={clearFiles} onChange={(e) => setClearFiles(e.target.checked)} className="mt-0.5 accent-[var(--accent)]" />
                  <span>
                    Also delete the project file and autosave from <b>{folder}</b>
                    <span className="block text-[12px] text-faint">
                      {PROJECT_FILE} and {AUTOSAVE_FILE}. Leave this off to reopen the project later from the folder.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2">
                  <input type="checkbox" checked={clearProxies} onChange={(e) => setClearProxies(e.target.checked)} className="mt-0.5 accent-[var(--accent)]" />
                  <span>
                    Also delete the rendered proxies
                    <span className="block text-[12px] text-faint">The {PROXY_DIR}/ folder. They can be rendered again any time.</span>
                  </span>
                </label>
              </div>
            ) : (
              <p className="text-[12px] text-faint">No project folder is open, so nothing on disk changes.</p>
            )}
            <p className="text-[12px] text-faint">Nothing else in the folder is touched: the footage stays exactly where it is.</p>
            <div className="flex justify-end gap-2">
              <button ref={keepButtonRef} type="button" onClick={() => setClearOpen(false)} className={GHOST}>
                Keep project
              </button>
              <button type="button" onClick={() => void clearProject()} className={cn(PRIMARY, "bg-danger hover:bg-danger")} data-confirm-clear>
                <Trash2 size={13} /> Clear project
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function rulerStep(duration: number, zoom: number): number {
  const target = Math.max(10, duration) / (8 * zoom);
  for (const s of [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]) if (s >= target) return s;
  return 3600;
}

function RangeCut({ duration, onCut }: { duration: number; onCut: (a: number, b: number) => void }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const parse = (s: string) => s.split(":").reduce((acc, n) => acc * 60 + Number(n), 0);
  const from = parse(a), to = parse(b);
  const valid = a && b && Number.isFinite(from) && Number.isFinite(to) && to > from && from >= 0 && to <= duration;
  return (
    <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
      Remove from
      <input value={a} onChange={(e) => setA(e.target.value)} placeholder="1:02:30" className={cn(INPUT, "w-24 font-mono")} aria-label="Remove from" />
      to
      <input value={b} onChange={(e) => setB(e.target.value)} placeholder="1:10:00" className={cn(INPUT, "w-24 font-mono")} aria-label="Remove to" />
      <button type="button" disabled={!valid} onClick={() => { onCut(from, to); setA(""); setB(""); }} className={GHOST}>
        Cut it out
      </button>
      <span className="text-faint">— e.g. a petrol stop; the footage stays continuous.</span>

    </div>
  );
}

export { DEFAULT_EXPORT };
