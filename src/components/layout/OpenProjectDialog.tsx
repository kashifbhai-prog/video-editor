import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';
import { openProjectFile, usePendingProjectFile } from '../../services/projectService';
import { Dialog } from '../controls/Dialog';
import { Button } from '../controls/Button';
import { isMobileLayout, useLandscape } from '../../mobile/mobileStore';

/** Confirmation before an opened project file replaces the current project. */
export function OpenProjectDialog() {
  const { file, fileName } = usePendingProjectFile();
  const [busy, setBusy] = useState(false);
  const landscape = useLandscape();
  // Phone in portrait: the dialog is narrow, so the buttons just say No / Yes.
  const short = isMobileLayout() && !landscape;
  const close = () => {
    usePendingProjectFile.setState({ file: null, fileName: '' });
    useUiStore.getState().openDialog(null);
  };

  const confirm = async () => {
    if (!file) return close();
    setBusy(true);
    try {
      await openProjectFile(file);
    } finally {
      close();
    }
  };

  return (
    <Dialog
      title="Open this project?"
      onClose={close}
      width={440}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={busy} autoFocus>
            {short ? 'No' : 'No, keep my project'}
          </Button>
          <Button variant="danger" onClick={() => void confirm()} disabled={busy || !file} data-testid="confirm-open-project">
            {short ? 'Yes' : 'Yes, open it'}
          </Button>
        </>
      }
    >
      <div className="flex gap-3">
        <TriangleAlert size={20} className="mt-0.5 shrink-0 text-warning" aria-hidden />
        <div className="space-y-2 text-[12px] leading-relaxed text-fg">
          <p>
            <strong>"{file?.project.document.name}"</strong> ({fileName}) will replace your current project. The current
            timeline and the media you imported will be removed from this browser.
          </p>
          <p className="text-fg-muted">
            To keep your current work, choose <em>No</em> and download its project file (Export › Project file) or export
            the video first.
          </p>
        </div>
      </div>
    </Dialog>
  );
}
