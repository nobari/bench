import { Obscurer } from "./obscure";
/**
 * The browser side of the editor: probing media, building 1080p proxies,
 * grading frames on the GPU, mixing audio, and exporting — stream-copying
 * untouched spans and re-encoding only what changed. Built on mediabunny
 * (WebCodecs underneath, so Apple-silicon hardware encoders do the work).
 */

import {
  ALL_FORMATS,
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  BlobSource,
  CanvasSource,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  Mp4OutputFormat,
  Output,
  StreamTarget,
  VideoSampleSink,
  type InputVideoTrack,
  type VideoSample,
  canEncodeVideo,
  type StreamTargetChunk,
  type VideoCodec,
} from "mediabunny";
import {
  GRADE_FRAGMENT_SHADER,
  buildDlogLut,
  deriveLut,
  fetchOfficialLut,
  lutTexture,
  parseCube,
  type Lut3D,
} from "./lut";
import {
  clipAt,
  clipSpeed,
  sourceTimeAt,
  cameraGainAt,
  exportTags,
  fontFamilyCss,
  overlayPhase,
  exportRange,
  isFileLutKind,
  FILE_LUT_KINDS,
  keyTolerance,
  musicGainAt,
  regionMusicGain,
  zoomAt,
  resolveZooms,
  openingStart,
  type Punch,
  placeClips,
  planExport,
  transitionAt,
  transitionWindows,
  type Clip,
  type ExportSpan,
  type Frame,
  type Grade,
  type Layout,
  type LutKind,
  type MediaRef,
  type PlacedClip,
  type Project,
  type SafeArea,
  type Title,
  type Transform,
  type TransitionWindow,
  STEADY_FRAMES,
} from "./project";
import { cutAt, cutBySkips, mergeSkips } from "./skips";
import { splitWords, wordTimes } from "./title-tools";
import { applyEntrance, drawLabels, type LabelArtMap } from "./label-art";
import { even, framed, framePanes, layoutBackdrop, outputSize, pictureAspect, transformAt } from "./reframe";
import { drawOpening, drawTransition } from "./transitions";
import {
  drawIntroFx,
  introFrameAt,
  introStyle,
  styledGrade,
  type IntroFrame,
  type Moment,
  introBlendAt,
} from "./intro";
import {
  ProgressTracker,
  defaultSpeeds,
  fmtBytes,
  fmtMs,
  planSteps,
  type ExportProgress,
  type SpeedPriors,
  type StepProgress,
} from "./progress";
import pkg from "@/package.json";
import type { MotionTrace } from "./stops";
import { audioBytesFor, isSpaceError, joinMode, joinNeed, partNeed, SpaceStop, type SpaceWhere } from "./space";

/** The drive refused a write: the stream's stored error comes back through every later write and close, so one already ours passes on as it is. */
const spaceStop = (cause: unknown, where: SpaceWhere, need: number | null, join?: SpaceStop["join"]) => (cause instanceof SpaceStop ? cause : new SpaceStop(where, need, cause, join));
import { LoudnessMeter, softLimit, type Loudness } from "./loudness";
import { patchKindType } from "./tags";
import { parameterSetNals, patchSampleDescriptions, readSampleDescriptions, readVideoDescriptions } from "./check";

/**
 * Rewrites a file's index as the file is written when its video samples come from more than one codec
 * configuration — a recording's own packets copied beside re-encoded bridges. mediabunny writes one sample
 * description per track, so once it hands over the moov (`onMoov`, before the chunked writes flush), whatever
 * reaches the file from the moov's position on is replaced by a moov that lists every configuration and points
 * each chunk at its own. The media bytes are untouched. With one configuration, nothing changes.
 */
class DescriptionPatch {
  private entries: Uint8Array[] = [];
  private switches: { sample: number; entry: number }[] = [];
  private moov: { at: number; data: Uint8Array<ArrayBuffer> } | null = null;
  private written = false;
  /** The sample entry boxes in play and, in decode order, the first sample of each stretch with the entry it uses. */
  set(entries: Uint8Array[], switches: { sample: number; entry: number }[]) {
    this.entries = entries;
    this.switches = switches;
  }
  get active() {
    return this.entries.length > 1;
  }
  get count() {
    return Math.max(1, this.entries.length);
  }
  private held: StreamTargetChunk[] = [];
  onMoov = (data: Uint8Array, position: number) => {
    this.moov = { at: position, data: new Uint8Array(data) as Uint8Array<ArrayBuffer> };
  };
  /**
   * A chunk written while the file is being finalized: passed straight on when nothing is to be patched, held
   * back otherwise — the writer may flush a full chunk holding the head of the moov before it reports where the
   * moov begins, so the tail of the file is settled only once everything has been written (see `release`).
   */
  take(chunk: StreamTargetChunk): StreamTargetChunk[] {
    if (!this.active) return [chunk];
    this.held.push(chunk);
    return [];
  }
  /** The held chunks to write, in order: each as it was before the moov, the patched moov once, nothing after it. */
  release(): StreamTargetChunk[] {
    const held = this.held;
    this.held = [];
    if (!this.active || !this.moov) return held;
    const at = this.moov.at;
    const out: StreamTargetChunk[] = [];
    for (const chunk of held) {
      const end = chunk.position + chunk.data.byteLength;
      if (end <= at) {
        out.push(chunk);
        continue;
      }
      const head = chunk.position < at ? chunk.data.subarray(0, at - chunk.position) : null;
      if (this.written) {
        if (head) out.push({ ...chunk, data: head });
        continue;
      }
      this.written = true;
      const patched = patchSampleDescriptions(this.moov.data, this.entries, this.switches);
      if (!head) out.push({ ...chunk, data: patched, position: at });
      else {
        const joined = new Uint8Array(head.byteLength + patched.byteLength);
        joined.set(head, 0);
        joined.set(patched, head.byteLength);
        out.push({ ...chunk, data: joined });
      }
    }
    return out;
  }
}

export interface Probe {
  duration: number;
  width: number;
  height: number;
  fps: number;
  codec: string | null;
  rotation: number;
  hasAudio: boolean;
  sampleRate?: number;
  canDecode: boolean;
}

export async function probe(file: File): Promise<Probe> {
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
  const video = await input.getPrimaryVideoTrack();
  const audio = await input.getPrimaryAudioTrack();
  // A clip is as long as its picture. DJI's audio (and so the container) runs a few frames past the last video
  // frame; a clip planned to that length would end on nothing to show, and an export planned from it could never
  // reach its own end.
  const duration = video ? await video.computeDuration() : await input.computeDuration();
  if (!video)
    return {
      duration,
      width: 0,
      height: 0,
      fps: 0,
      codec: null,
      rotation: 0,
      hasAudio: !!audio,
      sampleRate: audio?.sampleRate,
      canDecode: false,
    };
  const stats = await video.computePacketStats(200);
  return {
    duration,
    width: video.displayWidth,
    height: video.displayHeight,
    fps: Math.round(stats.averagePacketRate * 1000) / 1000,
    codec: video.codec,
    rotation: video.rotation,
    hasAudio: !!audio,
    sampleRate: audio?.sampleRate,
    canDecode: await video.canDecode(),
  };
}

/* ------------------------------------------------------------- proxies */

/**
 * An H.264 proxy of a source file at the chosen height, with the clip's own
 * sound as AAC, written to `writable` as it encodes. The preview plays this
 * instead of the 8K original; export never touches it.
 */
export async function buildProxy(
  file: File,
  writable: WritableStream<StreamTargetChunk>,
  height: number,
  onProgress?: (p: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("No video track.");
  const scale = Math.min(1, height / track.displayHeight);
  const w = Math.round((track.displayWidth * scale) / 2) * 2,
    h = Math.round((track.displayHeight * scale) / 2) * 2;
  const duration = await input.computeDuration();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new StreamTarget(writable, { chunked: true }),
  });
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d")!;
  // Bitrate follows the picture size: ~4 Mbit/s at 1080p, ~0.5 at 360p. Realtime mode keeps the encoder responsive.
  const source = new CanvasSource(canvas, {
    codec: "avc",
    bitrate: Math.round(h * h * 3.6),
    keyFrameInterval: 1,
    latencyMode: "realtime",
  });
  output.addVideoTrack(source, { frameRate: 30 });
  const audioTrack = await input.getPrimaryAudioTrack();
  const audioSource =
    audioTrack && (await audioTrack.canDecode())
      ? new AudioSampleSource({ codec: "aac", bitrate: 96000 })
      : null;
  if (audioSource) output.addAudioTrack(audioSource);
  await output.start();
  const cancelled = () => signal?.aborted ?? false;
  const video = (async () => {
    const sink = new VideoSampleSink(track);
    // Proxies run at a fixed 30 fps and skip frames beyond it: scrubbing needs responsiveness, not every frame.
    let last = -1;
    for await (const sample of sink.samples()) {
      if (cancelled()) {
        sample.close();
        break;
      }
      const t = sample.timestamp;
      if (t - last >= 1 / 30 - 1e-4) {
        ctx.drawImage(sample.toCanvasImageSource(), 0, 0, w, h);
        await source.add(t, 1 / 30);
        last = t;
        onProgress?.(Math.min(1, t / Math.max(1e-6, duration)));
      }
      sample.close();
    }
    source.close();
  })();
  const audio = (async () => {
    if (!audioSource || !audioTrack) return;
    for await (const sample of new AudioSampleSink(audioTrack).samples()) {
      if (cancelled()) {
        sample.close();
        break;
      }
      await audioSource.add(sample);
      sample.close();
    }
    audioSource.close();
  })();
  await Promise.all([video, audio]);
  if (cancelled()) {
    await output.cancel();
    throw new DOMException("Cancelled", "AbortError");
  }
  await output.finalize();
}

/* ------------------------------------------------------------ grading */

/** GPU grading: draws a frame through the LUT + adjustment shader with rotation, straighten and crop applied. */
export class Grader {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private frameTex: WebGLTexture;
  private lutTex: WebGLTexture;
  private lutLoaded: LutKind = "none";
  private lutSize = 33;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  readonly canvas: OffscreenCanvas;
  private luts: Partial<Record<LutKind, Lut3D>> = {};
  private custom: Lut3D | null = null;

  /** The project's own .cube; clips with lut "custom" use it (and draw unconverted until one is set). */
  setCustomLut(lut: Lut3D | null) {
    if (lut === this.custom) return;
    this.custom = lut;
    if (this.lutLoaded === "custom") this.lutLoaded = "none";
  }

  /** Hand over a conversion that is built from DJI's file (fetched elsewhere); until then those clips draw unconverted. */
  provideLut(kind: LutKind, lut: Lut3D) {
    if (this.luts[kind] === lut) return;
    this.luts[kind] = lut;
    if (this.lutLoaded === kind) this.lutLoaded = "none";
  }

  constructor(width: number, height: number) {
    this.canvas = new OffscreenCanvas(width, height);
    const gl = this.canvas.getContext("webgl2", {
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error("WebGL 2 isn't available.");
    this.gl = gl;
    // Linear filtering of float textures is an extension; without it the LUT would sample as nearest (still correct, just coarser).
    gl.getExtension("OES_texture_float_linear");
    const vs = `#version 300 es
in vec2 aPos; in vec2 aUv; out vec2 vUv;
uniform mat3 uTransform;
void main() { vUv = aUv; vec3 p = uTransform * vec3(aPos, 1.0); gl_Position = vec4(p.xy, 0.0, 1.0); }`;
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(sh) ?? "shader error");
      return sh;
    };
    this.program = gl.createProgram()!;
    gl.attachShader(this.program, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(
      this.program,
      compile(gl.FRAGMENT_SHADER, GRADE_FRAGMENT_SHADER),
    );
    gl.linkProgram(this.program);
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(this.program) ?? "link error");
    gl.useProgram(this.program);
    const quad = new Float32Array([
      -1, -1, 0, 1, 1, -1, 1, 1, -1, 1, 0, 0, 1, 1, 1, 0,
    ]);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(this.program, "aPos"),
      aUv = gl.getAttribLocation(this.program, "aUv");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);
    for (const u of [
      "uFrame",
      "uLut",
      "uLutSize",
      "uUseLut",
      "uExposure",
      "uTemperature",
      "uTint",
      "uContrast",
      "uSaturation",
      "uTransform",
    ])
      this.uniforms[u] = gl.getUniformLocation(this.program, u);
    this.frameTex = gl.createTexture()!;
    this.lutTex = gl.createTexture()!;
    for (const [tex, unit] of [
      [this.frameTex, 0],
      [this.lutTex, 1],
    ] as const) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.uniform1i(this.uniforms.uFrame, 0);
    gl.uniform1i(this.uniforms.uLut, 1);
  }

  /** Upload the LUT for a grade if needed; false when there is nothing to apply. */
  private loadLut(kind: LutKind): boolean {
    if (kind === "none") return false;
    const lut =
      kind === "custom"
        ? this.custom
        : isFileLutKind(kind)
          ? (this.luts[kind] ?? null)
          : (this.luts[kind] ??= buildDlogLut(kind));
    if (!lut) return false;
    if (this.lutLoaded === kind) return true;
    const { width, height, data } = lutTexture(lut);
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA32F,
      width,
      height,
      0,
      gl.RGBA,
      gl.FLOAT,
      data,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.lutLoaded = kind;
    this.lutSize = lut.size;
    return true;
  }

  /** Draw a source image with the grade and transform into this.canvas. */
  draw(
    src: CanvasImageSource | VideoFrame,
    grade: Grade,
    transform: Transform,
    srcW: number,
    srcH: number,
  ) {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.frameTex);
    // The quad's texture coordinates already put the frame the right way up; flipping here would invert it.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      src as TexImageSource,
    );
    const useLut = this.loadLut(grade.lut);
    gl.uniform1i(this.uniforms.uUseLut, useLut ? 1 : 0);
    gl.uniform1f(this.uniforms.uLutSize, this.lutSize);
    gl.uniform1f(this.uniforms.uExposure, grade.exposure);
    gl.uniform1f(this.uniforms.uTemperature, grade.temperature);
    gl.uniform1f(this.uniforms.uTint, grade.tint);
    gl.uniform1f(this.uniforms.uContrast, grade.contrast);
    gl.uniform1f(this.uniforms.uSaturation, grade.saturation);
    // Transform in clip space: crop → scale up to fill, then rotate quarter turns + straighten.
    const { crop, rotate, straighten } = transform;
    const a = (rotate * 90 + straighten) * (Math.PI / 180);
    const quarter = rotate % 2 === 1;
    const aspectSrc = srcW / srcH,
      aspectDst = this.canvas.width / this.canvas.height;
    // Scale so the cropped region fills the output; straightening zooms in slightly to hide corners.
    const zoom =
      1 +
      Math.abs(Math.sin(straighten * (Math.PI / 180))) *
        Math.max(aspectSrc, 1 / aspectSrc);
    const sx = (1 / crop.w) * zoom,
      sy = (1 / crop.h) * zoom;
    const cx = (crop.x + crop.w / 2) * 2 - 1,
      cy = 1 - (crop.y + crop.h / 2) * 2;
    const cos = Math.cos(a),
      sin = Math.sin(a);
    // Aspect-correct rotation: rotate in square space then restore aspect.
    const ar = quarter ? aspectSrc : 1;
    const m = [
      sx * cos * (quarter ? 1 / aspectDst : 1) * (quarter ? ar : 1),
      sx * sin * (quarter ? 1 : aspectDst),
      0,
      -sy * sin * (quarter ? 1 / aspectDst : 1),
      sy * cos,
      0,
      -cx * sx,
      -cy * sy,
      1,
    ];
    gl.uniformMatrix3fv(this.uniforms.uTransform, false, new Float32Array(m));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

