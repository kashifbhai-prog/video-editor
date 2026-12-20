import { FileSearch } from 'lucide-react';
import { useMediaStore } from '../../store/mediaStore';
import { useProjectStore } from '../../store/projectStore';
import { locateMissingFiles, missingMedia } from '../../services/projectService';
import { openFilePicker } from '../../utils/filePicker';
import type { MediaKind } from '../../types';

/** Lists media of an opened project file that isn't in this browser, with a button to locate it. */
export function MissingMediaNotice({ kind }: { kind?: MediaKind }) {
  const missingList = useMediaStore((s) => s.missing);
  const items = useMediaStore((s) => s.items);
  const doc = useProjectStore((s) => s.document);
  const missing = missingMedia(missingList, items, doc).filter((m) => !kind || m.kind === kind);
  if (!missing.length) return null;

  const names = missing.slice(0, 3).map((m) => m.name);
  return (
    <div className="mb-2.5 rounded-md border border-warning/40 bg-warning/10 p-2.5" data-testid="missing-media">
      <div className="flex items-start gap-2">
        <FileSearch size={15} className="mt-px shrink-0 text-warning" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium text-fg">
            {missing.length} file{missing.length === 1 ? ' is' : 's are'} missing
          </p>
          <p className="mt-0.5 truncate text-[11px] text-fg-muted" title={missing.map((m) => m.name).join('\n')}>
            {names.join(', ')}
            {missing.length > names.length ? ` and ${missing.length - names.length} more` : ''}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => openFilePicker().then(locateMissingFiles)}
        className="mt-2 inline-flex h-6 w-full items-center justify-center rounded-md bg-warning/20 px-2 text-[11px] font-semibold text-fg hover:bg-warning/30"
      >
        Locate files…
      </button>
      <p className="mt-1.5 text-[10px] leading-relaxed text-fg-subtle">
        Choose the original files (you can select several at once). They are matched by name and size.
      </p>
    </div>
  );
}
