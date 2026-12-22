import { ALL_FORMATS, AudioBufferSource, BlobSource, BufferTarget, canEncodeAudio, Input, Mp3OutputFormat, Mp4OutputFormat, Output, WavOutputFormat } from 'mediabunny';
import type { ExportSettings, MediaItem, ProjectDocument } from '../../types';
import { buildTimelineSequence } from '../sequence';
import { longestEmptyGap } from '../timelineModel';
import { renderAudioMix } from './audioRender';
import { AUDIO_EXPORT_BITRATES, audioExportBitrate, audioFormatInfo, exportTooLongMessage } from './exportSettings';
import { ExportError, type ExportProgress, type ExportResult } from './exporter';

// ---------------------------------------------------------------------------
// Audio-only export ("video to MP3"): the same offline mixdown as the video
// export (every audible clip, volume, fades, effects, keyframes, track
// volume), encoded as MP3, M4A (AAC) or WAV – all in the browser.
// MP3 has no native WebCodecs encoder, so the WASM LAME encoder of
// @mediabunny/mp3-encoder is loaded on demand (only for MP3 exports).
// ---------------------------------------------------------------------------

let mp3Registered: Promise<boolean> | null = null;
/** Registers the WASM MP3 encoder once (no browser encodes MP3 natively). */
async function ensureMp3Encoder(): Promise<boolean> {
  if (await canEncodeAudio('mp3').catch(() => false)) return true;
  mp3Registered ??= import('@mediabunny/mp3-encoder')
    .then((m) => {
      m.registerMp3Encoder();
      return true;
    })
    .catch(() => false);
  return (await mp3Registered) && (await canEncodeAudio('mp3').catch(() => false));
}

let aacRegistered: Promise<boolean> | null = null;
/** AAC for M4A: the native encoder, or the WASM one (Firefox). */
async function ensureAacEncoder(bitrate: number): Promise<boolean> {
  const cfg = { numberOfChannels: 2, sampleRate: 48000, bitrate };
  if (await canEncodeAudio('aac', cfg).catch(() => false)) return true;
  aacRegistered ??= import('@mediabunny/aac-encoder')
    .then((m) => {
      m.registerAacEncoder();
      return true;
    })
    .catch(() => false);
  return (await aacRegistered) && (await canEncodeAudio('aac', cfg).catch(() => false));
}

/** The highest bitrate ≤ wanted that the AAC encoder accepts (Windows' native AAC stops at 192 kbps). */
async function fitAac(wanted: number): Promise<number> {
  const cfg = { numberOfChannels: 2, sampleRate: 48000 };
  for (const b of [wanted, ...AUDIO_EXPORT_BITRATES.filter((x) => x < wanted).reverse(), 96_000]) {
    if (await canEncodeAudio('aac', { ...cfg, bitrate: b }).catch(() => false)) return b;
  }
  return wanted;
}

const SLICE_SECONDS = 2;