/**
 * Composes one clip's frame for the export frame: through a grader with the window crop for the frame's shape and,
 * for a fit or stack layout, the whole picture graded into its own pane beside or over the window. With the
 * recording's own frame and nothing reframed it is the grader alone, canvas and all, exactly as before frames existed.
 */
export class FrameComposer {
  private obscurer: Obscurer;
  readonly canvas: OffscreenCanvas;
  private readonly ctx: OffscreenCanvasRenderingContext2D;
  private readonly graders = new Map<string, Grader>();
  private custom: Lut3D | null = null;
  private readonly luts: Partial<Record<LutKind, Lut3D>> = {};

  constructor(
    readonly width: number,
    readonly height: number,
    private readonly frame: Frame | undefined,
    private readonly layout: Layout | null | undefined,
  ) {
    this.canvas = new OffscreenCanvas(width, height);
    this.obscurer = new Obscurer(width, height);
    this.ctx = this.canvas.getContext("2d")!;
    this.graderFor(width, height);
  }

  /** The grader for a pane of this size — the frame's own is made first and kept. */
  private graderFor(w: number, h: number): Grader {
    const key = `${w}x${h}`;
    let g = this.graders.get(key);
    if (!g) {
      g = new Grader(w, h);
      g.setCustomLut(this.custom);
      for (const [k, l] of Object.entries(this.luts)) if (l) g.provideLut(k as LutKind, l);
      this.graders.set(key, g);
    }
    return g;
  }

  setCustomLut(lut: Lut3D | null) {
    this.custom = lut;
    for (const g of this.graders.values()) g.setCustomLut(lut);
  }

  provideLut(kind: LutKind, lut: Lut3D) {
    this.luts[kind] = lut;
    for (const g of this.graders.values()) g.provideLut(kind, lut);
  }

  /**
   * Draws the clip's frame at a source instant and returns the canvas holding it (the grader's own on the plain
   * path), sized to the export frame.
   */
  compose(src: Parameters<Grader["draw"]>[0], grade: Grade, clip: Pick<Clip, "transform" | "reframe" | "obscure">, sourceT: number, srcW: number, srcH: number, punch: Punch | null = null): OffscreenCanvas {
    const { width: w, height: h } = this;
    const panes = framed(this.frame) ? framePanes(this.layout, w, h, pictureAspect(clip.transform, srcW, srcH)) : null;
    const main = this.graderFor(w, h);
    if (!panes || (panes.length === 1 && panes[0].source === "window" && !panes[0].blur)) {
      main.draw(src, grade, transformAt(clip, sourceT, this.frame, w / h, srcW, srcH, punch), srcW, srcH);
      return this.obscurer.draw(main.canvas, clip.obscure);
    }
    const ctx = this.ctx;
    ctx.save();
    ctx.filter = "none";
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    const backdrop = layoutBackdrop(this.layout);
    if (backdrop) {
      ctx.fillStyle = backdrop;
      ctx.fillRect(0, 0, w, h);
    } else ctx.clearRect(0, 0, w, h);
    // A "bar" pane draws from the whole picture, so keep that canvas once it is rendered (framePanes puts it before the bars).
    let wholeCanvas: OffscreenCanvas | null = null;
    for (const pane of panes) {
      const pw = even(pane.w), ph = even(pane.h);
      if (pane.source === "window") {
        const g = this.graderFor(pw, ph);
        g.draw(src, grade, transformAt(clip, sourceT, this.frame, pane.w / pane.h, srcW, srcH, punch), srcW, srcH);
        if (pane.blur) {
          // The blur reads past the edges as transparent; drawn a little larger, that fringe falls outside the frame.
          const grow = pane.blur * 2;
          ctx.filter = `blur(${pane.blur.toFixed(1)}px)`;
          ctx.drawImage(g.canvas, pane.x - grow, pane.y - grow, pane.w + grow * 2, pane.h + grow * 2);
          ctx.filter = "none";
          if (pane.dim) {
            ctx.fillStyle = `rgba(0,0,0,${pane.dim.toFixed(3)})`;
            ctx.fillRect(pane.x, pane.y, pane.w, pane.h);
          }
        } else ctx.drawImage(g.canvas, pane.x, pane.y, pane.w, pane.h);
      } else if (pane.source === "whole") {
        // The whole picture, as the clip's own transform leaves it, in a pane of its shape.
        const g = this.graderFor(pw, ph);
        g.draw(src, grade, clip.transform, srcW, srcH);
        wholeCanvas = g.canvas;
        ctx.drawImage(g.canvas, pane.x, pane.y, pane.w, pane.h);
      } else if (pane.from && wholeCanvas) {
        // A road-friendly bar: a sliver of the whole picture's edge stretched into the empty space, or the picture
        // reflected across the edge — so a letterboxed landscape never shows a dead gap above or below.
        const sh = Math.max(1, Math.round(pane.from.h * wholeCanvas.height));
        const sy = Math.min(wholeCanvas.height - sh, Math.max(0, Math.round(pane.from.y * wholeCanvas.height)));
        if (pane.mode === "mirror") {
          ctx.save();
          ctx.translate(pane.x, pane.y + pane.h);
          ctx.scale(1, -1);
          ctx.drawImage(wholeCanvas, 0, sy, wholeCanvas.width, sh, 0, 0, pane.w, pane.h);
          ctx.restore();
        } else {
          ctx.drawImage(wholeCanvas, 0, sy, wholeCanvas.width, sh, pane.x, pane.y, pane.w, pane.h);
        }
      }
    }
    ctx.restore();
    return this.obscurer.draw(this.canvas, clip.obscure);
  }
}

/* --------------------------------------------------------- steady lights */

