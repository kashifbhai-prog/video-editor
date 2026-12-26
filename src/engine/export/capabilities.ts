import { canEncodeAudio, canEncodeVideo } from 'mediabunny';
import type { AspectRatio, ExportResolution, ExportVideoCodec, FrameRate } from '../../types';
import { GLRenderer } from '../gl/glRenderer';
import { AUDIO_BITRATES, EXPORT_RESOLUTIONS, exportSize } from './exportSettings';

// ---------------------------------------------------------------------------
// What this browser can actually export. Every option shown in the export
// dialog is checked against the real WebCodecs encoder and the GPU limits.
// ---------------------------------------------------------------------------

export interface ResolutionSupport {
  resolution: ExportResolution;
  width: number;
  height: number;
  supported: boolean;
  reason?: string;
}

export interface ExportCapabilities {
  webCodecs: boolean;
  webgl2: boolean;
  maxDimension: number;
  /** Per codec, per resolution. */
  video: Record<ExportVideoCodec, ResolutionSupport[]>;
  /** First supported of AAC → Opus (both valid in MP4), or null. */
  audioCodec: 'aac' | 'opus' | null;
  /** Audio bitrates the chosen codec accepts (Windows' AAC encoder stops at 192 kbps). */
  audioBitrates: number[];
  /** Hardware encoding is available for H.264 at 1080p. */
  hardwareAvc: boolean;
}

/**
 * Some phone browsers (seen on Android) never answer an encoder support check.
 * Every check gets a time limit; no answer counts as "not supported", so the
 * export dialog never stays stuck on "Checking encoder support…".
 */
const PROBE_TIMEOUT_MS = 4000;
export function within<T>(p: Promise<T>, fallback: T, ms = PROBE_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(fallback);
      },
    );
  });
}
const audioOk = (codec: 'aac' | 'opus', cfg: Parameters<typeof canEncodeAudio>[1]) => within(canEncodeAudio(codec, cfg), false);

let aacRegistered: Promise<boolean> | null = null;
/** Loads and registers the WASM AAC encoder once (only for browsers without a native one). */
function ensureAacEncoder(): Promise<boolean> {
  aacRegistered ??= import('@mediabunny/aac-encoder')
    .then((m) => {
      m.registerAacEncoder();
      return true;
    })
    .catch(() => false);
  return aacRegistered;
}

/** The highest supported audio bitrate that is not above the requested one (or the lowest supported). */
export async function fitAudioBitrate(codec: 'aac' | 'opus', wanted: number): Promise<number> {
  const cfg = { numberOfChannels: 2, sampleRate: 48000 };
  const tries = [wanted, ...AUDIO_BITRATES.filter((b) => b < wanted).reverse()];
  for (const bitrate of tries) {
    if (await audioOk(codec, { ...cfg, bitrate })) return bitrate;
  }
  return wanted;
}

let maxDimCache: number | null = null;
function gpuMaxDimension(): number {
  if (maxDimCache !== null) return maxDimCache;
  const r = GLRenderer.create();
  maxDimCache = r ? r.maxDimension : 0;
  r?.dispose();
  return maxDimCache;
}

export async function probeExportCapabilities(aspect: AspectRatio, fps: FrameRate): Promise<ExportCapabilities> {
  const webCodecs = typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
  const maxDimension = gpuMaxDimension();
  const webgl2 = maxDimension > 0;
  const hardwareAvcCheck = webCodecs
    ? within(canEncodeVideo('avc', { width: 1920, height: 1080, frameRate: fps, bitrate: 8e6, hardwareAcceleration: 'prefer-hardware' }), false)
    : Promise.resolve(false);
  // All sizes are checked at once (each with its own time limit).
  const check = async (codec: ExportVideoCodec, r: (typeof EXPORT_RESOLUTIONS)[number]): Promise<ResolutionSupport> => {
    const { width, height } = exportSize(aspect, r.value);
    let supported = false;
    let reason: string | undefined;
    if (!webCodecs) reason = 'WebCodecs is not available in this browser';
    else if (!webgl2) reason = 'WebGL2 is not available';
    else if (Math.max(width, height) > maxDimension) reason = `GPU limit is ${maxDimension}px`;
    else {
      supported = await within(canEncodeVideo(codec, { width, height, frameRate: fps, bitrate: 8e6 }), false);
      if (!supported) reason = `This browser's ${codec === 'avc' ? 'H.264' : 'HEVC'} encoder does not support ${width}×${height}`;
    }
    return { resolution: r.value, width, height, supported, reason };
  };
  const [avc, hevc] = await Promise.all((['avc', 'hevc'] as const).map((codec) => Promise.all(EXPORT_RESOLUTIONS.map((r) => check(codec, r)))));
  const video = { avc, hevc };
  let audioCodec: ExportCapabilities['audioCodec'] = null;
  const audioCfg = { numberOfChannels: 2, sampleRate: 48000, bitrate: 160_000 };
  if (typeof AudioEncoder !== 'undefined' && (await audioOk('aac', audioCfg))) audioCodec = 'aac';
  // No native AAC (Firefox): use the WASM AAC encoder so the file plays everywhere.
  // Opus-in-MP4 is silent in Windows Media Player, WhatsApp, Instagram, …
  if (!audioCodec && (await within(ensureAacEncoder(), false, 10_000)) && (await audioOk('aac', audioCfg))) audioCodec = 'aac';
  if (!audioCodec && typeof AudioEncoder !== 'undefined' && (await audioOk('opus', audioCfg))) audioCodec = 'opus';
  const codecFound = audioCodec;
  const audioBitrates = codecFound
    ? (await Promise.all(AUDIO_BITRATES.map(async (bitrate) => ((await audioOk(codecFound, { ...audioCfg, bitrate })) ? bitrate : 0)))).filter((b) => b > 0)
    : [];
  const hardwareAvc = await hardwareAvcCheck;
  return { webCodecs, webgl2, maxDimension, video, audioCodec, audioBitrates, hardwareAvc };
}