export async function runAudioExport(opts: {
  doc: ProjectDocument;
  media: MediaItem[];
  settings: ExportSettings;
  signal: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}): Promise<ExportResult> {
  const { doc, settings, signal, onProgress } = opts;
  const t0 = performance.now();
  const format = settings.audioFormat ?? 'mp3';
  const info = audioFormatInfo(format);
  const mediaById = new Map(opts.media.map((m) => [m.id, m]));
  const seq = buildTimelineSequence(doc, mediaById);
  if (seq.duration <= 0) throw new ExportError('The timeline is empty – add clips before exporting.');
  const tooLong = exportTooLongMessage(seq.duration, longestEmptyGap(doc));
  if (tooLong) throw new ExportError(tooLong);
  const missing = Object.values(doc.clips).filter((c) => !c.text && mediaById.get(c.mediaId)?.status !== 'ready');
  if (missing.length) {
    throw new ExportError(`Some clips have missing or unreadable media: ${missing.slice(0, 4).map((c) => c.name).join(', ')}${missing.length > 4 ? '…' : ''}. Remove them or re-import the files.`);
  }
  if (!seq.items.some((it) => it.media && it.media.kind !== 'image' && it.audible)) {
    throw new ExportError('There is no sound to export: the timeline has no audible video or audio clips (check muted tracks).');
  }
  const report = (stage: ExportProgress['stage'], p: number) => onProgress({ stage, progress: Math.min(1, p), frame: 0, frames: 0 });
  const check = () => {
    if (signal.aborted) throw new DOMException('Export cancelled', 'AbortError');
  };

  let output: Output | null = null;
  try {
    // ---- Encoder ---------------------------------------------------------------
    report('prepare', 0);
    let codec: 'mp3' | 'aac' | 'pcm-s16';
    let bitrate = audioExportBitrate(settings);
    if (format === 'mp3') {
      if (!(await ensureMp3Encoder())) throw new ExportError('The MP3 encoder could not be loaded. Check your internet connection and try again, or choose M4A or WAV.');
      codec = 'mp3';
    } else if (format === 'm4a') {
      if (!(await ensureAacEncoder(96_000))) throw new ExportError('This browser has no AAC encoder for M4A files. Choose MP3 or WAV.');
      codec = 'aac';
      bitrate = await fitAac(bitrate);
    } else {
      codec = 'pcm-s16';
    }
    check();

    // ---- Mix -------------------------------------------------------------------
    const mix = await renderAudioMix(seq, seq.duration, signal, (f) => report('audio', 0.05 + f * 0.6));
    if (!mix.clips) throw new ExportError('There is no sound to export: none of the clips on the timeline has an audio track.');
    check();

    // ---- Encode ----------------------------------------------------------------
    const fmt = format === 'mp3' ? new Mp3OutputFormat() : format === 'wav' ? new WavOutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' });
    output = new Output({ format: fmt, target: new BufferTarget() });
    const source = new AudioBufferSource(codec === 'pcm-s16' ? { codec } : { codec, bitrate });
    output.addAudioTrack(source);
    await output.start();
    const buf = mix.buffer;
    const slice = Math.round(SLICE_SECONDS * buf.sampleRate);
    for (let pos = 0; pos < buf.length; pos += slice) {
      check();
      const to = Math.min(buf.length, pos + slice);
      const part = new AudioBuffer({ length: to - pos, numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate });
      for (let c = 0; c < buf.numberOfChannels; c++) part.copyToChannel(buf.getChannelData(c).subarray(pos, to), c);
      await source.add(part);
      report('finalize', 0.65 + (to / buf.length) * 0.3);
    }
    source.close();
    await output.finalize();
    const data = (output.target as BufferTarget).buffer;
    output = null;
    if (!data || data.byteLength === 0) throw new ExportError('The encoder produced no data.');
    const blob = new Blob([data], { type: info.mime });

    // ---- Verify ----------------------------------------------------------------
    report('verify', 0.97);
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    let duration = 0;
    let audioCodec = info.label;
    try {
      const track = await input.getPrimaryAudioTrack();
      if (!track) throw new ExportError('Verification failed: the exported file has no audio track.');
      duration = await input.computeDuration();
      audioCodec = (await track.getCodecParameterString().catch(() => null)) ?? track.codec ?? info.label;
    } catch (e) {
      if (e instanceof ExportError) throw e;
      throw new ExportError(`Verification failed: the exported file could not be read back (${e instanceof Error ? e.message : e}).`);
    } finally {
      input.dispose();
    }
    // MP3 / AAC add a few encoder-delay frames; anything further off is a broken file.
    if (Math.abs(duration - seq.duration) > 0.25) {
      throw new ExportError(`Verification failed: the audio lasts ${duration.toFixed(2)} s, expected ${seq.duration.toFixed(2)} s.`);
    }
    report('verify', 1);
    return {
      kind: 'audio',
      blob,
      fileName: `${settings.fileName}.${info.ext}`,
      size: blob.size,
      duration,
      width: 0,
      height: 0,
      frameRate: 0,
      videoCodec: '',
      audioCodec: codec === 'pcm-s16' ? 'PCM 16-bit' : `${audioCodec} · ${Math.round(bitrate / 1000)} kbps`,
      audioSkipped: mix.skipped,
      hardwareEncoding: false,
      renderSeconds: (performance.now() - t0) / 1000,
    };
  } catch (err) {
    if (output) await output.cancel().catch(() => undefined);
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    if (err instanceof ExportError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    if (err instanceof RangeError || /memory|allocation/i.test(msg)) throw new ExportError(`The browser ran out of memory while exporting the audio. Try a shorter export. (${msg})`);
    throw new ExportError(`Audio export failed: ${msg}`);
  }
}