const STEADY_VS = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;
const STEADY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uCur;
uniform sampler2D uP1;
uniform sampler2D uP2;
uniform int uFrames;
uniform int uHave;
// How much a pixel reads as a light: bright, or strongly coloured and reasonably bright (a red lamp is dim in luma).
float glow(vec3 c) {
  float v = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float s = v > 1e-4 ? (v - mn) / v : 0.0;
  return v * (0.45 + 0.55 * s);
}
void main() {
  vec3 c = texture(uCur, vUv).rgb;
  if (uHave < 1) {
    o = vec4(c, 1.0);
    return;
  }
  vec3 p = texture(uP1, vUv).rgb;
  if (uFrames > 2 && uHave > 1) p = max(p, texture(uP2, vUv).rgb);
  // Only where this or an earlier frame holds a light: lift the pixel to the brightest of them; never darken anything.
  float w = smoothstep(0.42, 0.6, max(glow(c), glow(p)));
  o = vec4(mix(c, max(c, p), w), 1.0);
}`;

/**
 * Holds LED lights steady: traffic lights, brake lights and signs pulse faster than the shutter and blink on camera,
 * so each pixel that reads as a light is kept at its brightest over the last two or three frames. Feed it the raw
 * composed frames in order; it keeps its own history (never its own output, so trails stop when the light does).
 */
export class Steadier {
  readonly canvas: OffscreenCanvas;
  private gl: WebGL2RenderingContext;
  private tex: WebGLTexture[] = [];
  private i = 0;
  private have = 0;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};

  constructor(
    width: number,
    height: number,
    readonly frames: 2 | 3,
  ) {
    this.canvas = new OffscreenCanvas(width, height);
    const gl = this.canvas.getContext("webgl2", {
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error("WebGL2 is not available");
    this.gl = gl;
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(sh) ?? "shader");
      return sh;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, STEADY_VS));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, STEADY_FS));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program) ?? "program");
    gl.useProgram(program);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const aPos = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    for (const name of ["uCur", "uP1", "uP2", "uFrames", "uHave"])
      this.uniforms[name] = gl.getUniformLocation(program, name);
    for (let k = 0; k < 3; k++) {
      const t = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0 + k);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        width,
        height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
      this.tex.push(t);
    }
    gl.uniform1i(this.uniforms.uFrames, frames);
  }

  /** Forget the history: at a cut, a seek, or the start of a span, so no light carries over from other footage. */
  reset() {
    this.have = 0;
  }

  /** Run one raw frame through; the result is in this.canvas. */
  apply(src: CanvasImageSource) {
    const gl = this.gl;
    const cur = this.i,
      p1 = (this.i + 2) % 3,
      p2 = (this.i + 1) % 3;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[cur]);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      src as TexImageSource,
    );
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[p1]);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[p2]);
    gl.uniform1i(this.uniforms.uCur, 0);
    gl.uniform1i(this.uniforms.uP1, 1);
    gl.uniform1i(this.uniforms.uP2, 2);
    gl.uniform1i(this.uniforms.uHave, this.have);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.i = (this.i + 1) % 3;
    this.have = Math.min(2, this.have + 1);
  }
}

/* ------------------------------------------------------------- overlays */

/** Greedy word wrap at `maxWidth` in the current font; a word wider than the line stands alone; line breaks are kept. */
function wrapText(ctx: OffscreenCanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push("");
      continue;
    }
    let line = words[0];
    for (const word of words.slice(1)) {
      const next = `${line} ${word}`;
      if (ctx.measureText(next).width <= maxWidth) line = next;
      else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

/**
 * One title (text + optional subtitle) at its anchor, with its colour, font, size and optional backing box, wrapped
 * to the frame and placed inside the safe area when the project has one; `enter` is how far in its entrance is.
 */

function drawTitleBlock(
  ctx: OffscreenCanvasRenderingContext2D,
  w: number,
  h: number,
  title: Title,
  safe?: SafeArea | null,
  enter = 1,
  exit = 1,
  local = 0,
) {
  const family = fontFamilyCss(title.font);
  const px = Math.max(8, Math.round(h * title.size));
  const pad = w * 0.04;
  // The frame keeps its margin; inside the safe area (unless the title opts out) the platform's own clear is kept too.
  const s = title.safe === false ? null : safe;
  const inL = Math.max(pad, w * (s?.left ?? 0)),
    inR = Math.max(pad, w * (s?.right ?? 0)),
    inT = Math.max(pad, h * (s?.top ?? 0)),
    inB = Math.max(pad, h * (s?.bottom ?? 0));
  const style = (size: number, weight: number) => `${title.italic ? "italic " : ""}${weight} ${size}px ${family}`;
  const c = ctx as OffscreenCanvasRenderingContext2D & { letterSpacing?: string; filter?: string };
  if ("letterSpacing" in c) c.letterSpacing = `${title.letterSpacing}em`;
  const bp = px * title.padding,
    bw = px * title.borderWidth;
  const maxW = Math.max(px, w - inL - inR - bp * 2);
  // The text word by word, wrapped to the width: each word keeps its place, so it can have its own colour, its own
  // time (word-by-word captions) or its own pop; the subtitle is plain lines.
  const words = splitWords(title.text);
  const perWord = title.kind === "words" || !!title.wordAt?.length || title.enter === "wordPop" || title.enter === "typewriter";
  type Placed = { text: string; highlight: boolean; x: number; width: number; index: number };
  type Line = { words: Placed[]; plain?: string; width: number; size: number; weight: number; alpha: number; gapBefore: number };
  const lines: Line[] = [];
  ctx.font = style(px, title.weight);
  const space = ctx.measureText(" ").width;
  {
    let cur: Line = { words: [], width: 0, size: px, weight: title.weight, alpha: 1, gapBefore: 0 };
    words.forEach((wd, index) => {
      const width = ctx.measureText(wd.text).width;
      if (cur.words.length && cur.width + space + width > maxW) {
        lines.push(cur);
        cur = { words: [], width: 0, size: px, weight: title.weight, alpha: 1, gapBefore: px * 0.12 };
      }
      const x = cur.words.length ? cur.width + space : 0;
      cur.words.push({ ...wd, x, width, index });
      cur.width = x + width;
    });
    if (cur.words.length || !lines.length) lines.push(cur);
  }
  if (title.subtitle) {
    const size = Math.round(px * 0.5),
      weight = Math.max(300, title.weight - 200);
    ctx.font = style(size, weight);
    const first = lines.length;
    for (const text of wrapText(ctx, title.subtitle, maxW)) lines.push({ words: [], plain: text, width: ctx.measureText(text).width, size, weight, alpha: 0.85, gapBefore: lines.length === first ? px * 0.35 : size * 0.12 });
  }
  const blockW = Math.max(...lines.map((l) => l.width)),
    blockH = lines.reduce((a, l) => a + l.size + l.gapBefore, 0);
  const row = title.position[0],
    col = title.position[1];
  const x = col === "l" ? inL : col === "r" ? w - inR - blockW : inL + (w - inL - inR - blockW) / 2;
  const y = row === "t" ? inT : row === "b" ? h - inB - blockH : inT + (h - inT - inB - blockH) / 2;
  // The entrance over the fade-in and the exit over the fade-out: the block moves, scales or blurs as a whole.
  applyEntrance(ctx, title.enter, title.exit, enter, exit, x + blockW / 2, y + blockH / 2, w, h, px);
  const base = ctx.globalAlpha;
  if (title.background || bw > 0) {
    ctx.shadowColor = "transparent";
    ctx.beginPath();
    ctx.roundRect(x - bp, y - bp, blockW + bp * 2, blockH + bp * 2, px * title.radius);
    if (title.background) {
      ctx.fillStyle = title.background;
      ctx.fill();
    }
    if (bw > 0) {
      ctx.lineWidth = bw;
      ctx.strokeStyle = title.borderColor;
      ctx.stroke();
    }
  }
  // Text shadow styles.
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  if (title.shadow === "soft") {
    ctx.shadowColor = title.shadowColor;
    ctx.shadowBlur = px * 0.25;
    ctx.shadowOffsetY = px * 0.05;
  } else if (title.shadow === "hard") {
    ctx.shadowColor = title.shadowColor;
    ctx.shadowOffsetX = px * 0.06;
    ctx.shadowOffsetY = px * 0.06;
  }
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  const align = title.align === "auto" ? (col === "l" ? "left" : col === "r" ? "right" : "center") : title.align;
  ctx.lineJoin = "round";
  // Word by word: when each word is shown, the typewriter's count of letters, the highlight colour.
  const timed = title.kind === "words" || !!title.wordAt?.length;
  const times = timed ? wordTimes(title) : null;
  const totalChars = words.reduce((a, wd) => a + wd.text.length + 1, 0) - 1;
  const shownChars = Math.ceil(totalChars * enter);
  const highlight = title.highlight ?? "#ffd60a";
  const drawText = (text: string, tx: number, ty: number, size: number, color: string) => {
    if (title.shadow === "outline") {
      ctx.lineWidth = Math.max(1, size * 0.1);
      ctx.strokeStyle = title.shadowColor;
      ctx.strokeText(text, tx, ty);
    }
    ctx.fillStyle = color;
    ctx.fillText(text, tx, ty);
  };
  let cy = y;
  for (const l of lines) {
    cy += l.gapBefore;
    ctx.font = style(l.size, l.weight);
    const lineX = align === "left" ? x : align === "right" ? x + blockW - l.width : x + (blockW - l.width) / 2;
    if (l.plain !== undefined) {
      ctx.globalAlpha = base * l.alpha;
      drawText(l.plain, lineX, cy, l.size, title.color);
    } else {
      for (const wd of l.words) {
        let text = wd.text,
          alpha = 1,
          scale = 1;
        if (perWord) {
          if (title.enter === "typewriter") {
            const before = words.slice(0, wd.index).reduce((a, x) => a + x.text.length + 1, 0);
            const left = shownChars - before;
            if (left <= 0) continue;
            if (left < text.length) text = text.slice(0, left);
          } else if (title.enter === "wordPop" && !timed) {
            const at = wd.index / words.length,
              next = (wd.index + 1) / words.length;
            if (enter < at + 1e-9) continue;
            const p = Math.min(1, (enter - at) / Math.max(1e-6, next - at));
            alpha = p;
            scale = 0.85 + 0.15 * p;
          }
          if (times) {
            const t0 = times[wd.index] ?? 0;
            if (local < t0) continue;
            const p = Math.min(1, (local - t0) / 0.15);
            alpha = Math.min(alpha, p);
            scale = Math.min(scale, 0.85 + 0.15 * p);
          }
        }
        ctx.globalAlpha = base * l.alpha * alpha;
        const wx = lineX + wd.x;
        ctx.save();
        if (scale !== 1) {
          ctx.translate(wx + wd.width / 2, cy + l.size / 2);
          ctx.scale(scale, scale);
          ctx.translate(-(wx + wd.width / 2), -(cy + l.size / 2));
        }
        drawText(text, wx, cy, l.size, wd.highlight ? highlight : title.color);
        ctx.restore();
      }
    }
    cy += l.size;
  }
  if ("letterSpacing" in c) c.letterSpacing = "0px";
  if ("filter" in c) c.filter = "none";
  ctx.shadowColor = "transparent";
}

/** Titles, intro card, labels and watermark drawn with 2D canvas on top of the graded frame. */
export function drawOverlays(
  ctx: OffscreenCanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  project: Project,
  logo: ImageBitmap | null,
  labelArt?: LabelArtMap | null,
) {
  // The opening reveal sits over the first frames, before the titles so a title that starts early draws on top of it.
  if (project.opening && project.opening.duration > 0 && t >= 0 && t < project.opening.duration) {
    drawOpening(ctx, w, h, project.opening.kind, t / project.opening.duration, openingStart(project.opening.kind));
  }
  for (const title of project.titles) {
    const phase = overlayPhase(title, t);
    if (!phase) continue;
    const { local, enter: fadeIn, exit: fadeOut } = phase;
    const alpha = Math.min(fadeIn, fadeOut);
    ctx.save();
    if (title.kind === "intro") {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalAlpha = alpha;
    drawTitleBlock(ctx, w, h, title, project.safeArea, fadeIn, fadeOut, local);
    ctx.restore();
  }
  // Labels sit over the titles (a picture on an intro card shows), the watermark over everything.
  drawLabels(ctx, w, h, t, project, labelArt);
  if (logo && project.watermark.media) {
    const { corner, size, opacity, margin } = project.watermark;
    const lw = w * size,
      lh = (logo.height / logo.width) * lw,
      m = w * margin;
    const x = corner.endsWith("l") ? m : w - m - lw,
      y = corner.startsWith("t") ? m : h - m - lh;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.drawImage(logo, x, y, lw, lh);
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ audio */

export interface MixInput {
  project: Project;
  getFile: (mediaId: string) => Promise<File | null>;
  sampleRate: number;
}

/**
 * Mix original clip audio with the music lanes for a timeline range, in
 * fixed-size blocks. Returns interleaved stereo f32 blocks via the callback.
 */
/** Original sound follows a clip's speed between these; beyond them it is pitch-shifted noise, so it goes quiet. */
export const MIN_AUDIBLE_SPEED = 0.25,
  MAX_AUDIBLE_SPEED = 4;

export async function mixAudio(
  input: MixInput,
  from: number,
  to: number,
  onBlock: (samples: Float32Array, timestamp: number) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  const { project, getFile, sampleRate } = input;
  const block = 4096;
  const placed = placeClips(project.clips);
  // Open every source lazily and keep decoders alive across blocks.
  interface Opened {
    sink: AudioSampleSink;
    sampleRate: number;
    iter?: AsyncGenerator<AudioSample>;
    buf: Float32Array;
    bufStart: number;
  }
  const opened = new Map<string, Opened>();
  const open = async (mediaId: string): Promise<Opened | null> => {
    if (opened.has(mediaId)) return opened.get(mediaId)!;
    const f = await getFile(mediaId);
    if (!f) return null;
    const inp = new Input({ source: new BlobSource(f), formats: ALL_FORMATS });
    const track = await inp.getPrimaryAudioTrack();
    if (!track) return null;
    const o: Opened = {
      sink: new AudioSampleSink(track),
      sampleRate: track.sampleRate,
      buf: new Float32Array(0),
      bufStart: 0,
    };
    opened.set(mediaId, o);
    return o;
  };
  // Pull stereo samples for [t, t+n) from a source at source time; simple nearest-sample resampling.
  const pull = async (
    mediaId: string,
    sourceT: number,
    n: number,
  ): Promise<Float32Array> => {
    const o = await open(mediaId);
    const out = new Float32Array(n * 2);
    if (!o) return out;
    const needStart = sourceT,
      needEnd = sourceT + n / sampleRate;
    const bufEnd = o.bufStart + o.buf.length / 2 / o.sampleRate;
    // Backwards, or forwards past what is buffered by more than a second (the footage between two kept ranges):
    // seek rather than decode through the gap.
    if (!o.iter || needStart < o.bufStart || needStart > bufEnd + 1) {
      // Let the old generator release the sample it has decoded ahead before starting over.
      await o.iter?.return(undefined);
      o.iter = o.sink.samples(Math.max(0, needStart - 0.05));
      o.buf = new Float32Array(0);
      o.bufStart = needStart;
    }
    while (o.bufStart + o.buf.length / 2 / o.sampleRate < needEnd) {
      const { value, done } = await o.iter.next();
      if (done || !value) break;
      const frames = value.numberOfFrames,
        ch = value.numberOfChannels;
      const tmp = new Float32Array(frames * ch);
      value.copyTo(tmp, { format: "f32", planeIndex: 0 });
      const stereo = new Float32Array(frames * 2);
      for (let i = 0; i < frames; i++) {
        stereo[i * 2] = tmp[i * ch];
        stereo[i * 2 + 1] = ch > 1 ? tmp[i * ch + 1] : tmp[i * ch];
      }
      if (o.buf.length === 0) o.bufStart = value.timestamp;
      const merged = new Float32Array(o.buf.length + stereo.length);
      merged.set(o.buf);
      merged.set(stereo, o.buf.length);
      o.buf = merged;
      value.close();
      // Trim what we have already passed.
      const keepFrom = Math.max(
        0,
        Math.floor((needStart - 0.5 - o.bufStart) * o.sampleRate),
      );
      if (keepFrom > 0) {
        o.buf = o.buf.slice(keepFrom * 2);
        o.bufStart += keepFrom / o.sampleRate;
      }
    }
    for (let i = 0; i < n; i++) {
      const st = sourceT + i / sampleRate;
      const idx = Math.round((st - o.bufStart) * o.sampleRate);
      if (idx >= 0 && idx * 2 + 1 < o.buf.length) {
        out[i * 2] = o.buf[idx * 2];
        out[i * 2 + 1] = o.buf[idx * 2 + 1];
      }
    }
    return out;
  };
  try {
    for (let t = from; t < to; t += block / sampleRate) {
      if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      const n = Math.min(block, Math.round((to - t) * sampleRate));
      const mix = new Float32Array(n * 2);
      // Original audio from whichever clip is under this block.
      const here = placed.find((c) => t >= c.start && t < c.end);
      const hereSpeed = here ? clipSpeed(here) : 1;
      if (
        here &&
        !here.muted &&
        project.media[here.media]?.hasAudio &&
        hereSpeed >= MIN_AUDIBLE_SPEED &&
        hereSpeed <= MAX_AUDIBLE_SPEED
      ) {
        // The clip's gain, or a sound region's level for the camera; a ramp changes across the block, so it is read at both ends.
        const g0 = cameraGainAt(project.regions, here, t), g1 = cameraGainAt(project.regions, here, t + n / sampleRate);
        const gainAt = (i: number) => (g1 === g0 ? g0 : g0 + ((g1 - g0) * i) / n);
        if (hereSpeed === 1) {
          const s = await pull(here.media, sourceTimeAt(here, t), n);
          for (let i = 0; i < n; i++) {
            const g = gainAt(i);
            mix[i * 2] += s[i * 2] * g;
            mix[i * 2 + 1] += s[i * 2 + 1] * g;
          }
        } else {
          // Sped-up or slowed footage: read the matching stretch of source audio and resample it to this block (pitch follows).
          const srcN = Math.ceil(n * hereSpeed) + 1;
          const s = await pull(here.media, sourceTimeAt(here, t), srcN);
          for (let i = 0; i < n; i++) {
            const g = gainAt(i);
            const x = i * hereSpeed,
              j = Math.min(srcN - 2, Math.floor(x)),
              f = x - j;
            mix[i * 2] += (s[j * 2] * (1 - f) + s[(j + 1) * 2] * f) * g;
            mix[i * 2 + 1] +=
              (s[j * 2 + 1] * (1 - f) + s[(j + 1) * 2 + 1] * f) * g;
          }
        }
      }
      for (const m of project.music) {
        if (
          m.muted ||
          t + n / sampleRate < m.start ||
          t > m.start + (m.out - m.in)
        )
          continue;
        const s = await pull(m.media, m.in + (t - m.start), n);
        for (let i = 0; i < n; i++) {
          const at = t + i / sampleRate;
          const g = musicGainAt(m, project.music, at, to) * regionMusicGain(project.regions, m, at);
          mix[i * 2] += s[i * 2] * g;
          mix[i * 2 + 1] += s[i * 2 + 1] * g;
        }
      }
      // The limiter: nothing under −1.4 dBFS is touched, anything above is eased into the last stretch below full scale.
      for (let i = 0; i < mix.length; i++) mix[i] = softLimit(mix[i]);
      await onBlock(mix, t);
    }
  } finally {
    // Every decoder's generator holds a sample decoded ahead; returning it closes that sample instead of leaking it.
    for (const o of opened.values())
      await o.iter?.return(undefined).catch(() => undefined);
  }
}

/* --------------------------------------------------------------- keyframes */

/** The type of the first picture NAL unit in a length-prefixed sample: HEVC 19/20 = IDR, 21 = CRA; H.264 5 = IDR. */
function firstVclNalType(codec: string | null, data: Uint8Array, lengthSize: number): number | null {
  let p = 0;
  while (p + lengthSize < data.length) {
    let len = 0;
    for (let i = 0; i < lengthSize; i++) len = len * 256 + data[p + i];
    const at = p + lengthSize;
    if (len <= 0 || at + len > data.length) return null;
    if (codec === "hevc") {
      const type = (data[at] >> 1) & 0x3f;
      if (type < 32) return type;
    } else if (codec === "avc") {
      const type = data[at] & 0x1f;
      if (type >= 1 && type <= 5) return type;
    } else return null;
    p = at + len;
  }
  return null;
}

/**
 * Where a recording's keyframes fall (presentation seconds), read from its index without touching the picture
 * data, except the first keyframe, whose bytes say whether the groups are closed (an IDR frame, which a decoder
 * can start on) — an open group (CRA) cannot be copied whole, so such a recording is re-encoded instead and the
 * note says why. A few thousand index lookups for a 3-hour file.
 */
export async function probeKeyframes(file: File, signal?: AbortSignal): Promise<{ times: number[]; note?: string }> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return { times: [], note: "no picture track" };
    const sink = new EncodedPacketSink(track);
    const first = await sink.getFirstKeyPacket({ verifyKeyPackets: true });
    if (!first) return { times: [], note: "the index lists no keyframes" };
    const config = await track.getDecoderConfig();
    const desc = config?.description ? new Uint8Array(config.description as ArrayBuffer) : null;
    const lengthSize = track.codec === "hevc" ? (desc && desc.length > 21 ? (desc[21] & 3) + 1 : 4) : track.codec === "avc" ? (desc && desc.length > 4 ? (desc[4] & 3) + 1 : 4) : 4;
    const nal = firstVclNalType(track.codec, first.data, lengthSize);
    if (track.codec === "hevc" && nal === 21) return { times: [], note: "open keyframe groups (CRA frames), which cannot be copied whole" };
    if (track.codec === "avc" && nal !== null && nal !== 5) return { times: [], note: "keyframes that are not IDR frames, which cannot be copied whole" };
    if (track.codec !== "hevc" && track.codec !== "avc") return { times: [], note: `${track.codec ?? "this codec"} is not copied as is` };
    const times = [first.timestamp];
    let p = first;
    for (;;) {
      if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      const next = await sink.getNextKeyPacket(p, { metadataOnly: true });
      if (!next) break;
      if (next.timestamp > p.timestamp) times.push(next.timestamp);
      p = next;
      if (times.length > 400_000) return { times: [], note: "more keyframes than a recording is expected to have" };
    }
    return { times };
  } finally {
    input.dispose?.();
  }
}

/* ------------------------------------------------------------------ export */

/** Something worth a line in the export's log: a part written, a stretch skipped, the join starting. */
export interface ExportEvent {
  at: number;
  kind: "part" | "skip" | "join" | "retry";
  text: string;
}
export interface ExportOptions {
  project: Project;
  getFile: (mediaId: string) => Promise<File | null>;
  logo: ImageBitmap | null;
  /** The labels' pictures, loaded (see label-art.ts); a label without one is left out. */
  labelArt?: LabelArtMap | null;
  writable: WritableStream<StreamTargetChunk>;
  onProgress?: (p: ExportProgress) => void;
  /** Awaited between frames and audio blocks: return a promise while paused, nothing otherwise. */
  whilePaused?: () => Promise<void> | void;
  /** A write failed, most likely because the disk is full: resolve once the user has made room and the chunk is retried. */
  /** The drive refused a write for lack of room: the output being written is lost and the export stops at the last finished part once this returns. */
  onWriteBlocked?: (stop: SpaceStop) => Promise<void>;
  /** Speeds from an earlier export on this machine, to estimate from before anything is measured. */
  priors?: SpeedPriors;
  signal?: AbortSignal;
  /** Called with every video frame's timeline time as it is handed to the encoder (tests check they only go forward). */
  onFrame?: (timelineT: number) => void;
  /** The frame just composed, a few times a second at most, for a live view: the engine's own canvas and the frame's timeline time. */
  onPreview?: (frame: OffscreenCanvas, timelineT: number) => void;
  /** Lines for a log of what happened along the way. */
  onEvent?: (event: ExportEvent) => void;
  /**
   * Resumable export: finished stretches of video go to numbered part files (one every `seconds` of timeline,
   * 180 by default, and whatever was done when the export stops) and into the manifest; the file is joined from
   * the parts at the end. A manifest with parts in it continues from where they end.
   */
  parts?: {
    store: PartStore;
    manifest: ExportManifest;
    seconds?: number;
    /** The join beginning, then each part as it goes in, then done. */
    onJoin?: (info: JoinInfo) => void;
    /** Tests only: force the join mode, and fail the join after this many parts. */
    testJoinMode?: "keep" | "remove";
    testFailJoinAfter?: number;
  };
  /**
   * A frame failed. Answer "skip" to leave that stretch out and carry on (the export waits for the answer), or
   * "stop" to end with what is done. Without this, the error ends the export.
   */
  onFault?: (fault: ExportFault) => Promise<"skip" | "stop">;
  /**
   * Tests only: the decoder "fails" (a Decoding error, as Chrome's reports it) on every frame of the named recording
   * (any, when unnamed) between the two source times, the first `times` times (every time, when unset); with
   * `hardwareOnly` a software decoder gets through.
   */
  testFailDecode?: { media?: string; from: number; to?: number; times?: number; hardwareOnly?: boolean };
}

/** A finished part of a resumable export: a video-only MP4 covering [start, end) of the export's time. */
export interface ExportPart {
  file: string;
  start: number;
  end: number;
  frames: number;
  /** Already copied into a file that was not finished, and removed to make room: the stretch is exported again. */
  consumed?: boolean;
  /** "copy": the recording's own packets, as they are; otherwise (or absent) frames the encoder made. */
  kind?: "copy" | "encode";
}

export interface ExportManifest {
  version: 1;
  /** A hash of everything that shapes the file; a changed project cannot continue these parts. */
  fingerprint: string;
  /** The output file's name. */
  name: string;
  /** Length of the export in seconds. */
  total: number;
  parts: ExportPart[];
  /** Stretches of the export's time left out on the user's say-so after a frame failed. */
  skipped: { from: number; to: number; message: string }[];
  /** Number of the next part file, so names stay unique across runs. */
  nextPart?: number;
  updatedAt: number;
}

export interface JoinInfo {
  /** "remove": each part is removed as soon as it is in the file, so the file needs the room of one part at a time; "keep": the parts stay until the file is finished (under 8 GB). */
  mode: "keep" | "remove";
  /** Bytes in the parts and the largest of them, and the room the join wants on the drive. */
  bytes: number;
  largest: number;
  need: number;
  parts: number;
  /** The part going in (1-based) and the bytes of parts already in the file. */
  at: number;
  copied: number;
  done?: boolean;
}

/** Where a resumable export keeps its parts and manifest. */
export interface PartStore {
  createWritable(file: string): Promise<WritableStream<StreamTargetChunk>>;
  file(file: string): Promise<File | null>;
  remove(file: string): Promise<void>;
  save(manifest: ExportManifest): Promise<void>;
}

export interface ExportFault {
  /** Timeline time of the frame that failed. */
  timelineT: number;
  /** Where in the footage it is. */
  sourceT: number;
  clipName: string;
  message: string;
  /** How many frames have failed in this export, this one included. */
  count: number;
  /** Seconds of timeline that "skip" leaves out: one frame, or up to the next keyframe when the decoder failed. */
  stretch: number;
}

/** A part file every so often, so a crash costs minutes, not hours. */
export const PART_SECONDS = 180;
const MAX_FAULTS = 300;

/** The spans from `from` on, the first one cut to start there. */
function trimSpans(list: ExportSpan[], from: number): ExportSpan[] {
  return list.flatMap((s) => {
    const s0 = Math.max(s.start, from);
    if (s.end - s0 <= 1e-6) return [];
    return s0 === s.start ? [s] : [{ ...s, sourceIn: s.sourceIn + (s0 - s.start) * (s.speed || 1), start: s0 }];
  });
}

const PRESET_LATENCY: Record<
  Project["export"]["preset"],
  "quality" | "realtime"
> = { quality: "quality", balanced: "quality", fast: "realtime" };

/**
 * Export the timeline. Copy spans forward encoded packets untouched (from
 * the previous keyframe, re-encoding the lead-in frames); encode spans
 * decode, grade on the GPU, draw overlays and re-encode. Audio is mixed and
 * encoded separately. One continuous output file streams to `writable`.
 */
/**
 * Frames of the clip on the other side of a transition, decoded sequentially
 * and held at the last decoded frame when the footage runs out (no handles).
 */
class NeighbourFrames {
  private key = "";
  private iter: AsyncIterator<VideoSample> | null = null;
  private current: VideoSample | null = null;
  private pending: VideoSample | null = null;
  private done = false;
  constructor(private openInput: (mediaId: string) => Promise<Input>) {}

  async frameAt(
    clip: PlacedClip,
    window: TransitionWindow,
    sourceT: number,
  ): Promise<VideoSample | null> {
    const key = `${clip.id}@${window.cut}`;
    if (key !== this.key) {
      await this.reset();
      this.key = key;
      const track = await (
        await this.openInput(clip.media)
      ).getPrimaryVideoTrack();
      if (!track) return null;
      // Starts a touch early, so a side whose footage ends where the window starts still has a last frame to hold.
      const from = Math.max(0, sourceTimeAt(clip, window.start) - 0.25),
        to = sourceTimeAt(clip, window.end) + 0.5;
      this.iter = new VideoSampleSink(track)
        .samples(from, to)
        [Symbol.asyncIterator]();
    }
    while (this.iter && !this.done) {
      if (!this.pending) {
        const r = await this.iter.next();
        if (r.done) {
          this.done = true;
          break;
        }
        this.pending = r.value;
      }
      if (!this.current || this.pending.timestamp <= sourceT + 1e-4) {
        this.current?.close();
        this.current = this.pending;
        this.pending = null;
      } else break;
    }
    return this.current;
  }

  async reset() {
    this.current?.close();
    this.pending?.close();
    await this.iter?.return?.();
    this.current = this.pending = null;
    this.iter = null;
    this.done = false;
  }
}

export interface ExportResult {
  bytesWritten: number;
  seconds: number;
  activeMs: number;
  pausedMs: number;
  /** Every step with its actual time, and the speeds measured, to seed the next export's estimates. */
  steps: StepProgress[];
  measured: SpeedPriors;
  /** Stretches left out after frames failed (resumable exports remember them across runs). */
  skipped: ExportManifest["skipped"];
  /** Part files joined into the file (0 for a single-file export). */
  parts: number;
  /** Where this run started in the export's time (0 unless it continued earlier parts). */
  resumedFrom: number;
  join?: JoinInfo;
  /** Seconds of picture copied from the recordings as they are in this run (the rest was encoded). */
  copiedSeconds: number;
  /** Codec configurations in the file's picture track: 1, or 2 when copied footage sits beside re-encoded bridges. */
  descriptions: number;
}

/** The spans inside [from, to), cut to fit. */
function trimSpansTo(list: ExportSpan[], from: number, to: number): ExportSpan[] {
  return trimSpans(list, from).flatMap((s) => {
    const e0 = Math.min(s.end, to);
    if (e0 - s.start <= 1e-6) return [];
    return e0 === s.end ? [s] : [{ ...s, sourceOut: s.sourceOut - (s.end - e0) * (s.speed || 1), end: e0 }];
  });
}

export async function exportProject(
  opts: ExportOptions,
): Promise<ExportResult> {
  // A 250 ms pulse keeps the panel's clocks moving through the stages that report nothing of their own.
  const pulse: { emit: (() => void) | null } = { emit: null };
  const ticker = setInterval(() => pulse.emit?.(), 250);
  try {
    return await exportWithPulse(opts, pulse);
  } finally {
    clearInterval(ticker);
  }
}

async function exportWithPulse(
  opts: ExportOptions,
  pulse: { emit: (() => void) | null },
): Promise<ExportResult> {
  const { project, getFile, logo, labelArt, signal } = opts;
  const first = project.media[project.clips[0]?.media ?? ""];
  if (!first?.width || !first.height)
    throw new Error("Add at least one video clip.");
  const { width: outW, height: outH } = outputSize(first.width, first.height, project.export);
  const fps = first.fps || 30;
  const codec: VideoCodec = project.export.codec;
  const bitrate = project.export.bitrateMbps * 1e6;
  const spansAll = planExport(project);
  const total = spansAll.reduce((a, s) => a + (s.end - s.start), 0);
  // A partial export starts its file at zero: timeline times shift back by the range start.
  const offset = exportRange(project)?.from ?? 0;
  const parts = opts.parts ?? null;
  const manifest = parts?.manifest ?? null;
  const partSeconds = parts?.seconds ?? PART_SECONDS;
  // Continuing earlier parts: this run covers the gaps between them — normally just the tail after the last part, but
  // also any stretch whose part was consumed by a join that did not finish.
  if (manifest) manifest.parts = manifest.parts.filter((p) => !p.consumed).sort((a, b) => a.start - b.start);
  const gaps: { from: number; to: number; before: number }[] = [];
  {
    let pos = 0, before = 0;
    for (const p of manifest?.parts ?? []) {
      if (p.start > pos + 1e-3) {
        gaps.push({ from: pos, to: p.start, before });
        before += p.start - pos;
      }
      pos = Math.max(pos, p.end);
    }
    if (total - pos > 1e-3) gaps.push({ from: pos, to: total, before });
  }
  const resumeFrom = gaps.length && gaps[0].from === 0 && gaps.length === 1 ? 0 : (manifest?.parts.length ? Math.max(...manifest.parts.map((p) => p.end)) : 0);
  const spans = gaps.flatMap((g) => trimSpansTo(spansAll, offset + g.from, offset + g.to));
  const remaining = gaps.reduce((a, g) => a + (g.to - g.from), 0);
  /** Work finished before export time t, for the progress bar: the gaps before it plus the way into its own. */
  const progressAt = (t: number) => {
    const g = gaps.find((x) => t < x.to + 1e-6) ?? gaps[gaps.length - 1];
    return g ? g.before + Math.max(0, Math.min(t, g.to) - g.from) : 0;
  };
  const needsFileLut = project.clips.some((c) => isFileLutKind(c.grade.lut));
  const lutsToLoad = [
    needsFileLut ? "DJI's conversion file" : "",
    project.customLut && project.clips.some((c) => c.grade.lut === "custom")
      ? `the custom .cube (${project.customLut.name})`
      : "",
  ].filter(Boolean);
  const steps = planSteps({
    spans,
    clipName: (id) =>
      project.media[project.clips.find((c) => c.id === id)?.media ?? ""]
        ?.name ?? id,
    lutsToLoad,
    audio: {
      clips: project.clips.filter((c) => !c.muted && c.gainDb > -60).length,
      music: project.music.filter((m) => !m.muted).length,
      bitrateKbps: project.export.audioBitrateKbps,
    },
    output: {
      codec,
      width: outW,
      height: outH,
      preset: project.export.preset,
      bitrateMbps: project.export.bitrateMbps,
    },
    parts: parts ? (manifest?.parts.length ?? 0) + Math.max(1, Math.ceil(remaining / partSeconds)) : undefined,
  });
  const tracker = new ProgressTracker(
    () => performance.now(),
    steps,
    remaining,
    Math.round(remaining * fps),
    opts.priors,
    defaultSpeeds(first.width * first.height, outW * outH),
    Date.now(),
    ((bitrate + project.export.audioBitrateKbps * 1000) / 8) * remaining,
  );
  let lastEmit = 0;
  const emit = (force = false) => {
    const now = performance.now();
    if (!force && now - lastEmit < 100) return;
    lastEmit = now;
    opts.onProgress?.(tracker.snapshot());
  };
  // Steps without inner progress (prepare, closing the file) still get a ticking clock.
  pulse.emit = () => emit();
  // A pause is whatever time whilePaused() keeps us waiting.
  const pauseGate = async () => {
    const p = opts.whilePaused?.();
    if (!p) return;
    tracker.pause();
    emit(true);
    await p;
    tracker.resume();
    emit(true);
  };
  tracker.beginStep("prepare");
  emit(true);
  if (!(await canEncodeVideo(codec, { width: outW, height: outH, bitrate })))
    throw new Error(
      `This browser can't encode ${codec.toUpperCase()} at ${outW}×${outH}. Try the other codec or a lower resolution.`,
    );
  // Count what reaches a file: every chunk passes through here on its way to the folder. The tracker sees every
  // byte (parts included, for its rates); the result reports the file's own.
  let fileBytes = 0;
  // Room a part wants while it is written, and the join under way once it begins, for a refused write to name.
  const partRoom = parts ? partNeed(project.export.bitrateMbps, partSeconds) : null;
  let joinInfo: JoinInfo | undefined;
  // While the file is being finalized its index goes out: the media-kind atom in it gets the integer type ffmpeg
  // writes, and a picture carrying more than one codec configuration gets an index that says which frames use which.
  const finalizing = { on: false };
  const descriptionPatch = new DescriptionPatch();
  const countedStream = (target: WritableStream<StreamTargetChunk>, isFinal: boolean) => {
    const fileWriter = target.getWriter();
    const put = async (chunk: StreamTargetChunk) => {
      tracker.addBytes(chunk.data.byteLength);
      if (isFinal) fileBytes += chunk.data.byteLength;
      if (isFinal && finalizing.on) patchKindType(chunk.data);
      emit();
      try {
        await fileWriter.write(chunk);
      } catch (e) {
        if (!isSpaceError(e)) throw e;
        // A writable that has refused a write rejects every later one with the same stored error, so there is no
        // retrying it: say where it was and what room that step wants, then stop at the last finished part.
        const stop = spaceStop(e, isFinal ? (parts ? "join" : "file") : "part", isFinal ? (joinInfo?.need ?? null) : partRoom, isFinal && joinInfo ? { mode: joinInfo.mode, parts: joinInfo.parts, bytes: joinInfo.bytes } : undefined);
        await opts.onWriteBlocked?.(stop);
        throw stop;
      }
    };
    return new WritableStream<StreamTargetChunk>({
      write: async (raw) => {
        for (const chunk of isFinal && finalizing.on ? descriptionPatch.take(raw) : [raw]) await put(chunk);
      },
      close: async () => {
        // The tail of the file, held back for the index rewrite, goes out now that the writer has said where the
        // index begins; then everything is written, and from here the browser reads the file back to check it
        // before moving it into place.
        if (isFinal) for (const chunk of descriptionPatch.release()) await put(chunk);
        if (isFinal) {
          tracker.beginClose();
          emit(true);
        }
        await fileWriter.close();
      },
      abort: (r) => fileWriter.abort(r),
    });
  };
  const placedAll = placeClips(project.clips);
  const rzoom = resolveZooms(project.zooms, placedAll);
  const windows = transitionWindows(placedAll, project.media);
  const neighbour = new NeighbourFrames((id) => openInput(id));
  let tmpA: OffscreenCanvas | null = null,
    tmpB: OffscreenCanvas | null = null,
    scratch: OffscreenCanvas | null = null;
  let fxScratch: { a: OffscreenCanvas; b: OffscreenCanvas } | null = null;
  // Intro scenes draw through the style's look; the clip on the other side of a transition gets the same treatment.
  const gradeFor = (c: Clip, timelineT: number) => {
    const f = c.introRole ? introFrameAt(project, placedAll, timelineT) : null;
    return f ? styledGrade(c.grade, f.style) : c.grade;
  };
  const canvas = new OffscreenCanvas(outW, outH);
  const ctx2d = canvas.getContext("2d")!;
  const grader = new FrameComposer(outW, outH, project.export.frame, project.layout);
  const steadyFrames = STEADY_FRAMES[project.export.steadyLights ?? "off"];
  const steady = steadyFrames ? new Steadier(outW, outH, steadyFrames) : null;
  if (project.customLut) {
    try {
      grader.setCustomLut(parseCube(project.customLut.cube));
    } catch {
      /* unreadable .cube: those clips export unconverted, as the preview showed */
    }
  }
  if (needsFileLut) {
    const base = await fetchOfficialLut();
    for (const kind of FILE_LUT_KINDS) grader.provideLut(kind, deriveLut(base, kind));
  }
  const encoderConfig = {
    codec,
    bitrate,
    keyFrameInterval: 2,
    latencyMode: PRESET_LATENCY[project.export.preset],
    hardwareAcceleration: "prefer-hardware" as const,
  };
  const sampleRate = 48000;
  const tags = exportTags(project, `Bench video editor ${pkg.version}`);
  const newAudioSource = () =>
    new AudioSampleSource({
      codec: "aac",
      bitrate: project.export.audioBitrateKbps * 1000,
    });
  // Single file: one output with the video and the audio. Parts: a video-only output per part, joined at the end.
  let output: Output | null = null;
  let videoSource: CanvasSource | null = null;
  let audioSource: AudioSampleSource | null = null;
  if (!parts) {
    output = new Output({
      format: new Mp4OutputFormat({ fastStart: false }),
      target: new StreamTarget(countedStream(opts.writable, true), { chunked: true }),
    });
    videoSource = new CanvasSource(canvas, encoderConfig);
    output.addVideoTrack(videoSource, { frameRate: fps });
    audioSource = newAudioSource();
    output.addAudioTrack(audioSource);
    output.setMetadataTags(tags);
    await output.start();
  }
  tracker.endStep();
  emit(true);
  const inputs = new Map<string, Input>();
  const openInput = async (mediaId: string) => {
    if (inputs.has(mediaId)) return inputs.get(mediaId)!;
    const f = await getFile(mediaId);
    if (!f)
      throw new Error(
        `Missing file for ${project.media[mediaId]?.name ?? mediaId}.`,
      );
    const inp = new Input({ source: new BlobSource(f), formats: ALL_FORMATS });
    inputs.set(mediaId, inp);
    return inp;
  };

  // Parts: the one being written now (export time, not timeline time). An encode part takes frames off the canvas
  // through the encoder; a copy part takes one recording's own packets, and never mixes two configurations.
  interface Segment {
    file: string;
    start: number;
    end: number;
    frames: number;
    kind: "encode" | "copy";
    output: Output;
    source: CanvasSource | null;
    packets: EncodedVideoPacketSource | null;
    configKey: string | null;
  }
  let segment: Segment | null = null;
  const partError = (message: string) => Object.assign(new Error(message), { name: "PartError" });
  const discardSegment = async (seg: Segment) => {
    try {
      await seg.output.cancel();
    } catch {
      /* already failed */
    }
    await parts!.store.remove(seg.file).catch(() => undefined);
  };
  const openSegment = async (startT: number, kind: Segment["kind"] = "encode", configKey: string | null = null) => {
    const n = manifest!.nextPart ?? manifest!.parts.length + 1;
    manifest!.nextPart = n + 1;
    const file = `part-${String(n).padStart(4, "0")}.mp4`;
    const writable = await parts!.store.createWritable(file);
    const seg: Segment = {
      file,
      start: startT,
      end: startT,
      frames: 0,
      kind,
      output: new Output({
        format: new Mp4OutputFormat({ fastStart: false }),
        target: new StreamTarget(countedStream(writable, false), { chunked: true }),
      }),
      source: kind === "encode" ? new CanvasSource(canvas, encoderConfig) : null,
      packets: kind === "copy" ? new EncodedVideoPacketSource(codec) : null,
      configKey,
    };
    seg.output.addVideoTrack((seg.source ?? seg.packets)!, { frameRate: fps });
    await seg.output.start();
    segment = seg;
  };
  // The manifest is written by one hand at a time: parts can finish while another is being saved.
  let saveChain: Promise<void> = Promise.resolve();
  const saveManifest = () => (saveChain = saveChain.then(() => parts!.store.save(manifest!)));
  /** Finishes a part so it counts as done; false when it could not be finished (then it is discarded). */
  const finishSegment = async (seg: Segment): Promise<boolean> => {
    if (!seg.frames) {
      await discardSegment(seg);
      return true;
    }
    try {
      seg.source?.close();
      seg.packets?.close();
      await seg.output.finalize();
    } catch (e) {
      console.warn(`Part ${seg.file} could not be finished and is discarded:`, e);
      if (isSpaceError(e)) closeFailure ??= spaceStop(e, "part", partRoom);
      await discardSegment(seg);
      return false;
    }
    manifest!.parts.push({ file: seg.file, start: seg.start, end: seg.end, frames: seg.frames, kind: seg.kind });
    manifest!.parts.sort((a, b) => a.start - b.start);
    manifest!.updatedAt = Date.now();
    runCursor = Math.max(runCursor, seg.end);
    await saveManifest();
    opts.onEvent?.({ at: Date.now(), kind: "part", text: `Part ${manifest!.parts.length} ${seg.kind === "copy" ? "copied" : "written"} — ${fmtMs(seg.start)} → ${fmtMs(seg.end)}, ${seg.frames.toLocaleString()} frames${seg.kind === "copy" ? " taken from the recording as they are" : ""}, safe if the export stops` });
    return true;
  };
  /** Finishes the open part now (used when the export stops or ends). */
  const closeSegment = async (): Promise<boolean> => {
    const seg = segment;
    if (!seg) return true;
    segment = null;
    return finishSegment(seg);
  };
  // Finishing a part means flushing its encoder, writing its index and closing its file, which the browser then
  // reads back to check — seconds per part. That happens in the background while the next part is encoded; a
  // failure there stops the export at the next frame, and everything is settled before the join and on any exit.
  const pendingCloses = new Set<Promise<void>>();
  let closeFailure: Error | null = null;
  const closeSegmentLater = () => {
    const seg = segment;
    segment = null;
    if (!seg) return;
    const p: Promise<void> = finishSegment(seg)
      .then((ok) => {
        if (!ok) closeFailure ??= partError(`Part ${seg.file} could not be written to the parts folder.`);
      })
      .catch((e) => {
        closeFailure ??= e instanceof Error ? e : new Error(String(e));
      })
      .finally(() => pendingCloses.delete(p));
    pendingCloses.add(p);
  };
  const settleCloses = async () => {
    await Promise.all([...pendingCloses]);
    if (closeFailure) {
      const e = closeFailure;
      closeFailure = null;
      throw e;
    }
  };
  /** Export time this run has finished work up to (the end of the last part it closed). */
  let runCursor = gaps[0]?.from ?? 0;
  const doneUntil = () => runCursor;
  /** The open part goes off to be finished in the background; two finishing at once is plenty, a third waits. */
  const rotateSegment = async () => {
    if (!segment) return;
    closeSegmentLater();
    if (pendingCloses.size > 2) await settleCloses();
  };

  // The timeline time of the last frame handed to an encoder: frames must only ever go forward, whatever the spans
  // and the footage's frame grid do, or the file would carry a frame before its predecessor (and the muxer refuses
  // one that lands on a keyframe).
  let lastFrameT = -Infinity;
  // Every output frame sits on the export's frame grid: tick k shows at offset + k / fps. The muxer rounds each
  // timestamp to its own ticks, so two frames closer together than one tick would share a timestamp — a zero-length
  // sample that YouTube's processing never gets past. Frames are gated on their grid tick, not their time in seconds:
  // strictly one per tick, the first at 0 (so no edit list), and no sub-frame slivers at the cuts.
  let lastTick = -1;
  let previewAt = 0;
  const tickOf = (timelineT: number) => Math.round((timelineT - offset) * fps);
  const gridTime = (tick: number) => offset + tick / fps;
  const addFrame = async (tick: number) => {
    const t = tick / fps;
    const duration = 1 / fps;
    if (parts) {
      if (closeFailure) await settleCloses();
      if (!segment || segment.kind !== "encode" || t - segment.start >= partSeconds) {
        await rotateSegment();
        await openSegment(t, "encode");
      }
      const seg = segment!;
      await seg.source!.add(t - seg.start, duration);
      seg.frames++;
      seg.end = t + duration;
    } else await videoSource!.add(t, duration);
    lastTick = tick;
    lastFrameT = gridTime(tick);
    tracker.frame(progressAt(t));
    emit();
    opts.onFrame?.(lastFrameT);
    if (opts.onPreview && performance.now() - previewAt > 400) {
      previewAt = performance.now();
      opts.onPreview(canvas, lastFrameT);
    }
  };

  // Stretches left out after a frame failed and the user chose to go on (export time).
  const skips: ExportManifest["skipped"] = mergeSkips(manifest?.skipped ?? []);
  if (manifest) manifest.skipped = skips;
  const isSkipped = (t: number) => skips.some((k) => t >= k.from - 1e-6 && t < k.to - 1e-6);
  let current: { span: ExportSpan; track: InputVideoTrack; clipName: string; frameDur: number } | null = null;
  /** Export time of the frame being composed or encoded right now, when one is. */
  let pendingT: number | null = null;
  /** The span being decoded, read through a call: it is assigned inside closures, so the catch below must not narrow it. */
  const currentNow = () => current;
  /** A stretch (export time) of one recording to decode in software, after its hardware decoder failed there twice. */
  let softStretch: { mediaId: string; from: number; to: number } | null = null;
  const testFail = opts.testFailDecode ?? null;
  let testFailHits = 0;

  // The codec configuration of each recording whose packets are copied, with a key so a part never mixes two.
  const configs = new Map<string, { config: VideoDecoderConfig; key: string }>();
  const configOf = async (mediaId: string, track: InputVideoTrack) => {
    let c = configs.get(mediaId);
    if (!c) {
      const config = await track.getDecoderConfig();
      if (!config) throw new Error(`${project.media[mediaId]?.name ?? mediaId}: the recording's codec configuration could not be read, so its packets cannot be copied as they are.`);
      const desc = config.description ? new Uint8Array(config.description as ArrayBuffer) : new Uint8Array(0);
      let h = 0x811c9dc5;
      for (const b of desc) h = Math.imul(h ^ b, 0x01000193) >>> 0;
      c = { config, key: `${config.codec}|${config.codedWidth}x${config.codedHeight}|${desc.length}|${h.toString(16)}` };
      configs.set(mediaId, c);
    }
    return c;
  };
  let copiedSeconds = 0;
  /**
   * A copy span: the recording's packets forwarded into copy parts as they are — no decoding, no encoding — from
   * the keyframe at the span's start up to the one at its end, placed on the export's frame grid. A copy part
   * holds one recording's configuration and starts a successor on a keyframe once it has run its length.
   */
  const copySpan = async (span: ExportSpan, track: InputVideoTrack, clip: Clip, media: MediaRef | undefined) => {
    const clipName = media?.name ?? clip.media;
    const tol = keyTolerance(media?.fps || fps);
    const { config, key: configKey } = await configOf(clip.media, track);
    const psink = new EncodedPacketSink(track);
    const first = await psink.getKeyPacket(span.sourceIn + tol, { verifyKeyPackets: true });
    if (!first || Math.abs(first.timestamp - span.sourceIn) > tol) throw new Error(`${clipName}: no keyframe at ${fmtMs(span.sourceIn)} in the recording, where the plan expected one. Remove the recording and add it again so its keyframes are read afresh, or turn smart copy off.`);
    // The first copied frame lands on the grid tick of the span's start, after every frame already written.
    const baseTick = Math.max(tickOf(span.start), lastTick + 1);
    const base = baseTick / fps - first.timestamp;
    for await (const packet of psink.packets(first)) {
      if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      await pauseGate();
      if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      if (closeFailure) await settleCloses();
      const isKey = packet.type === "key";
      if (isKey && packet !== first && packet.timestamp >= span.sourceOut - tol) break;
      if (packet.timestamp >= span.sourceOut + tol) throw new Error(`${clipName}: a frame at ${fmtMs(packet.timestamp)} belongs to the keyframe group before it, so the recording's groups are not closed and it cannot be copied as is. Turn smart copy off for this export.`);
      const t = base + packet.timestamp;
      if (!segment || segment.kind !== "copy" || segment.configKey !== configKey || (isKey && t - segment.start >= partSeconds)) {
        if (!isKey) throw new Error(`${clipName}: a new part could not start on a keyframe at ${fmtMs(packet.timestamp)}.`);
        await rotateSegment();
        await openSegment(t, "copy", configKey);
      }
      const seg = segment!;
      await seg.packets!.add(packet.clone({ timestamp: t - seg.start }), seg.frames === 0 ? { decoderConfig: config } : undefined);
      seg.frames++;
      seg.end = Math.max(seg.end, t + (packet.duration || 1 / fps));
      const tick = Math.round(t * fps);
      if (tick > lastTick) {
        lastTick = tick;
        lastFrameT = offset + t;
      }
      tracker.frame(progressAt(t));
      emit();
    }
    copiedSeconds += span.end - span.start;
  };

  // Video, span by span, in timeline order, from `fromExport` on.
  const runVideo = async (fromExport: number) => {
    let spanIndex = 0;
    for (const planned of spans) {
      spanIndex++;
      if (planned.end - offset <= fromExport + 1e-6) continue;
      const [whole] = trimSpans([planned], fromExport + offset);
      if (!whole) continue;
      if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      tracker.beginStep(`span-${spanIndex}`);
      emit(true);
      const clip = project.clips.find((c) => c.id === whole.clipId)!;
      const media = project.media[clip.media];
      const input = await openInput(clip.media);
      const track = (await input.getPrimaryVideoTrack())!;
      if (whole.kind === "copy" && parts) {
        // The recording's own packets, into copy parts: no decoding, no encoding.
        await copySpan(whole, track, clip, media);
        tracker.endStep();
        emit(true);
        continue;
      }
      // Without parts (a test render) a copy span is decoded and encoded again like any other, only without the
      // GPU grade (identity draw).
      // The span is decoded in pieces: the stretches skipped after a frame failed are left out, a stretch marked
      // for software decoding is its own piece, and a piece that begins inside the span starts decoding at the
      // keyframe there when there is one (a skip is sized to the next keyframe), so the packets that failed are never
      // handed to the decoder again.
      let pieces = cutBySkips(whole, skips, offset);
      if (softStretch && softStretch.mediaId === clip.media) pieces = cutAt(cutAt(pieces, softStretch.from + offset), softStretch.to + offset);
      for (const span of pieces) {
      let decodeFrom = span.sourceIn;
      if (span.start > whole.start + 1e-6) {
        const tol = keyTolerance(media?.fps || fps);
        const key = await new EncodedPacketSink(track).getKeyPacket(span.sourceIn + tol, { verifyKeyPackets: true }).catch(() => null);
        if (key && Math.abs(key.timestamp - span.sourceIn) <= tol) decodeFrom = key.timestamp;
      }
      const soft = !!softStretch && softStretch.mediaId === clip.media && span.start < softStretch.to + offset - 1e-6 && span.end > softStretch.from + offset + 1e-6;
      const sink = new VideoSampleSink(track, soft ? { hardwareAcceleration: "prefer-software" } : undefined);
      const srcW = media.width ?? track.displayWidth,
        srcH = media.height ?? track.displayHeight;
      const speed = span.speed || 1;
      // At 1× every source frame becomes an output frame. At other speeds the output keeps the source frame rate: each
      // output tick shows the source frame playing at that moment, so 2× drops every other frame and 0.5× holds each twice.
      let nextTick = span.start;
      const frameDur = 1 / fps;
      current = { span, track, clipName: media?.name ?? clip.media, frameDur };
    const compose = async (sample: VideoSample, timelineT: number) => {
      const tr =
        windows.length && span.kind === "encode"
          ? transitionAt(windows, timelineT)
          : null;
      let composed = false;
      if (tr) {
        // Inside a transition: grade both sides, then composite them.
        const outgoingIsThis = tr.window.outgoing.id === clip.id;
        const other = outgoingIsThis ? tr.window.incoming : tr.window.outgoing;
        const frame = await neighbour.frameAt(
          other,
          tr.window,
          sourceTimeAt(other, timelineT),
        );
        if (frame) {
          tmpA ??= new OffscreenCanvas(outW, outH);
          tmpB ??= new OffscreenCanvas(outW, outH);
          scratch ??= new OffscreenCanvas(outW, outH);
          const om = project.media[other.media];
          tmpA.getContext("2d")!.drawImage(grader.compose(sample.toCanvasImageSource(), gradeFor(clip, timelineT), clip, sample.timestamp, srcW, srcH, zoomAt(rzoom, timelineT)), 0, 0, outW, outH);
          tmpB.getContext("2d")!.drawImage(grader.compose(frame.toCanvasImageSource(), gradeFor(other, timelineT), other, sourceTimeAt(other, timelineT), om?.width ?? frame.displayWidth, om?.height ?? frame.displayHeight, zoomAt(rzoom, timelineT)), 0, 0, outW, outH);
          drawTransition(
            ctx2d,
            outgoingIsThis ? tmpA : tmpB,
            outgoingIsThis ? tmpB : tmpA,
            outW,
            outH,
            tr.window.kind,
            tr.progress,
            scratch,
          );
          composed = true;
        }
      }
      if (!composed && span.kind === "encode") {
        ctx2d.drawImage(grader.compose(sample.toCanvasImageSource(), gradeFor(clip, timelineT), clip, sample.timestamp, srcW, srcH, zoomAt(rzoom, timelineT)), 0, 0, outW, outH);
      } else if (!composed) {
        ctx2d.drawImage(sample.toCanvasImageSource(), 0, 0, outW, outH);
      }
      const intro = introFrameAt(project, placedAll, timelineT, tr);
      if (intro) {
        fxScratch ??= {
          a: new OffscreenCanvas(outW, outH),
          b: new OffscreenCanvas(outW, outH),
        };
        drawIntroFx(
          ctx2d,
          outW,
          outH,
          intro,
          project,
          fxScratch,
          introBlendAt(project, placedAll, tr, timelineT),
        );
      }
      drawOverlays(ctx2d, outW, outH, timelineT, project, logo, labelArt);
      if (steady) {
        steady.apply(canvas);
        ctx2d.drawImage(steady.canvas, 0, 0, outW, outH);
      }
    };
      // Lights are held over frames of this span only: nothing from the footage before a cut bleeds into it.
      steady?.reset();
      for await (const sample of sink.samples(decodeFrom, span.sourceOut)) {
        if (signal?.aborted) {
          sample.close();
          throw new DOMException("Cancelled", "AbortError");
        }
        await pauseGate();
        if (signal?.aborted) {
          sample.close();
          throw new DOMException("Cancelled", "AbortError");
        }
        // Whatever happens to the frame (a failure included), the sample goes back to the decoder.
        try {
          if (testFail && testFailHits < (testFail.times ?? Infinity) && (!testFail.media || media?.name === testFail.media) && sample.timestamp >= testFail.from - 1e-6 && sample.timestamp < (testFail.to ?? Infinity) - 1e-6 && !(testFail.hardwareOnly && soft)) {
            testFailHits++;
            throw new DOMException("Decoding error.", "EncodingError");
          }
          if (speed === 1) {
            // The first sample is the frame showing at the in point, which may have begun before it (the in point need
            // not sit on the frame grid): it enters at the span's start for what is left of it, or is skipped when
            // almost nothing is left. Placed where it began, it would come before the previous span's last frame.
            const lead = Math.max(0, span.sourceIn - sample.timestamp);
            const shown = (sample.duration || frameDur) - lead;
            const tick = tickOf(span.start + Math.max(0, sample.timestamp - span.sourceIn));
            if ((lead > 0 && shown < frameDur * 0.5) || tick <= lastTick || isSkipped(tick / fps)) continue;
            pendingT = tick / fps;
            await compose(sample, gridTime(tick));
            await addFrame(tick);
            pendingT = null;
          } else {
            // This source frame is on screen until its successor's timeline time; emit every output tick inside.
            const shownUntil =
              span.start +
              (sample.timestamp +
                (sample.duration || frameDur * speed) -
                span.sourceIn) /
                speed;
            while (nextTick < shownUntil - 1e-6 && nextTick < span.end - 1e-6) {
              const tick = tickOf(nextTick);
              if (tick > lastTick && !isSkipped(tick / fps)) {
                pendingT = tick / fps;
                await compose(sample, gridTime(tick));
                await addFrame(tick);
                pendingT = null;
              }
              nextTick += frameDur;
            }
          }
        } finally {
          sample.close();
        }
      }
      }
      current = null;
      tracker.endStep();
      emit(true);
    }
  };

  /** What failed, where, and how much "skip" would leave out. */
  const describeFault = async (e: unknown, count: number): Promise<ExportFault> => {
    const c = current!;
    const message = e instanceof Error ? e.message : String(e);
    const speed = c.span.speed || 1;
    if (pendingT !== null) {
      const t = pendingT + offset;
      pendingT = null;
      return { timelineT: t, sourceT: c.span.sourceIn + (t - c.span.start) * speed, clipName: c.clipName, message, count, stretch: c.frameDur };
    }
    // The decoder failed somewhere after the last frame: leave out up to the footage's next keyframe, where decoding
    // can start afresh.
    const t = lastFrameT === -Infinity ? c.span.start : Math.max(c.span.start, lastFrameT + c.frameDur);
    const sourceT = c.span.sourceIn + (t - c.span.start) * speed;
    let stretch = c.frameDur;
    try {
      const psink = new EncodedPacketSink(c.track);
      const p = await psink.getPacket(sourceT);
      const k = p ? await psink.getNextKeyPacket(p, { verifyKeyPackets: true }) : null;
      if (k && k.timestamp > sourceT) stretch = Math.max(c.frameDur, (k.timestamp - sourceT) / speed);
    } catch {
      /* one frame then */
    }
    return { timelineT: t, sourceT, clipName: c.clipName, message, count, stretch: Math.min(stretch, Math.max(c.frameDur, c.span.end - t)) };
  };

  const isAbort = (e: unknown) => (e as DOMException)?.name === "AbortError";
  /** The decoder's own failure (Chrome: an EncodingError "Decoding error."), as against a failure composing or encoding. */
  const isDecodeError = (e: unknown) => {
    const x = e as { name?: string; message?: string } | null;
    return x?.name === "EncodingError" || /decod/i.test(x?.message ?? "");
  };
  /** Whether the browser has a software decoder for the track (Chrome on a Mac: H.264 yes, HEVC no). */
  const softwareDecodes = async (track: InputVideoTrack) => {
    try {
      if (typeof VideoDecoder === "undefined") return false;
      const config = await track.getDecoderConfig();
      return !!config && !!(await VideoDecoder.isConfigSupported({ ...config, hardwareAcceleration: "prefer-software" })).supported;
    } catch {
      return false;
    }
  };
  let decodeRetry: { at: number; count: number } | null = null;
  const isPartError = (e: unknown) => (e as Error)?.name === "PartError";
  let cursor = gaps[0]?.from ?? 0;
  let faults = 0;
  let lastFaultT = -1,
    sameFault = 0;
  try {
    for (;;) {
      try {
        await runVideo(cursor);
        break;
      } catch (e) {
        // What was done stays: the open part is finished — on a cancel too, so a stop can be continued from —
        // and the parts finishing in the background are waited for (a failure among them ends the export).
        if (parts) {
          await closeSegment();
          await settleCloses();
        }
        const canAsk = !!current && !isAbort(e) && !isPartError(e) && !!opts.onFault;
        const failed = currentNow();
        const failedTrack = failed?.track ?? null;
        const failedMedia = failed ? (project.clips.find((c) => c.id === failed.span.clipId)?.media ?? null) : null;
        const fault = canAsk ? await describeFault(e, faults + 1) : null;
        current = null;
        if (!fault) throw e;
        // A decoder failure is tried again before anyone is asked: once with a fresh decoder (hardware decoders
        // hiccup hours in, on footage that is sound), then once in software for the stretch up to the next keyframe
        // when the browser has a software decoder for the codec. Only a frame that still fails is put to the user.
        if (isDecodeError(e) && failedTrack) {
          const n: number = decodeRetry && Math.abs(decodeRetry.at - fault.timelineT) < 1e-3 ? decodeRetry.count : 0;
          decodeRetry = { at: fault.timelineT, count: n + 1 };
          const where = `${fault.clipName} at ${fmtMs(fault.sourceT)} in the recording, ${fmtMs(fault.timelineT - offset)} into the export`;
          const again = n === 0 ? "Trying again with a fresh decoder." : n === 1 && failedMedia && (await softwareDecodes(failedTrack)) ? `Trying the next ${fault.stretch.toFixed(2)} s with a software decoder.` : null;
          if (again) {
            if (n === 1) softStretch = { mediaId: failedMedia!, from: fault.timelineT - offset, to: fault.timelineT - offset + fault.stretch };
            opts.onEvent?.({ at: Date.now(), kind: "retry", text: `A frame failed to decode — ${where}: ${fault.message} ${again}` });
            cursor = parts ? doneUntil() : Math.max(cursor, fault.timelineT - offset);
            continue;
          }
        }
        faults++;
        if (Math.abs(fault.timelineT - lastFaultT) < 1e-3) sameFault++;
        else sameFault = 0;
        lastFaultT = fault.timelineT;
        if (faults > MAX_FAULTS || sameFault >= 3)
          throw new Error(`${fault.message} — ${sameFault >= 3 ? `the same frame kept failing even after skipping (${fault.clipName} at ${fmtMs(fault.sourceT)} in the recording): trim the clip past that point, or check the recording with the Video Doctor` : `${faults} frames failed`}; the export stopped, keeping what was finished.`);
        tracker.pause();
        emit(true);
        const answer = await opts.onFault!(fault);
        tracker.resume();
        emit(true);
        if (answer !== "skip") throw e;
        skips.splice(0, skips.length, ...mergeSkips([...skips, { from: fault.timelineT - offset, to: fault.timelineT - offset + fault.stretch, message: fault.message }]));
        opts.onEvent?.({ at: Date.now(), kind: "skip", text: `Skipped ${fault.stretch < 0.1 ? "one frame" : `${fault.stretch.toFixed(2)} s`} at ${fmtMs(fault.timelineT - offset)} — ${fault.message}` });
        if (manifest) {
          manifest.skipped = skips;
          manifest.updatedAt = Date.now();
          await saveManifest();
        }
        cursor = parts ? doneUntil() : Math.max(cursor, fault.timelineT - offset);
      }
    }
    if (parts) {
      if (segment && !(await closeSegment())) throw partError("The last part could not be written to the parts folder.");
      await settleCloses();
    }
    await neighbour.reset();

    // Audio, mixed and encoded into whichever output takes the file.
    const audioInto = async (src: AudioSampleSource) => {
      tracker.beginStep("audio");
      emit(true);
      await mixAudio(
        { project, getFile, sampleRate },
        offset,
        offset + total,
        async (samples, timestamp) => {
          await pauseGate();
          if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
          tracker.audio(timestamp - offset);
          emit();
          const s = new AudioSample({
            data: samples,
            format: "f32",
            numberOfChannels: 2,
            sampleRate,
            timestamp: timestamp - offset,
          });
          await src.add(s);
          s.close();
        },
        signal,
      );
      src.close();
      tracker.endStep();
    };

    if (parts) {
      // The file: the parts copied packet by packet (no re-encoding), each shifted to its place, then the audio.
      output = new Output({
        format: new Mp4OutputFormat({ fastStart: false, onMoov: descriptionPatch.onMoov }),
        target: new StreamTarget(countedStream(opts.writable, true), { chunked: true }),
      });
      const copied = new EncodedVideoPacketSource(codec);
      output.addVideoTrack(copied, { frameRate: fps });
      audioSource = newAudioSource();
      output.addAudioTrack(audioSource);
      output.setMetadataTags(tags);
      await output.start();
      tracker.beginStep("finalize");
      emit(true);
      // Getting here means the run went over every stretch between the parts and after the last one, so where they
      // leave a gap or stop short of the planned total, the footage had no frame there — a skipped stretch, or a
      // clip whose picture ends before its declared length (DJI's audio runs a few frames past the video) — and the
      // file simply ends where the picture does, as a one-piece export would. Only a part reaching back over the
      // one before it must not get in: a cut's last frame may run a little past the next part's start, no more.
      const ordered = [...manifest!.parts].sort((a, b) => a.start - b.start);
      let pos = 0;
      const files: File[] = [];
      for (const part of ordered) {
        if (part.start < pos - 0.1) throw new Error(`Part ${part.file} starts at ${part.start.toFixed(2)} s, before the part ahead of it ends (${pos.toFixed(2)} s). Discard the parts and export again.`);
        const f = await parts.store.file(part.file);
        if (!f) throw new Error(`Part ${part.file} is missing from the parts folder. Discard the parts and export again.`);
        files.push(f);
        pos = Math.max(pos, part.end);
      }
      // Under 8 GB the parts stay until the file is finished (it needs their room once more, beside them); above
      // that each goes as soon as it is in, so the file needs the room of one part at a time. The drive's free
      // space cannot be read, so the need is stated and a refused write names it.
      const sizes = files.map((f) => f.size);
      const partBytes = sizes.reduce((a, b) => a + b, 0);
      const audioBytes = audioBytesFor(project.export.audioBitrateKbps, total);
      const mode: JoinInfo["mode"] = parts.testJoinMode ?? joinMode(partBytes);
      joinInfo = { mode, bytes: partBytes, largest: sizes.reduce((a, b) => Math.max(a, b), 0), need: joinNeed(sizes, audioBytes, mode), parts: ordered.length, at: 0, copied: 0 };
      parts.onJoin?.(joinInfo);
      opts.onEvent?.({ at: Date.now(), kind: "join", text: `Joining ${ordered.length} parts (${fmtBytes(partBytes)}) into the file${mode === "remove" ? ", removing each as it goes in" : ", kept beside it until it is finished"} — needs about ${fmtBytes(joinInfo.need)} free on the drive` });
      let first = true;
      let copiedBytes = 0;
      // Each part's codec configuration: a copy part carries its recording's, an encode part the encoder's. Where
      // they differ, the file's index must say which samples use which (see DescriptionPatch), and every keyframe
      // also carries its configuration's parameter sets in-band, for players that read one sample entry only.
      const entries: Uint8Array<ArrayBuffer>[] = [], entryKeys: string[] = [], entryOf: number[] = [];
      const described = await Promise.all(files.map((f) => readVideoDescriptions(f)));
      for (const list of described) {
        const e = list[0];
        if (!e) {
          entryOf.push(-1);
          continue;
        }
        let key = "";
        for (const b of e.box) key += String.fromCharCode(b);
        let entry = entryKeys.indexOf(key);
        if (entry < 0) {
          entry = entries.length;
          entries.push(e.box);
          entryKeys.push(key);
        }
        entryOf.push(entry);
      }
      const inband = entries.length > 1 ? described.map((list) => (list[0] ? parameterSetNals(list[0]) : null)) : [];
      const switches: { sample: number; entry: number }[] = [];
      let sampleCount = 0;
      for (const [index, part] of ordered.entries()) {
        joinInfo = { ...joinInfo, at: index + 1, copied: copiedBytes };
        parts.onJoin?.(joinInfo);
        tracker.setStage(`joining part ${index + 1} of ${ordered.length} into the file — ${fmtBytes(copiedBytes)} of ${fmtBytes(partBytes)} copied${mode === "remove" ? ", each removed as it goes in" : ""}`);
        emit(true);
        const inp = new Input({ source: new BlobSource(files[index]), formats: ALL_FORMATS });
        const track = await inp.getPrimaryVideoTrack();
        if (!track) throw new Error(`Part ${part.file} holds no video. Discard the parts and export again.`);
        const config = first ? await track.getDecoderConfig() : null;
        const entry = entryOf[index];
        if (entry >= 0 && (!switches.length || switches[switches.length - 1].entry !== entry)) switches.push({ sample: sampleCount, entry });
        const sets = inband[index];
        for await (const packet of new EncodedPacketSink(track).packets()) {
          if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
          await pauseGate();
          let data: Uint8Array | undefined;
          if (sets?.length && packet.type === "key") {
            data = new Uint8Array(sets.length + packet.data.length);
            data.set(sets, 0);
            data.set(packet.data, sets.length);
          }
          await copied.add(packet.clone({ timestamp: packet.timestamp + part.start, ...(data ? { data } : {}) }), first && config ? { decoderConfig: config } : undefined);
          first = false;
          sampleCount++;
        }
        copiedBytes += files[index].size;
        if (mode === "remove") {
          // Its bytes are in the file now; should the file not get finished, this stretch is exported again.
          part.consumed = true;
          manifest!.updatedAt = Date.now();
          await saveManifest();
          await parts.store.remove(part.file);
        }
        if (parts.testFailJoinAfter !== undefined && index + 1 >= parts.testFailJoinAfter) throw new Error("Test: the join was interrupted.");
        emit(true);
      }
      if (entries.length > 1) {
        descriptionPatch.set(entries, switches);
        opts.onEvent?.({ at: Date.now(), kind: "join", text: `The picture carries ${entries.length} codec configurations — the recording's own for the copied footage, the encoder's for the re-encoded stretches — switching ${switches.length - 1} times; the file's index says which frames use which, and every keyframe carries its parameter sets as well` });
      }
      joinInfo = { ...joinInfo, at: ordered.length, copied: copiedBytes, done: true };
      parts.onJoin?.(joinInfo);
      tracker.setStage(null);
      copied.close();
      tracker.endStep();
      await audioInto(audioSource);
    } else {
      videoSource!.close();
      await audioInto(audioSource!);
    }
    tracker.beginStep("finalize");
    emit(true);
    finalizing.on = true;
    await output!.finalize();
    tracker.endStep();
    emit(true);
  } catch (e) {
    // Nothing half-written is left behind: the output being written is dropped (the finished parts stay).
    if (parts) {
      if (segment) await closeSegment();
      await Promise.allSettled([...pendingCloses]);
    }
    await neighbour.reset().catch(() => undefined);
    try {
      await output?.cancel();
    } catch {
      /* already gone */
    }
    throw e;
  }
  const done = tracker.snapshot();
  return {
    bytesWritten: fileBytes,
    seconds: total,
    activeMs: done.elapsedMs,
    pausedMs: done.pausedMs,
    steps: done.steps,
    measured: tracker.measured(),
    skipped: skips,
    parts: manifest?.parts.length ?? 0,
    resumedFrom: resumeFrom,
    join: joinInfo,
    copiedSeconds,
    descriptions: descriptionPatch.count,
  };
}

