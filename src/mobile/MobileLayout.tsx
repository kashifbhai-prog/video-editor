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
import { MobilePlayer, PlayerControls, PlayButton, TimeLabel, FullscreenButton } from './MobilePlayer';
import { MobileTimeline } from './MobileTimeline';
import { ClipActionBar, ExportButton, LogoMark, MobileTopBar, MoreButton, ProjectTitle, ToolBar, UndoButton, useClipActions } from './MobileBars';
import { MobileSheetHost } from './MobileSheets';
import { useLandscape, useMobileStore } from './mobileStore';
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
    <div className="m-root flex flex-col overflow-hidden bg-app text-fg" data-testid="m-layout" data-orientation="portrait">
      <MobileTopBar />
      {/* As tall as the video needs at full width, at most ~45% of the screen (vertical videos). */}
      <MobilePlayer className="shrink-0" style={{ height: `min(${(100 / ratio).toFixed(2)}vw + 16px, 45dvh)` }} />
      <PlayerControls />
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1">
          <MobileTimeline />
        </div>
        {count > 0 ? <ClipActionBar /> : <ToolBar />}
        <MobileSheetHost />
      </div>
    </div>
  );
}

/** Landscape: tools on the left, video and timeline in the middle, controls or the open tool on the right. */
function Landscape() {
  const sheet = useMobileStore((s) => s.sheet);
  const { count } = useClipActions();
  return (
    <div className="m-root flex overflow-hidden bg-app text-fg" data-testid="m-layout" data-orientation="landscape">
      <div className="flex w-[68px] shrink-0 flex-col items-center border-r border-line bg-panel pt-2">
        <LogoMark size={30} />
        <div className="mt-1 min-h-0 flex-1">
          <ToolBar vertical />
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <MobilePlayer className="min-h-0 flex-1" />
        <div className="shrink-0 border-t border-line" style={{ height: '44%' }}>
          <MobileTimeline />
        </div>
      </div>
      <aside className="flex w-[min(300px,38vw)] shrink-0 flex-col border-l border-line bg-panel">
        {sheet ? (
          <MobileSheetHost side />
        ) : (
          <div className="m-pad-bottom flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
            <div className="flex items-center gap-1">
              <ProjectTitle className="flex-1" />
              <UndoButton />
              <MoreButton />
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-3">
                <PlayButton size={48} />
                <FullscreenButton />
              </div>
              <TimeLabel />
            </div>
            {count > 0 && <ClipActionBar grid />}
            <div className="mt-auto">
              <ExportButton wide />
            </div>
          </div>
        )}
      </aside>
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
