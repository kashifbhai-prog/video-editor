import { useCallback, useState } from 'react';
import { useUiStore } from '../../store/uiStore';
import { prefsStorage } from '../../utils/storage';
import { cn } from '../../utils/cn';

/** Narrowest widths (px) while dragging; the player always keeps PLAYER_MIN. */
export const PANEL_MIN = { library: 220, properties: 240 } as const;
export const PLAYER_MIN = 320;

type Panel = keyof typeof PANEL_MIN;

/**
 * Vertical splitter between a side panel and the player. Dragging sets the
 * panel's width (the player takes the rest); double-click returns to the even
 * split. Widths are remembered.
 */
export function PanelResizeHandle({ panel }: { panel: Panel }) {
  const setWidth = useUiStore((s) => s.setPanelWidth);
  const [dragging, setDragging] = useState(false);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const el = document.querySelector<HTMLElement>(`[data-panel="${panel}"]`);
      const player = document.querySelector<HTMLElement>('[data-panel="player"]');
      if (!el || !player) return;
      e.preventDefault();
      const startX = e.clientX;
      const startW = el.getBoundingClientRect().width;
      const max = startW + player.getBoundingClientRect().width - PLAYER_MIN;
      const dir = panel === 'library' ? 1 : -1;
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);
      setDragging(true);
      const move = (ev: PointerEvent) => setWidth(panel, Math.max(PANEL_MIN[panel], Math.min(max, startW + dir * (ev.clientX - startX))));
      const up = () => {
        setDragging(false);
        const s = useUiStore.getState();
        prefsStorage.save({ libraryWidth: s.libraryWidth, propertiesWidth: s.propertiesWidth });
        target.removeEventListener('pointermove', move);
        target.removeEventListener('pointerup', up);
      };
      target.addEventListener('pointermove', move);
      target.addEventListener('pointerup', up);
    },
    [panel, setWidth],
  );

  const name = panel === 'library' ? 'left panel' : 'properties panel';
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize the ${name} (double-click to reset)`}
      title="Drag to resize · double-click to reset"
      data-testid={`resize-${panel}`}
      onPointerDown={onPointerDown}
      onDoubleClick={() => {
        setWidth(panel, null);
        const s = useUiStore.getState();
        prefsStorage.save({ libraryWidth: s.libraryWidth, propertiesWidth: s.propertiesWidth });
      }}
      className="group relative z-10 w-px shrink-0 cursor-col-resize bg-line"
    >
      <div className={cn('absolute inset-y-0 -left-1 -right-1 transition-colors', dragging ? 'bg-accent/60' : 'group-hover:bg-accent/40')} />
    </div>
  );
}

/** Horizontal splitter that resizes the timeline height by dragging. */
export function TimelineResizeHandle() {
  const setHeight = useUiStore((s) => s.setTimelineHeight);
  const [dragging, setDragging] = useState(false);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startY = e.clientY;
      const startH = useUiStore.getState().timelineHeight;
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);
      setDragging(true);
      const move = (ev: PointerEvent) => setHeight(startH + (startY - ev.clientY));
      const up = () => {
        setDragging(false);
        prefsStorage.save({ timelineHeight: useUiStore.getState().timelineHeight });
        target.removeEventListener('pointermove', move);
        target.removeEventListener('pointerup', up);
      };
      target.addEventListener('pointermove', move);
      target.addEventListener('pointerup', up);
    },
    [setHeight],
  );

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize timeline (double-click to reset)"
      title="Drag to resize the timeline · double-click to reset"
      onPointerDown={onPointerDown}
      onDoubleClick={() => {
        setHeight(280);
        prefsStorage.save({ timelineHeight: 280 });
      }}
      className="group relative z-10 h-1 shrink-0 cursor-row-resize bg-line"
    >
      <div
        className={cn(
          'absolute inset-x-0 -top-1 -bottom-1 transition-colors',
          dragging ? 'bg-accent/60' : 'group-hover:bg-accent/40',
        )}
      />
    </div>
  );
}
