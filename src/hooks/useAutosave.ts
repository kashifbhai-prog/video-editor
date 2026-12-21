import { useEffect } from 'react';
import { useUiStore } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';
import { saveProject } from '../services/projectService';

/** Below this many seconds, autosave runs after each change (debounced) instead of on a timer. */
const ON_CHANGE_MAX = 5;

const autosaveOn = () => useUiStore.getState().autosaveInterval > 0;
const saveIfDirty = () => (useProjectStore.getState().dirty ? saveProject({ silent: true, auto: true }) : Promise.resolve(true));

/**
 * Saves the project automatically when there are unsaved changes:
 *  - "after every change" (default): a couple of seconds after the last edit, so a burst
 *    of edits (dragging a slider) is one save;
 *  - every minute / 5 minutes: on a timer.
 * In both modes the work is also saved the moment the tab is hidden or closed.
 * Nothing runs until `ready` (the saved project has been restored), so the empty
 * start-up document can never overwrite it.
 */
export function useAutosave(ready: boolean) {
  const interval = useUiStore((s) => s.autosaveInterval);

  useEffect(() => {
    if (!ready || !interval) return;
    if (interval <= ON_CHANGE_MAX) {
      let timer = 0;
      const schedule = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          // Still busy (an import running)? Try again a little later.
          void saveIfDirty().then((ok) => {
            if (!ok && useProjectStore.getState().dirty) schedule();
          });
        }, interval * 1000);
      };
      const unsub = useProjectStore.subscribe((s, prev) => {
        if (s.dirty && (s.document !== prev.document || !prev.dirty)) schedule();
      });
      if (useProjectStore.getState().dirty) schedule();
      return () => {
        unsub();
        window.clearTimeout(timer);
      };
    }
    const id = window.setInterval(() => void saveIfDirty(), interval * 1000);
    return () => window.clearInterval(id);
  }, [ready, interval]);

  // Switching tabs, minimising, or closing: save right away (localStorage writes are synchronous).
  useEffect(() => {
    if (!ready) return;
    const flush = () => {
      if (autosaveOn() && document.visibilityState === 'hidden') void saveIfDirty();
    };
    const onPageHide = () => {
      if (autosaveOn()) void saveIfDirty();
    };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [ready]);
}

/**
 * Warns before leaving the page with unsaved changes. With autosave on, the work
 * is saved first and the warning only appears if that wasn't possible (for
 * example while files are still being imported).
 */
export function useUnsavedChangesGuard() {
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!useProjectStore.getState().dirty) return;
      // saveProject writes synchronously before its first await.
      if (autosaveOn()) void saveProject({ silent: true, auto: true });
      if (useProjectStore.getState().dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);
}
