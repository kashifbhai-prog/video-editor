import { useEffect, useState } from 'react';
import { useUiStore } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';
import { aspectToNumber } from '../utils/canvas';
import { Toaster } from '../components/controls/Toaster';
import { SettingsDialog } from '../components/layout/SettingsDialog';
import { FeedbackDialog } from '../components/layout/FeedbackDialog';
import { OpenProjectDialog } from '../components/layout/OpenProjectDialog';
import { NewProjectDialog } from '../components/layout/NewProjectDialog';
import { ExportDialog } from '../components/layout/ExportDialog';
import { MobilePlayer, PlayerControls, TimeLabel, FullscreenButton } from './MobilePlayer';
import { ActionWheel } from './ActionWheel';
import { Check } from 'lucide-react';
import { MobileTimeline } from './MobileTimeline';
import { ClipActionBar, ExportButton, LogoMark, MobileTopBar, MoreButton, ProjectTitle, SupportButton, ToolBar, UndoButton, useClipActions } from './MobileBars';
import { MobileSheetHost } from './MobileSheets';
import { BADGE_SPACE, useLandscape, useMobileStore } from './mobileStore';
import { cn } from '../utils/cn';
import { CanvasSetup, canvasSetupDone } from './CanvasSetup';
import { fitClip } from '../services/advancedEditing';
import { useMediaStore } from '../store/mediaStore';
import './mobile.css';

function Dialogs() {
  const dialog = useUiStore((s) => s.dialog);
  return (
    <>
      {dialog === 'settings' && <SettingsDialog />}
      {dialog === 'export' && <ExportDialog />}
      {dialog === 'feedback' && <FeedbackDialog />}
      {dialog === 'newProject' && <NewProjectDialog />}
      {dialog === 'openProject' && <OpenProjectDialog />}
      {/* Messages appear under the top bar: at the bottom they would cover the tools. */}
      <div className="m-toaster">
        <Toaster />
      </div>
    </>
  );
}

/** Portrait: top bar, video, controls, timeline, tools along the bottom. */
function Portrait() {
  const { count } = useClipActions();
  const ratio = useProjectStore((s) => aspectToNumber(s.document.canvas.aspectRatio));
  return (
    <div className={cn('m-root relative flex flex-col overflow-hidden bg-app text-fg', BADGE_SPACE && 'm-badge')} data-testid="m-layout" data-orientation="portrait">
      <MobileTopBar />
      {/* As tall as the video needs at full width, at most ~45% of the screen (vertical videos). */}
      <MobilePlayer className="shrink-0" style={{ height: `min(${(100 / ratio).toFixed(2)}vw + 16px, 45dvh)` }} />
      <PlayerControls />
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1">
          <MobileTimeline />
        </div>
        {count > 0 ? <ClipActionBar /> : <ToolBar />}
      </div>
      {/* Open tools rise from the bottom over the lower half of the screen, below the top bar. */}
      <div className="m-sheet-zone pointer-events-none absolute inset-x-0 bottom-0 z-30" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 52px)' }}>
        <MobileSheetHost />
      </div>
    </div>
  );
}

/**
 * Landscape (KineMaster style): tools down the left; a large video with the
 * play wheel beside it; the timeline across the full width underneath. An open
 * tool slides in over the right-hand side.
 */