/* ------------------------------------------------------------- stills */

export interface FrameOptions {
  project: Project;
  getFile: (mediaId: string) => Promise<File | null>;
  logo: ImageBitmap | null;
  /** The labels' pictures, loaded (see label-art.ts); a label without one is left out. */
  labelArt?: LabelArtMap | null;
  /** Timeline instant, seconds. */
  t: number;
  /** Scale the frame to this height (never above the source); omitted, the source resolution. */
  height?: number;
  /** PNG is lossless; JPEG takes a quality 0…1. */
  type?: "image/png" | "image/jpeg";
  quality?: number;
}

export interface RenderedFrame {
  blob: Blob;
  width: number;
  height: number;
  clipName: string;
  sourceTime: number;
}

/**
 * One timeline instant rendered exactly as an export would write it: the
 * source frame (never the proxy) at the first clip's full resolution, graded
 * on the GPU, composited through any transition, with titles and overlays.
 */
export async function renderFrame(opts: FrameOptions): Promise<RenderedFrame> {
  const { project, getFile, logo, labelArt, t } = opts;
  const first = project.media[project.clips[0]?.media ?? ""];
  if (!first?.width || !first.height)
    throw new Error("Add at least one video clip.");
  const under = clipAt(project.clips, t);
  if (!under) throw new Error("There is no clip under the playhead.");
  // The frame's shape at the source's own pixels, capped at the height asked for.
  const { width: outW, height: outH } = outputSize(first.width, first.height, { resolution: "source", frame: project.export.frame }, opts.height);
  const inputs = new Map<string, Input>();
  const openInput = async (mediaId: string) => {
    if (inputs.has(mediaId)) return inputs.get(mediaId)!;
    const f = await getFile(mediaId);
    if (!f)
      throw new Error(
        `Missing file for ${project.media[mediaId]?.name ?? mediaId}.`,
      );
    const inp = new Input({ source: new BlobSource(f), formats: ALL_FORMATS });
    inputs.set(mediaId, inp);
    return inp;
  };
  // The frame shown at a source instant: the last one decoded at or before it.
  const frameOf = async (
    clip: PlacedClip,
    sourceT: number,
  ): Promise<VideoSample | null> => {
    const track = await (await openInput(clip.media)).getPrimaryVideoTrack();
    if (!track) return null;
    return new VideoSampleSink(track).getSample(
      Math.max(clip.in, Math.min(clip.out - 1e-3, sourceT)),
    );
  };
  const canvas = new OffscreenCanvas(outW, outH);
  const ctx = canvas.getContext("2d")!;
  const grader = new FrameComposer(outW, outH, project.export.frame, project.layout);
  if (project.customLut) {
    try {
      grader.setCustomLut(parseCube(project.customLut.cube));
    } catch {
      /* unreadable .cube: draw unconverted, as the preview does */
    }
  }
  if (project.clips.some((c) => isFileLutKind(c.grade.lut))) {
    const base = await fetchOfficialLut();
    for (const kind of FILE_LUT_KINDS) grader.provideLut(kind, deriveLut(base, kind));
  }
  const main = await frameOf(under.clip, under.sourceTime);
  if (!main) throw new Error("Couldn't decode a frame at the playhead.");
  const media = project.media[under.clip.media];
  const srcW = media?.width ?? main.displayWidth,
    srcH = media?.height ?? main.displayHeight;
  const placedAll = placeClips(project.clips);
  const rzoom = resolveZooms(project.zooms, placedAll);
  const tr = transitionAt(transitionWindows(placedAll, project.media), t);
  const intro = introFrameAt(project, placedAll, t, tr);
  const gradeFor = (c: Clip) =>
    c.introRole && intro ? styledGrade(c.grade, intro.style) : c.grade;
  let composed = false;
  if (tr) {
    const outgoingIsThis = tr.window.outgoing.id === under.clip.id;
    const other = outgoingIsThis ? tr.window.incoming : tr.window.outgoing;
    const frame = await frameOf(other, sourceTimeAt(other, t));
    if (frame) {
      const a = new OffscreenCanvas(outW, outH),
        b = new OffscreenCanvas(outW, outH),
        scratch = new OffscreenCanvas(outW, outH);
      const om = project.media[other.media];
      a.getContext("2d")!.drawImage(grader.compose(main.toCanvasImageSource(), gradeFor(under.clip), under.clip, under.sourceTime, srcW, srcH, zoomAt(rzoom, t)), 0, 0, outW, outH);
      b.getContext("2d")!.drawImage(grader.compose(frame.toCanvasImageSource(), gradeFor(other), other, sourceTimeAt(other, t), om?.width ?? frame.displayWidth, om?.height ?? frame.displayHeight, zoomAt(rzoom, t)), 0, 0, outW, outH);
      drawTransition(
        ctx,
        outgoingIsThis ? a : b,
        outgoingIsThis ? b : a,
        outW,
        outH,
        tr.window.kind,
        tr.progress,
        scratch,
      );
      frame.close();
      composed = true;
    }
  }
  if (!composed) ctx.drawImage(grader.compose(main.toCanvasImageSource(), gradeFor(under.clip), under.clip, under.sourceTime, srcW, srcH, zoomAt(rzoom, t)), 0, 0, outW, outH);
  if (intro)
    drawIntroFx(
      ctx,
      outW,
      outH,
      intro,
      project,
      {
        a: new OffscreenCanvas(outW, outH),
        b: new OffscreenCanvas(outW, outH),
      },
      introBlendAt(project, placedAll, tr, t),
    );
  drawOverlays(ctx, outW, outH, t, project, logo, labelArt);
  main.close();
  const blob = await canvas.convertToBlob({
    type: opts.type ?? "image/png",
    quality: opts.quality,
  });
  return {
    blob,
    width: outW,
    height: outH,
    clipName: media?.name ?? under.clip.media,
    sourceTime: under.sourceTime,
  };
}

