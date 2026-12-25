import { useMediaStore } from '../store/mediaStore';
import { addMediaToTimeline } from '../services/editingService';
import { openFilePicker } from '../utils/filePicker';
import { useMobileStore } from './mobileStore';

/**
 * "Add" on a phone: pick files from the gallery, import them and put them on the
 * timeline straight away (videos and photos one after another on the main track,
 * sounds at the playhead) – there is no drag and drop on a phone.
 */
export async function importAndAdd(accept?: string): Promise<void> {
  const files = await openFilePicker(accept);
  if (!files.length) return;
  useMobileStore.getState().closeSheet();
  const before = new Set(useMediaStore.getState().items.map((m) => m.id));
  await useMediaStore.getState().importFiles(files);
  const added = useMediaStore.getState().items.filter((m) => !before.has(m.id) && m.status === 'ready');
  // Keep the order the files were picked in.
  const order = new Map(files.map((f, i) => [f.name, i]));
  added.sort((a, b) => (order.get(a.name) ?? 0) - (order.get(b.name) ?? 0));
  for (const m of added) addMediaToTimeline(m.id);
}
