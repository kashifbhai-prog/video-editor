import type { AspectRatio, AudioExportFormat, ExportPreset, ExportResolution, ExportSettings, ExportVideoCodec, FrameRate } from '../../types';
import { aspectToNumber } from '../../utils/canvas';

export const EXPORT_RESOLUTIONS: { value: ExportResolution; label: string; shortSide: number }[] = [
  { value: '480p', label: '480p', shortSide: 480 },
  { value: '720p', label: '720p HD', shortSide: 720 },
  { value: '1080p', label: '1080p Full HD', shortSide: 1080 },
  { value: '1440p', label: '1440p QHD', shortSide: 1440 },
  { value: '2160p', label: '2160p 4K', shortSide: 2160 },
];

export const EXPORT_FRAME_RATES: FrameRate[] = [24, 25, 30, 50, 60];

/**
 * Longest export the browser can hold: the audio mix alone needs ~1.4 GB per hour and the
 * finished MP4 is kept in memory too, so longer timelines run out of memory.
 */
export const MAX_EXPORT_SECONDS = 60 * 60;

/** Why a timeline is too long to export, or null. */
export function exportTooLongMessage(duration: number, gap: { start: number; length: number }): string | null {
  if (duration <= MAX_EXPORT_SECONDS) return null;
  const fmt = (s: number) => {
    const t = Math.round(s);
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    return h ? `${h} h ${m} min` : `${m} min`;
  };
  let msg = `The video is ${fmt(duration)} long. Exports longer than 60 minutes need more memory than a browser allows – split the project into parts under an hour and export each one.`;
  if (gap.length >= 60) {
    msg += ` Note: the timeline has ${fmt(gap.length)} of empty space starting at ${fmt(gap.start)} – a clip may have been moved far to the right by mistake.`;
  }
  return msg;
}

export const AUDIO_BITRATES = [96_000, 128_000, 160_000, 192_000, 256_000, 320_000];

export const VIDEO_CODEC_LABEL: Record<ExportVideoCodec, string> = { avc: 'H.264 (AVC)', hevc: 'H.265 (HEVC)' };

/** Output pixel size (even dimensions, short side = resolution). */
export function exportSize(aspect: AspectRatio, resolution: ExportResolution) {
  const shortSide = EXPORT_RESOLUTIONS.find((r) => r.value === resolution)!.shortSide;
  const ratio = aspectToNumber(aspect);
  const even = (n: number) => Math.round(n / 2) * 2;
  return ratio >= 1 ? { width: even(shortSide * ratio), height: shortSide } : { width: shortSide, height: even(shortSide / ratio) };
}

/** Bits per pixel per frame for each quality preset (H.264); HEVC needs ~40 % less. */
const BPP: Record<Exclude<ExportPreset, 'custom'>, number> = { draft: 0.05, standard: 0.1, high: 0.2 };

export function presetBitrate(preset: Exclude<ExportPreset, 'custom'>, w: number, h: number, fps: number, codec: ExportVideoCodec) {
  const bps = BPP[preset] * w * h * fps * (codec === 'hevc' ? 0.6 : 1);
  return Math.round(Math.min(120e6, Math.max(500e3, bps)) / 100e3) * 100e3;
}

export const PRESETS: { value: ExportPreset; label: string; description: string }[] = [
  { value: 'draft', label: 'Draft', description: '480p · low bitrate · fast, small file for review' },
  { value: 'standard', label: 'Standard', description: '1080p · balanced bitrate · AAC 160 kbps' },
  { value: 'high', label: 'High quality', description: '1080p · high bitrate · AAC 192 kbps' },
  { value: 'custom', label: 'Custom', description: 'Choose every setting yourself' },
];

/** Applies a preset (custom keeps the current values). */
export function applyPreset(s: ExportSettings, preset: ExportPreset, aspect: AspectRatio): ExportSettings {
  if (preset === 'custom') return { ...s, preset };
  const resolution: ExportResolution = preset === 'draft' ? '480p' : '1080p';
  const { width, height } = exportSize(aspect, resolution);
  return {
    ...s,
    preset,
    resolution,
    videoBitrate: presetBitrate(preset, width, height, s.frameRate, s.videoCodec),
    audioBitrate: preset === 'draft' ? 96_000 : preset === 'standard' ? 160_000 : 192_000,
  };
}

export function defaultExportSettings(projectName: string, fps: FrameRate, aspect: AspectRatio): ExportSettings {
  return applyPreset(
    { preset: 'standard', resolution: '1080p', frameRate: fps, videoCodec: 'avc', videoBitrate: 8e6, audioBitrate: 160_000, fileName: safeFileName(projectName) },
    'standard',
    aspect,
  );
}

export const safeFileName = (name: string) => name.replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 80) || 'export';

export const formatBitrate = (bps: number) => (bps >= 1e6 ? `${(bps / 1e6).toFixed(bps >= 10e6 ? 0 : 1)} Mbps` : `${Math.round(bps / 1e3)} kbps`);

// ---- Audio-only export (MP3 / M4A / WAV) ----------------------------------------

export const AUDIO_FORMATS: { value: AudioExportFormat; label: string; ext: string; mime: string; hint: string }[] = [
  { value: 'mp3', label: 'MP3', ext: 'mp3', mime: 'audio/mpeg', hint: 'Plays everywhere – phones, cars, WhatsApp, music apps' },
  { value: 'm4a', label: 'M4A (AAC)', ext: 'm4a', mime: 'audio/mp4', hint: 'Smaller than MP3 at the same quality – iPhone, iTunes, most players' },
  { value: 'wav', label: 'WAV (lossless)', ext: 'wav', mime: 'audio/wav', hint: 'Uncompressed, best quality for further editing – large files' },
];

/** Bitrates offered for MP3 / M4A (WAV has none). */
export const AUDIO_EXPORT_BITRATES = [128_000, 192_000, 256_000, 320_000];

/** Bitrate of an audio-only export: the saved one if it is offered, else 192 kbps (the video presets use 96/160). */
export const audioExportBitrate = (s: Pick<ExportSettings, 'audioBitrate'>) => (AUDIO_EXPORT_BITRATES.includes(s.audioBitrate) ? s.audioBitrate : 192_000);

export const audioFormatInfo = (f: AudioExportFormat | undefined) => AUDIO_FORMATS.find((x) => x.value === (f ?? 'mp3'))!;

/** Bytes per second of an audio export (WAV: 16-bit stereo 48 kHz). */
export const audioBytesPerSecond = (f: AudioExportFormat | undefined, bitrate: number) => ((f ?? 'mp3') === 'wav' ? 48000 * 2 * 2 : bitrate / 8);