/* --------------------------------------------------------------- intro */

/**
 * How lively each candidate moment is: the contrast within a small frame and the motion against a frame a
 * beat later. Decoded at thumbnail size from whichever file is handed over (a proxy, ideally).
 */
export async function scanMoments(
  fileFor: (mediaId: string) => Promise<File | null>,
  project: Project,
  windows: Moment[][],
  opts: {
    beat?: number;
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<Map<Moment, { motion: number; contrast: number }>> {
  const beat = opts.beat ?? 0.4;
  const all = windows.flat();
  const stats = new Map<Moment, { motion: number; contrast: number }>();
  const W = 64,
    H = 36;
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const luma = (img: CanvasImageSource) => {
    ctx.drawImage(img, 0, 0, W, H);
    const d = ctx.getImageData(0, 0, W, H).data;
    const out = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++)
      out[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    return out;
  };
  const byMedia = new Map<string, Moment[]>();
  for (const m of all) {
    const clip = project.clips.find((c) => c.id === m.clipId);
    if (!clip) continue;
    const list = byMedia.get(clip.media) ?? [];
    list.push(m);
    byMedia.set(clip.media, list);
  }
  let done = 0;
  for (const [mediaId, moments] of byMedia) {
    const f = await fileFor(mediaId);
    if (!f) continue;
    const input = new Input({
      source: new BlobSource(f),
      formats: ALL_FORMATS,
    });
    const track = await input.getPrimaryVideoTrack();
    if (!track) continue;
    const sink = new VideoSampleSink(track);
    const media = project.media[mediaId];
    for (const m of moments.sort((a, b) => a.sourceTime - b.sourceTime)) {
      if (opts.signal?.aborted)
        throw new DOMException("Cancelled", "AbortError");
      const a = await sink.getSample(m.sourceTime);
      const b = await sink.getSample(
        Math.max(
          0,
          Math.min(
            (media?.duration ?? m.sourceTime + beat) - 0.05,
            m.sourceTime + beat,
          ),
        ),
      );
      if (a && b) {
        const la = luma(a.toCanvasImageSource()),
          lb = luma(b.toCanvasImageSource());
        let mean = 0;
        for (const v of la) mean += v;
        mean /= la.length;
        let varSum = 0,
          diff = 0;
        for (let i = 0; i < la.length; i++) {
          varSum += (la[i] - mean) ** 2;
          diff += Math.abs(la[i] - lb[i]);
        }
        stats.set(m, {
          contrast: Math.sqrt(varSum / la.length) / 128,
          motion: diff / la.length / 255,
        });
      }
      a?.close();
      b?.close();
      done++;
      opts.onProgress?.(done, all.length);
    }
  }
  return stats;
}

/** Small styled stills of the intro's scenes (and card), keyed by clip id, as JPEG object URLs the caller revokes. */
export async function renderSceneThumbs(
  fileFor: (mediaId: string) => Promise<File | null>,
  project: Project,
  clips: Clip[],
  height = 72,
  signal?: AbortSignal,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const first = project.media[project.clips[0]?.media ?? ""];
  if (!first?.width || !first.height || !clips.length) return out;
  const h = height,
    w = Math.round((first.width * h) / first.height / 2) * 2;
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d")!;
  const grader = new Grader(w, h);
  const scratch = {
    a: new OffscreenCanvas(w, h),
    b: new OffscreenCanvas(w, h),
  };
  const style = introStyle(project.intro.style);
  const sinks = new Map<
    string,
    { sink: VideoSampleSink; w: number; h: number }
  >();
  const scenes = clips.filter((c) => c.introRole === "scene");
  for (const c of clips) {
    if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    let s = sinks.get(c.media);
    if (!s) {
      const f = await fileFor(c.media);
      if (!f) continue;
      const track = await new Input({
        source: new BlobSource(f),
        formats: ALL_FORMATS,
      }).getPrimaryVideoTrack();
      if (!track) continue;
      s = {
        sink: new VideoSampleSink(track),
        w: track.displayWidth,
        h: track.displayHeight,
      };
      sinks.set(c.media, s);
    }
    const sample = await s.sink.getSample(
      c.in + (c.out - c.in) * (c.introRole === "card" ? 0.5 : 0.35),
    );
    if (!sample) continue;
    grader.draw(
      sample.toCanvasImageSource(),
      styledGrade(c.grade, style),
      c.transform,
      s.w,
      s.h,
    );
    sample.close();
    ctx.drawImage(grader.canvas, 0, 0, w, h);
    const length = Math.max(0.01, (c.out - c.in) / clipSpeed(c));
    const frame: IntroFrame = {
      style,
      role: c.introRole === "card" ? "card" : "scene",
      index: c.introRole === "card" ? scenes.length : scenes.indexOf(c),
      count: scenes.length,
      local: length * 0.6,
      length,
      introT: 10,
      introLength: 20,
    };
    drawIntroFx(ctx, w, h, frame, project, scratch);
    out.set(
      c.id,
      URL.createObjectURL(
        await canvas.convertToBlob({ type: "image/jpeg", quality: 0.82 }),
      ),
    );
  }
  return out;
}

/** Whether this browser can hardware-encode the project's codec at a given size. */
export async function encoderSupport(
  width: number,
  height: number,
): Promise<{ hevc: boolean; avc: boolean }> {
  const [hevc, avc] = await Promise.all([
    canEncodeVideo("hevc", { width, height, bitrate: 100e6 }).catch(
      () => false,
    ),
    canEncodeVideo("avc", { width, height, bitrate: 100e6 }).catch(() => false),
  ]);
  return { hevc, avc };
}

export type { ExportSpan, Clip, MediaRef, Title };
/* ------------------------------------------------------------ loudness */

/**
 * The loudness of the export's sound mix over a stretch of the timeline — camera sound, music, fades, crossfades and
 * the limiter, exactly as the file would carry it — without writing anything.
 */
export async function measureLoudness(
  input: MixInput & { from: number; to: number; signal?: AbortSignal; onProgress?: (done: number, total: number) => void },
): Promise<Loudness> {
  const meter = new LoudnessMeter(input.sampleRate);
  const total = Math.max(0, input.to - input.from);
  await mixAudio(
    input,
    input.from,
    input.to,
    async (samples, t) => {
      meter.add(samples);
      input.onProgress?.(Math.min(total, t - input.from), total);
    },
    input.signal,
  );
  return meter.result();
}

/** Interleaved stereo floats from a decoded sample (a mono track is doubled). */
function stereoOf(sample: AudioSample): Float32Array {
  const frames = sample.numberOfFrames, ch = sample.numberOfChannels;
  const tmp = new Float32Array(frames * ch);
  sample.copyTo(tmp, { format: "f32", planeIndex: 0 });
  if (ch === 2) return tmp;
  const out = new Float32Array(frames * 2);
  for (let i = 0; i < frames; i++) {
    out[i * 2] = tmp[i * ch];
    out[i * 2 + 1] = ch > 1 ? tmp[i * ch + 1] : tmp[i * ch];
  }
  return out;
}

/** A file's sound track decoded to mono samples at its own rate, for the beat tracker (see beats.ts). */
export async function decodeMono(file: File, opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void; maxSeconds?: number } = {}): Promise<{ pcm: Float32Array; sampleRate: number; seconds: number }> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const audio = await input.getPrimaryAudioTrack();
  if (!audio) throw new Error("The file has no sound track.");
  const total = await input.computeDuration();
  const limit = opts.maxSeconds ?? Infinity;
  const chunks: Float32Array[] = [];
  let frames = 0;
  const sink = new AudioSampleSink(audio);
  for await (const sample of sink.samples()) {
    if (opts.signal?.aborted) {
      sample.close();
      throw new DOMException("Cancelled", "AbortError");
    }
    const n = sample.numberOfFrames, ch = sample.numberOfChannels;
    const tmp = new Float32Array(n * ch);
    sample.copyTo(tmp, { format: "f32", planeIndex: 0 });
    const mono = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let c = 0; c < ch; c++) s += tmp[i * ch + c];
      mono[i] = s / ch;
    }
    chunks.push(mono);
    frames += n;
    opts.onProgress?.(Math.min(total, sample.timestamp), Math.min(total, limit));
    const at = sample.timestamp;
    sample.close();
    if (at >= limit) break;
  }
  const pcm = new Float32Array(frames);
  let at = 0;
  for (const c of chunks) {
    pcm.set(c, at);
    at += c.length;
  }
  return { pcm, sampleRate: audio.sampleRate, seconds: frames / audio.sampleRate };
}

