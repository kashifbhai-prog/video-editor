import { create } from 'zustand';
import { useProjectStore } from '../store/projectStore';
import { mediaBlob, useMediaStore } from '../store/mediaStore';
import { previewEngine } from '../engine/previewEngine';
import type { ExportCapabilities } from '../engine/export/capabilities';
import { defaultExportSettings } from '../engine/export/exportSettings';
import type { ExportProgress, ExportResult } from '../engine/export/exporter';
import { track } from './analytics';
import { mediaStorage } from '../utils/storage';
import type { ExportSettings } from '../types';

// ---------------------------------------------------------------------------
// Export job state + controller. The rendered file lives only as a Blob /
// object URL here (never in the project document or storage); the URL is
// revoked when the result is dismissed or replaced.
// ---------------------------------------------------------------------------

export type ExportStatus = 'idle' | 'running' | 'done' | 'error' | 'cancelled';

interface ExportState {
  settings: ExportSettings | null;
  capabilities: ExportCapabilities | null;
  probing: boolean;
  status: ExportStatus;
  progress: ExportProgress | null;
  startedAt: number;
  error: string | null;
  result: (ExportResult & { url: string }) | null;
}

export const useExportStore = create<ExportState>()(() => ({
  settings: null,
  capabilities: null,
  probing: false,
  status: 'idle',
  progress: null,
  startedAt: 0,
  error: null,
  result: null,
}));

let controller: AbortController | null = null;

export function getExportSettings(): ExportSettings {
  const s = useExportStore.getState().settings;
  if (s) return s;
  const { document: doc } = useProjectStore.getState();
  const d = defaultExportSettings(doc.name, doc.canvas.frameRate, doc.canvas.aspectRatio);
  useExportStore.setState({ settings: d });
  return d;
}

export function setExportSettings(patch: Partial<ExportSettings>) {
  useExportStore.setState({ settings: { ...getExportSettings(), ...patch } });
  useProjectStore.getState().markDirty();
}

/** Restores settings saved with a project (or resets to defaults for a new project). */
export function loadExportSettings(s: ExportSettings | undefined) {
  useExportStore.setState({ settings: s ?? null });
}

export async function refreshCapabilities() {
  const { document: doc } = useProjectStore.getState();
  useExportStore.setState({ probing: true });
  try {
    // The export engine (Mediabunny + encoders) is loaded on demand to keep the editor bundle small.
    const { probeExportCapabilities } = await import('../engine/export/capabilities');
    const capabilities = await probeExportCapabilities(doc.canvas.aspectRatio, getExportSettings().frameRate);
    useExportStore.setState({ capabilities });
  } finally {
    useExportStore.setState({ probing: false });
  }
}

const onBeforeUnload = (e: BeforeUnloadEvent) => {
  e.preventDefault();
  e.returnValue = '';
};

export async function startExport() {
  const st = useExportStore.getState();
  if (st.status === 'running') return;
  clearExportResult();
  const settings = getExportSettings();
  const audioCodec = st.capabilities?.audioCodec ?? null;
  previewEngine.pause();
  controller = new AbortController();
  useExportStore.setState({ status: 'running', error: null, progress: { stage: 'prepare', progress: 0, frame: 0, frames: 0 }, startedAt: performance.now() });
  window.addEventListener('beforeunload', onBeforeUnload);
  const audioOnly = settings.output === 'audio';
  // Audio-only exports are reported as resolution "audio" with the file format as codec.
  const resolution = audioOnly ? 'audio' : settings.resolution;
  const codec = audioOnly ? (settings.audioFormat ?? 'mp3') : settings.videoCodec;
  track('export_start', { resolution, fps: audioOnly ? 0 : settings.frameRate, codec });
  try {
    await ensureMediaReadable();
    const common = {
      doc: useProjectStore.getState().document,
      media: useMediaStore.getState().items,
      settings,
      signal: controller.signal,
      onProgress: (progress: ExportProgress) => useExportStore.setState({ progress }),
    };
    const result = audioOnly
      ? await (await import('../engine/export/audioExport')).runAudioExport(common)
      : await (await import('../engine/export/exporter')).runExport({ ...common, audioCodec });
    useExportStore.setState({ status: 'done', result: { ...result, url: URL.createObjectURL(result.blob) } });
    track('export_complete', { resolution: audioOnly ? 'audio' : `${result.width}x${result.height}`, fps: result.frameRate, codec: audioOnly ? codec : result.videoCodec, seconds: Math.round(result.duration) });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      useExportStore.setState({ status: 'cancelled' });
      track('export_cancelled', { resolution });
    } else {
      const message = err instanceof Error ? err.message : String(err);
      useExportStore.setState({ status: 'error', error: message });
      // Only the error text (no file names / project content); GA limits parameters to 100 characters.
      track('export_failed', { resolution, codec, reason: message.replace(/["'][^"']*["']/g, '…').slice(0, 100) });
    }
  } finally {
    controller = null;
    window.removeEventListener('beforeunload', onBeforeUnload);
  }
}

/** Reads the first bytes only: a moved / changed original makes this throw ("Failed to fetch"). */
async function canRead(src: string | Blob): Promise<boolean> {
  try {
    const stream = typeof src === 'string' ? (await fetch(src)).body : src.slice(0, 64 * 1024).stream();
    if (!stream) return false;
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel().catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

/**
 * An imported file stops being readable when the original is moved, renamed or edited on disk.
 * Re-link such media to the copy kept in the browser's storage; if there is none, name the file.
 */
async function ensureMediaReadable() {
  const doc = useProjectStore.getState().document;
  const used = new Set(Object.values(doc.clips).filter((c) => !c.text).map((c) => c.mediaId));
  const unreadable: string[] = [];
  for (const m of useMediaStore.getState().items) {
    if (!used.has(m.id) || m.status !== 'ready' || (await canRead(mediaBlob(m.id) ?? m.url))) continue;
    // Storage can stall (e.g. another tab blocks the database): never let that hang the export.
    const rec = await Promise.race([
      mediaStorage.get(m.id).catch(() => undefined),
      new Promise<undefined>((resolve) => setTimeout(resolve, 5000)),
    ]);
    if (rec?.blob && (await canRead(rec.blob))) useMediaStore.getState().relink(m.id, rec.blob);
    else unreadable.push(`"${m.name}"`);
  }
  if (unreadable.length) {
    throw new Error(
      `The original file was moved, renamed or changed after import, so it can no longer be read: ${unreadable.join(', ')}. Import it again and replace the clip.`,
    );
  }
}

export function cancelExport() {
  controller?.abort();
}

/** Releases the rendered file (object URL + blob). */
export function clearExportResult() {
  const r = useExportStore.getState().result;
  if (r) URL.revokeObjectURL(r.url);
  useExportStore.setState({ result: null, status: useExportStore.getState().status === 'running' ? 'running' : 'idle', error: null, progress: null });
}