function Landscape() {
  const sheet = useMobileStore((s) => s.sheet);
  const { count } = useClipActions();
  return (
    <div className={cn('m-root flex overflow-hidden bg-app text-fg', BADGE_SPACE && 'm-badge')} data-testid="m-layout" data-orientation="landscape">
      <div className="flex w-[68px] shrink-0 flex-col items-center border-r border-line bg-panel pt-2">
        <LogoMark size={30} />
        <div className="mt-1 min-h-0 flex-1">
          <ToolBar vertical />
        </div>
      </div>
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1">
          <div className="relative flex min-w-0 flex-1">
            <MobilePlayer className="min-w-0 flex-1" />
            <TimeLabel className="pointer-events-none absolute bottom-1.5 left-2 rounded-md bg-black/60 px-1.5 py-0.5 text-white/70 [&_b]:text-white" />
            <div className="absolute bottom-0 right-0">
              <FullscreenButton />
            </div>
          </div>
          <aside className="flex w-[min(260px,34vw)] shrink-0 flex-col border-l border-line bg-panel">
            <div className="flex h-11 shrink-0 items-center gap-0.5 pl-2.5 pr-1.5">
              {count > 0 ? (
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    data-testid="m-act-done"
                    aria-label="Done"
                    title="Done"
                    onClick={() => useUiStore.getState().setSelection({ kind: 'none' })}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-panel-3 active:bg-hover"
                  >
                    <Check size={19} />
                  </button>
                </div>
              ) : (
                <ProjectTitle className="min-w-0 flex-1" />
              )}
              <SupportButton compact />
              <UndoButton />
              <MoreButton />
              <ExportButton />
            </div>
            <ActionWheel className="min-h-0 flex-1 px-2 pb-2" />
          </aside>
        </div>
        <div className="shrink-0 border-t border-line" style={{ height: '34%' }}>
          {/* The Netlify badge sits over the timeline's bottom-right corner: tracks can scroll above it. */}
          <MobileTimeline bottomInset={BADGE_SPACE ? 64 : 0} />
        </div>
        {sheet && (
          <div className="m-badge-sheet absolute inset-y-0 right-0 z-30 flex w-[min(300px,40vw)] flex-col shadow-[-14px_0_40px_rgb(0_0_0/0.45)]">
            <MobileSheetHost side />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * A new, empty project starts with the shape screen. Projects that already have
 * clips (or went through it) open straight in the editor.
 */
function useCanvasSetup(): [boolean, () => void] {
  const projectId = useProjectStore((s) => s.projectId);
  const empty = useProjectStore((s) => Object.keys(s.document.clips).length === 0);
  const [doneFor, setDoneFor] = useState<string | null>(null);
  const show = empty && doneFor !== projectId && !canvasSetupDone(projectId);
  return [show, () => setDoneFor(projectId)];
}

/**
 * A text added from the Text sheet goes straight to its words and styling
 * ("Edit text"), selected, so the user can type right away.
 */
function useEditNewText() {
  useEffect(() => {
    const textIds = (doc: { clips: Record<string, { text?: unknown }> }) => new Set(Object.keys(doc.clips).filter((id) => doc.clips[id].text));
    let known = textIds(useProjectStore.getState().document);
    return useProjectStore.subscribe((state) => {
      const now = textIds(state.document);
      const added = [...now].filter((id) => !known.has(id));
      known = now;
      // Only for texts added from the Text sheet (not undo/redo or paste).
      if (added.length !== 1 || useMobileStore.getState().sheet !== 'text') return;
      useUiStore.getState().setSelection({ kind: 'clips', ids: added });
      useMobileStore.setState({ sheet: 'edit' });
    });
  }, []);
}

/** After the shape screen with "Fill the frame": the first videos added cover the frame. */
function useFillNextClips() {
  const clipCount = useProjectStore((s) => Object.keys(s.document.clips).length);
  useEffect(() => {
    if (!clipCount || !useMobileStore.getState().fillNextClips) return;
    useMobileStore.setState({ fillNextClips: false });
    const { document: doc, transaction } = useProjectStore.getState();
    const main = doc.tracks.find((t) => t.isMain);
    const items = useMediaStore.getState().items;
    const visuals = Object.values(doc.clips).filter((c) => c.trackId === main?.id && !c.text && items.find((m) => m.id === c.mediaId)?.kind !== 'audio');
    if (visuals.length) transaction(() => visuals.forEach((c) => fitClip(c.id, 'cover')));
  }, [clipCount]);
}

export default function MobileLayout() {
  const landscape = useLandscape();
  const [setup, closeSetup] = useCanvasSetup();
  useFillNextClips();
  useEditNewText();
  // A finished tool closes when the user starts something else (e.g. selecting a clip).
  const selection = useUiStore((s) => s.selection);
  useEffect(() => {
    const { sheet, closeSheet } = useMobileStore.getState();
    if (sheet === 'speed' || sheet === 'volume' || sheet === 'edit' || sheet === 'filters' || sheet === 'transition') {
      if (selection.kind !== 'clips') closeSheet();
    }
  }, [selection]);
  return (
    <>
      {landscape ? <Landscape /> : <Portrait />}
      {setup && <CanvasSetup onDone={closeSetup} />}
      <Dialogs />
    </>
  );
}
