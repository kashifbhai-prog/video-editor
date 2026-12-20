import { ALL_FORMATS, BlobSource, Input, VideoSampleSink, type VideoSample } from 'mediabunny';
import type { MediaItem, ProjectDocument } from '../../types';
import { buildTimelineSequence, type Sequence } from '../sequence';
import { composeLayers, isItemActive, videoSampleTarget, type MediaContentProvider } from '../composition';
import { GLRenderer } from '../gl/glRenderer';
import { exportSize } from './exportSettings';
import { mediaBlob } from '../../store/mediaStore';
import { matchPreviewColorSpace, retagFrame } from './colorMatch';
import { drawOriented } from './orient';
import { matteEngine } from '../ai/matte';
import { ExportError } from './exporter';

// ---------------------------------------------------------------------------
// Save frame: one picture of the player, rendered like the export (same
// compositor, colour matching and orientation) at the project's resolution.
// ---------------------------------------------------------------------------

const fileOf = async (m: MediaItem) => mediaBlob(m.id) ?? (await (await fetch(m.url)).blob());

/** The decoded frame of `media` at `time` (seconds), upright, as a canvas – or null past the end. */
async function decodeFrame(media: MediaItem, time: number): Promise<OffscreenCanvas | null> {
  const input = new Input({ source: new BlobSource(await fileOf(media)), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode().catch(() => false))) throw new ExportError(`"${media.name}" cannot be decoded in this browser.`);
    const read = (software: boolean) => new VideoSampleSink(track, software ? { hardwareAcceleration: 'prefer-software' } : undefined).getSample(time);
    // As in the export: a failing hardware decoder is retried in software.
    let sample: VideoSample | null = await read(false).catch(() => read(true));
    if (!sample) sample = await new VideoSampleSink(track).getSample(Math.max(0, (await track.computeDuration()) - 0.001));
    if (!sample) return null;
    const colorSpace = await matchPreviewColorSpace(media.url, new VideoSampleSink(track), media.duration ?? 1).catch(() => null);
    const frame = sample.toVideoFrame();
    const tagged = colorSpace ? await retagFrame(frame, colorSpace) : null;
    try {
      const canvas = new OffscreenCanvas(sample.displayWidth, sample.displayHeight);
      drawOriented(canvas.getContext('2d')!, tagged ?? frame, sample.rotation, sample.flip, canvas.width, canvas.height);
      return canvas;
    } finally {
      tagged?.close();
      frame.close();
      sample.close();
    }
  } finally {
    input.dispose();
  }
}

const toPng = async (canvas: HTMLCanvasElement | OffscreenCanvas): Promise<Blob> => {
  const blob =
    canvas instanceof OffscreenCanvas
      ? await canvas.convertToBlob({ type: 'image/png' })
      : await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
  if (!blob) throw new ExportError('The picture could not be created.');
  return blob;
};

/** The timeline frame shown at `time`, rendered at the project's resolution, as PNG. */
export async function renderTimelineFrame(doc: ProjectDocument, media: MediaItem[], time: number): Promise<{ blob: Blob; width: number; height: number }> {
  const fps = doc.canvas.frameRate;
  const { width, height } = exportSize(doc.canvas.aspectRatio, doc.canvas.resolution);
  const mediaById = new Map(media.map((m) => [m.id, m]));
  const seq: Sequence = { ...buildTimelineSequence(doc, mediaById), fps };
  if (seq.duration <= 0) throw new ExportError('The timeline is empty – add clips first.');
  // The export's frame grid: the frame the preview shows at this time (the last one at the very end).
  const frames = Math.max(1, Math.ceil(seq.duration * fps - 1e-6));
  const t = Math.min(frames - 1, Math.max(0, Math.floor(time * fps + 1e-6))) / fps;

  const active = seq.items.filter((it) => it.visible && it.media && it.media.kind !== 'audio' && isItemActive(seq, it, t));
  const missing = active.filter((it) => it.media!.status !== 'ready');
  if (missing.length) throw new ExportError(`The media of "${missing[0].clip.name}" is missing. Locate or re-import it first.`);

  const frameOf = new Map<string, { source: HTMLImageElement | OffscreenCanvas; width: number; height: number; key: string }>();
  for (const it of active) {
    const m = it.media!;
    if (m.kind === 'image') {
      const img = new Image();
      img.src = m.url;
      await img.decode().catch(() => {
        throw new ExportError(`The image "${m.name}" could not be decoded.`);
      });
      frameOf.set(it.clip.id, { source: img, width: img.naturalWidth, height: img.naturalHeight, key: m.id });
    } else {
      const ts = videoSampleTarget(it, t, fps);
      const c = await decodeFrame(m, ts);
      if (c) frameOf.set(it.clip.id, { source: c, width: c.width, height: c.height, key: `${m.id}@${ts.toFixed(3)}` });
    }
  }
  for (const model of new Set(active.filter((it) => it.clip.matte?.enabled).map((it) => it.clip.matte!.model))) {
    await matteEngine.load(model).catch(() => {
      throw new ExportError('The background-removal model could not be loaded. Connect to the internet once, or turn background removal off.');
    });
  }

  const renderer = GLRenderer.create({ preserveDrawingBuffer: true });
  if (!renderer) throw new ExportError('WebGL2 is not available in this browser.');
  try {
    if (Math.max(width, height) > renderer.maxDimension) throw new ExportError(`${width}×${height} exceeds this GPU's limit. Choose a lower project resolution.`);
    const provider: MediaContentProvider = (it) => {
      const f = frameOf.get(it.clip.id);
      if (!f) return null;
      return { type: 'media', source: f.source, width: f.width, height: f.height, dynamic: it.media!.kind !== 'image', key: it.clip.id, frameKey: f.key };
    };
    const layers = composeLayers(seq, t, provider, { strictMatte: true });
    if (!renderer.render({ width, height, background: doc.canvas.backgroundColor, layers })) {
      throw new ExportError('The GPU context was lost (often low graphics memory). Try again.');
    }
    return { blob: await toPng(renderer.canvas), width, height };
  } finally {
    renderer.dispose();
  }
}

/** A frame of a library video (source preview) at its own size, or an image file as PNG. */
export async function renderSourceFrame(media: MediaItem, time: number): Promise<{ blob: Blob; width: number; height: number }> {
  if (media.kind === 'audio') throw new ExportError('Audio has no picture to save.');
  if (media.kind === 'image') {
    const img = new Image();
    img.src = media.url;
    await img.decode();
    const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
    c.getContext('2d')!.drawImage(img, 0, 0);
    return { blob: await toPng(c), width: c.width, height: c.height };
  }
  const c = await decodeFrame(media, time);
  if (!c) throw new ExportError('This frame could not be decoded.');
  return { blob: await toPng(c), width: c.width, height: c.height };
}