/** The loudness of a file's sound track (video files included): only the audio is decoded, so it is quick. */
export async function measureFile(file: File, opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {}): Promise<Loudness> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const audio = await input.getPrimaryAudioTrack();
  if (!audio) throw new Error("The file has no sound track.");
  const total = await input.computeDuration();
  const meter = new LoudnessMeter(audio.sampleRate);
  const sink = new AudioSampleSink(audio);
  for await (const sample of sink.samples()) {
    if (opts.signal?.aborted) {
      sample.close();
      throw new DOMException("Cancelled", "AbortError");
    }
    meter.add(stereoOf(sample));
    opts.onProgress?.(Math.min(total, sample.timestamp), total);
    sample.close();
  }
  return meter.result();
}

export interface FixLevelOptions {
  file: File;
  writable: WritableStream<StreamTargetChunk>;
  /** Applied to the sound before the limiter, dB. */
  gainDb: number;
  audioBitrateKbps: number;
  signal?: AbortSignal;
  onProgress?: (stage: "video" | "audio" | "finalize", fraction: number) => void;
}

/**
 * A copy of an exported file with its sound at a new level: the picture's packets are copied as they are (no
 * re-encoding), the sound is decoded, raised or lowered, limited and encoded again, and the file's tags are kept —
 * the media-kind atom with the integer type ffmpeg writes.
 */
