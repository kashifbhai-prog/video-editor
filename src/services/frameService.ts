import { create } from 'zustand';
import { useProjectStore } from '../store/projectStore';
import { useMediaStore } from '../store/mediaStore';
import { useUiStore } from '../store/uiStore';
import { usePlaybackStore } from '../store/playbackStore';
import { formatTimecode } from '../utils/format';
import { track } from './analytics';

// ---------------------------------------------------------------------------
// Save frame: downloads the picture the player shows as a PNG, at full quality.
// ---------------------------------------------------------------------------

export const useFrameSaving = create<{ saving: boolean }>(() => ({ saving: false }));

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Saves the frame at the playhead – the timeline (project resolution) or the previewed library
 * item – as a downloaded PNG, and adds it to the Media panel.
 */
export async function saveCurrentFrame() {
  if (useFrameSaving.getState().saving) return;
  const ui = useUiStore.getState();
  const doc = useProjectStore.getState().document;
  const items = useMediaStore.getState().items;
  const time = usePlaybackStore.getState().currentTime;
  const source = ui.previewMode === 'source' ? items.find((m) => m.id === ui.previewMediaId) : undefined;
  const fps = doc.canvas.frameRate;
  useFrameSaving.setState({ saving: true });
  try {
    // Loaded on first use: keeps the export engine out of the editor's start-up bundle.
    const still = await import('../engine/export/still');
    const shot = source ? await still.renderSourceFrame(source, time) : await still.renderTimelineFrame(doc, items, time);
    const base = (source ? source.name.replace(/\.[^.]+$/, '') : doc.name).replace(/[^\w\- ]+/g, '').trim() || 'frame';
    const stamp = source?.kind === 'image' ? '' : ` ${formatTimecode(time, fps).replace(/:/g, '-')}`;
    const fileName = `${base}${stamp}.png`;
    downloadBlob(shot.blob, fileName);
    // Also into the Media panel, ready to drag onto the timeline.
    await useMediaStore.getState().importFiles([new File([shot.blob], fileName, { type: 'image/png' })], { quiet: true });
    ui.notify(`Frame saved as PNG (${shot.width}×${shot.height}) and added to the Media panel.`, 'success');
    track('frame_saved', { from: source ? 'source' : 'timeline', resolution: `${Math.min(shot.width, shot.height)}p` });
  } catch (err) {
    ui.notify(`Could not save the frame: ${err instanceof Error ? err.message : String(err)}`, 'error');
  } finally {
    useFrameSaving.setState({ saving: false });
  }
}
