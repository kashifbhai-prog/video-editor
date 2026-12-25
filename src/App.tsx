import { lazy, Suspense, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { EditorLayout } from './components/layout/EditorLayout';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useAutosave, useUnsavedChangesGuard } from './hooks/useAutosave';
import { useResponsivePanels } from './hooks/useResponsivePanels';
import { useGlobalFileDrop } from './hooks/useGlobalFileDrop';
import { useSequenceSync } from './hooks/useSequenceSync';
import { restoreProject } from './services/projectService';
import { isMobileLayout } from './mobile/mobileStore';

// Phones get their own layout, loaded only there (the desktop editor never downloads it).
const MobileLayout = lazy(() => import('./mobile/MobileLayout'));
const mobile = isMobileLayout();

let restorePromise: Promise<boolean> | null = null;

export default function App() {
  const [ready, setReady] = useState(false);

  useKeyboardShortcuts();
  useAutosave(ready);
  useUnsavedChangesGuard();
  useResponsivePanels();
  useGlobalFileDrop();
  useSequenceSync();

  useEffect(() => {
    // Guarded so StrictMode's double effect run restores only once.
    restorePromise ??= restoreProject().catch(() => false);
    restorePromise.finally(() => setReady(true));
  }, []);

  const loading = (
    <div className="flex h-full items-center justify-center gap-2 bg-app text-[12px] text-fg-muted">
      <Loader2 size={16} className="animate-spin" />
      Loading project…
    </div>
  );
  if (!ready) return loading;
  if (mobile) {
    return (
      <Suspense fallback={loading}>
        <MobileLayout />
      </Suspense>
    );
  }
  return <EditorLayout />;
}