export async function fixLevel(opts: FixLevelOptions): Promise<{ bytes: number; seconds: number }> {
  const { file, signal } = opts;
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const video = await input.getPrimaryVideoTrack();
  const audio = await input.getPrimaryAudioTrack();
  if (!video || !audio) throw new Error("The file needs a picture and a sound track.");
  const codec = video.codec;
  if (!codec) throw new Error("The picture's codec is not one this browser can copy.");
  const duration = Math.max(1e-6, await input.computeDuration());
  const stats = await video.computePacketStats(200);
  const fileWriter = opts.writable.getWriter();
  const finalizing = { on: false };
  let bytes = 0;
  // A picture with more than one codec configuration (copied footage beside re-encoded bridges) keeps its index
  // saying which frames use which: the packets go across one for one, so the sample numbers hold.
  const patch = new DescriptionPatch();
  const descriptions = await readSampleDescriptions(file);
  if (descriptions && descriptions.entries.length > 1) patch.set(descriptions.entries.map((e) => e.box), descriptions.switches.map(({ sample, entry }) => ({ sample, entry })));
  const put = async (chunk: StreamTargetChunk) => {
    if (finalizing.on) patchKindType(chunk.data);
    bytes += chunk.data.byteLength;
    await fileWriter.write(chunk);
  };
  const counted = new WritableStream<StreamTargetChunk>({
    write: async (raw) => {
      for (const chunk of finalizing.on ? patch.take(raw) : [raw]) await put(chunk);
    },
    close: async () => {
      for (const chunk of patch.release()) await put(chunk);
      await fileWriter.close();
    },
    abort: (reason) => fileWriter.abort(reason),
  });
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: false, onMoov: patch.onMoov }),
    target: new StreamTarget(counted, { chunked: true }),
  });
  const copied = new EncodedVideoPacketSource(codec);
  output.addVideoTrack(copied, { frameRate: stats.averagePacketRate > 0 ? stats.averagePacketRate : 30 });
  const audioSource = new AudioSampleSource({ codec: "aac", bitrate: opts.audioBitrateKbps * 1000 });
  output.addAudioTrack(audioSource);
  output.setMetadataTags(await input.getMetadataTags());
  const check = () => {
    if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
  };
  try {
    await output.start();
    const config = await video.getDecoderConfig();
    let first = true;
    for await (const packet of new EncodedPacketSink(video).packets()) {
      check();
      await copied.add(packet, first && config ? { decoderConfig: config } : undefined);
      first = false;
      opts.onProgress?.("video", Math.min(1, packet.timestamp / duration));
    }
    copied.close();
    const g = 10 ** (opts.gainDb / 20);
    for await (const sample of new AudioSampleSink(audio).samples()) {
      if (signal?.aborted) sample.close();
      check();
      const data = stereoOf(sample);
      for (let i = 0; i < data.length; i++) data[i] = softLimit(data[i] * g);
      const out = new AudioSample({ data, format: "f32", numberOfChannels: 2, sampleRate: audio.sampleRate, timestamp: sample.timestamp });
      await audioSource.add(out);
      out.close();
      opts.onProgress?.("audio", Math.min(1, sample.timestamp / duration));
      sample.close();
    }
    audioSource.close();
    opts.onProgress?.("finalize", 0);
    finalizing.on = true;
    await output.finalize();
    opts.onProgress?.("finalize", 1);
  } catch (e) {
    await output.cancel().catch(() => undefined);
    await fileWriter.abort(e).catch(() => undefined);
    throw e;
  }
  return { bytes, seconds: duration };
}

export { EncodedPacketSink, EncodedVideoPacketSource };

/**
 * Where the action is across the picture: frames at the given source instants are compared column by column (64
 * columns of a small luma frame) and the centre of the motion between them is returned as a fraction of the width,
 * with the per-column profile. A few seeks, not a decode of the whole stretch.
 */
export async function scanMotionColumns(file: File, times: number[], signal?: AbortSignal): Promise<{ cx: number; profile: number[] }> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("No video track in this file.");
  const W = 64, H = 36;
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const sink = new VideoSampleSink(track);
  const profile = new Array<number>(W).fill(0);
  let prev: Float32Array | null = null;
  for (const t of [...times].sort((a, b) => a - b)) {
    if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    const sample = await sink.getSample(t);
    if (!sample) continue;
    ctx.drawImage(sample.toCanvasImageSource(), 0, 0, W, H);
    sample.close();
    const d = ctx.getImageData(0, 0, W, H).data;
    const l = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) l[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    if (prev) for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) profile[x] += Math.abs(l[y * W + x] - prev[y * W + x]);
    prev = l;
  }
  const total = profile.reduce((a, b) => a + b, 0);
  if (total <= 0) return { cx: 0.5, profile };
  let m = 0;
  for (let x = 0; x < W; x++) m += ((x + 0.5) / W) * profile[x];
  return { cx: m / total, profile: profile.map((v) => v / total) };
}

/**
 * Where the picture moves at each of several instants: for every time, the centre of the change between a 64×36
 * frame there and one a tenth of a second on — as fractions of the width and height — and how much changed (0–1).
 * Proxies make this many times faster than 8K.
 */
export async function scanMotionTrack(file: File, times: number[], signal?: AbortSignal, gap = 0.1): Promise<{ t: number; cx: number; cy: number; amount: number }[]> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("No video track in this file.");
  const W = 64, H = 36;
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const sink = new VideoSampleSink(track);
  const luma = async (t: number): Promise<Float32Array | null> => {
    const sample = await sink.getSample(t);
    if (!sample) return null;
    ctx.drawImage(sample.toCanvasImageSource(), 0, 0, W, H);
    sample.close();
    const d = ctx.getImageData(0, 0, W, H).data;
    const l = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) l[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    return l;
  };
  const out: { t: number; cx: number; cy: number; amount: number }[] = [];
  for (const t of [...times].sort((a, b) => a - b)) {
    if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    const a = await luma(t), b = await luma(t + gap);
    if (!a || !b) continue;
    let total = 0, mx = 0, my = 0;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const d = Math.abs(a[y * W + x] - b[y * W + x]);
        total += d;
        mx += d * (x + 0.5);
        my += d * (y + 0.5);
      }
    out.push(total > 0 ? { t, cx: mx / total / W, cy: my / total / H, amount: Math.min(1, total / (W * H * 255)) } : { t, cx: 0.5, cy: 0.5, amount: 0 });
  }
  return out;
}

/**
 * How much the picture changes through a recording: the mean absolute luma difference between 64×36 frames taken every
 * `step` seconds, 0–1. Every frame is decoded (the sink runs in order), so proxies make this many times faster than 8K.
 */
export async function scanMotion(
  file: File,
  opts: {
    step?: number;
    signal?: AbortSignal;
    onProgress?: (seconds: number, total: number) => void;
  } = {},
): Promise<MotionTrace> {
  const step = opts.step ?? 0.25;
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("No video track in this file.");
  const total = await input.computeDuration();
  const W = 64,
    H = 36;
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const luma = (img: CanvasImageSource) => {
    ctx.drawImage(img, 0, 0, W, H);
    const d = ctx.getImageData(0, 0, W, H).data;
    const out = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++)
      out[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    return out;
  };
  const sink = new VideoSampleSink(track);
  const scores: number[] = [];
  let prev: Float32Array | null = null;
  let next = 0,
    lastReport = -1;
  for await (const sample of sink.samples()) {
    if (opts.signal?.aborted) {
      sample.close();
      throw new DOMException("Cancelled", "AbortError");
    }
    const t = sample.timestamp;
    if (t + 1e-6 >= next) {
      const l = luma(sample.toCanvasImageSource());
      if (prev) {
        let d = 0;
        for (let i = 0; i < l.length; i++) d += Math.abs(l[i] - prev[i]);
        scores.push(d / l.length / 255);
      }
      prev = l;
      next = Math.floor(t / step + 1e-6) * step + step;
      if (t - lastReport >= 1) {
        lastReport = t;
        opts.onProgress?.(t, total);
      }
    }
    sample.close();
  }
  opts.onProgress?.(total, total);
  return { step, scores };
}
