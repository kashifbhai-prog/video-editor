import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { ArrowLeftRight, Plus } from 'lucide-react';
import { useProjectStore } from '../store/projectStore';
import { useMediaStore } from '../store/mediaStore';
import { pxPerSecond, useUiStore } from '../store/uiStore';
import { usePlaybackStore } from '../store/playbackStore';
import { previewEngine } from '../engine/previewEngine';
import { clipEnd, sequenceDuration } from '../engine/timelineModel';
import { selectClips } from '../services/editingService';
import { TimelineClip } from '../components/timeline/TimelineClip';
import { useClipDrag, type ClipDragMode } from '../components/timeline/useClipDrag';
import { useDragStore } from '../components/timeline/dragStore';
import { TRACK_ICON } from '../components/timeline/timelineConfig';
import { useElementSize } from '../hooks/useElementSize';
import type { Clip, Track, Transition, TrackType } from '../types';
import { cn } from '../utils/cn';
import { useMobileStore } from './mobileStore';

// ---------------------------------------------------------------------------
// Touch timeline (CapCut-style): the playhead stays in the middle and the clips
// scroll under it – scrolling is seeking. Tap a clip to select it, press and
// hold to drag it, drag the big handles of the selected clip to trim it, pinch
// with two fingers to zoom.
// ---------------------------------------------------------------------------

const GUTTER = 36;
const RULER_H = 22;
const ROW_GAP = 6;
const ROW_H: Record<TrackType, number> = { video: 60, overlay: 42, text: 34, audio: 42 };
const HANDLE_W = 20;
const LONG_PRESS_MS = 380;
const MOVE_SLOP_PX = 8;
const TICK_STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];

/** Ticks every `step` seconds, at least ~56px apart. */
function Ruler({ pps, length }: { pps: number; length: number }) {
  const step = TICK_STEPS.find((s) => s * pps >= 56) ?? 600;
  const count = Math.floor(length / step) + 1;
  const label = (t: number) => (t >= 60 ? `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}` : `${t}s`);
  return (
    <div className="relative" style={{ height: RULER_H }}>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className="absolute top-0 h-full border-l border-line pl-1 pt-1 text-[10px] leading-none text-fg-subtle"
          style={{ left: i * step * pps }}
        >
          {label(i * step)}
        </span>
      ))}
    </div>
  );
}

/** `bottomInset`: px at the bottom covered by something floating (the Netlify badge). */
export function MobileTimeline({ bottomInset = 0 }: { bottomInset?: number }) {
  const doc = useProjectStore((s) => s.document);
  const media = useMediaStore((s) => s.items);
  const zoom = useUiStore((s) => s.timelineZoom);
  const selection = useUiStore((s) => s.selection);
  const previews = useDragStore((s) => s.previews);
  const pps = pxPerSecond(zoom);
  const drag = useClipDrag(pps);

  const outerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(outerRef);
  // Content starts and ends half a screen away, so time 0 and the end can reach the playhead.
  const padLeft = Math.max(0, width / 2 - GUTTER);
  const padRight = width / 2;

  const selectedIds = useMemo(() => new Set(selection.kind === 'clips' ? selection.ids : []), [selection]);
  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media]);
  const duration = sequenceDuration(doc);
  const length = duration + 1;
  const laneW = length * pps;

  // ---- Scrolling ⇄ playhead ------------------------------------------------
  const lastSet = useRef(-1);
  const frame = useRef(0);
  const timelineTime = usePlaybackStore((s) => s.timelineTime);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const target = Math.round(timelineTime * pps);
    if (Math.abs(el.scrollLeft - target) > 1) {
      lastSet.current = target;
      el.scrollLeft = target;
    }
  }, [timelineTime, pps, padLeft]);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Our own scroll (following playback / zoom) – nothing to do.
    if (Math.abs(el.scrollLeft - lastSet.current) <= 1) return;
    lastSet.current = -1;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const t = Math.min(duration, Math.max(0, el.scrollLeft / pps));
      useUiStore.getState().showTimeline();
      previewEngine.seek(t);
    });
  }, [duration, pps]);

  // Touching the timeline pauses playback (so the finger takes over the playhead).
  const onTouchStartCapture = () => {
    if (usePlaybackStore.getState().isPlaying) previewEngine.pause();
  };

  // ---- Pinch to zoom ---------------------------------------------------------
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let start: { d: number; zoom: number } | null = null;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const onStart = (e: TouchEvent) => {
      if (e.touches.length === 2) start = { d: dist(e.touches), zoom: useUiStore.getState().timelineZoom };
    };
    const onMove = (e: TouchEvent) => {
      if (!start || e.touches.length !== 2) return;
      e.preventDefault();
      useUiStore.getState().setTimelineZoom(start.zoom * (dist(e.touches) / start.d));
    };
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) start = null;
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  // ---- Clip gestures ---------------------------------------------------------
  /** Blocks native scrolling while a clip is being dragged with a finger. */
  const blockScroll = useRef(false);
  useEffect(() => {
    const stop = (e: TouchEvent) => {
      if (blockScroll.current && e.cancelable) e.preventDefault();
    };
    window.addEventListener('touchmove', stop, { passive: false });
    return () => window.removeEventListener('touchmove', stop);
  }, []);

  const onClipPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>, clipId: string, mode: ClipDragMode) => {
      // Mouse / pen (tablets with a stylus, testing on a computer): desktop behaviour.
      if (e.pointerType === 'mouse') return drag(e, clipId, mode);
      // A finger: a quick tap selects (see the lane's click), press and hold drags.
      const el = (e.currentTarget as HTMLElement).closest<HTMLElement>('[data-clip-id]') ?? (e.currentTarget as HTMLElement);
      const { clientX, clientY, pointerId } = e;
      let timer = 0;
      const cleanup = () => {
        window.clearTimeout(timer);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', cleanup);
        window.removeEventListener('pointercancel', cleanup);
      };
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId === pointerId && Math.hypot(ev.clientX - clientX, ev.clientY - clientY) > MOVE_SLOP_PX) cleanup();
      };
      timer = window.setTimeout(() => {
        cleanup();
        navigator.vibrate?.(12);
        blockScroll.current = true;
        const release = () => {
          blockScroll.current = false;
          window.removeEventListener('pointerup', release);
          window.removeEventListener('pointercancel', release);
        };
        window.addEventListener('pointerup', release);
        window.addEventListener('pointercancel', release);
        // The shared drag logic (snapping, magnet, moving between tracks) from the desktop timeline.
        const synthetic = {
          button: 0,
          ctrlKey: false,
          metaKey: false,
          shiftKey: false,
          clientX,
          clientY,
          pointerId,
          currentTarget: el,
          stopPropagation: () => {},
        } as unknown as React.PointerEvent<HTMLElement>;
        drag(synthetic, clipId, 'move');
      }, LONG_PRESS_MS);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', cleanup);
      window.addEventListener('pointercancel', cleanup);
    },
    [drag],
  );

  const onTrimDown = (e: React.PointerEvent<HTMLElement>, clipId: string, mode: ClipDragMode) => {
    e.preventDefault();
    blockScroll.current = true;
    const release = () => {
      blockScroll.current = false;
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    drag(e, clipId, mode);
  };

  /** Taps: on a clip select it, on empty space clear the selection. */
  const onLaneClick = (e: React.MouseEvent) => {
    const clipEl = (e.target as HTMLElement).closest<HTMLElement>('[data-clip-id]');
    const id = clipEl?.dataset.clipId;
    if (id) {
      selectClips([id]);
      // Tapping a text clip opens its words, ready to edit.
      if (useProjectStore.getState().document.clips[id]?.text && useMobileStore.getState().sheet !== 'edit') useMobileStore.getState().openSheet('edit');
    }
    else useUiStore.getState().setSelection({ kind: 'none' });
  };

  // Clips per track with live drag previews applied (a dragged clip may change track).
  const clipsByTrack = useMemo(() => {
    const map = new Map<string, Clip[]>();
    for (const c of Object.values(doc.clips)) {
      const p = previews[c.id];
      const shown = p ? { ...c, ...p } : c;
      const list = map.get(shown.trackId) ?? [];
      list.push(shown);
      map.set(shown.trackId, list);
    }
    return map;
  }, [doc.clips, previews]);

  const dragging = Object.keys(previews).length > 0;
  const single = selection.kind === 'clips' && selection.ids.length === 1 ? selection.ids[0] : null;
  const mainTrack = doc.tracks.find((t) => t.isMain);
  const mainEnd = mainTrack ? Math.max(0, ...(clipsByTrack.get(mainTrack.id) ?? []).map(clipEnd)) : 0;

  // A short timeline (landscape) can't show every track: keep the main video
  // track in view instead of the empty text/overlay rows above it.
  const mainIndex = mainTrack ? doc.tracks.indexOf(mainTrack) : -1;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || mainIndex < 0) return;
    const fit = () => {
      let top = RULER_H;
      for (let i = 0; i < mainIndex; i++) top += ROW_GAP + ROW_H[doc.tracks[i].type];
      const bottom = top + ROW_GAP + ROW_H.video + 4;
      const visible = el.clientHeight - bottomInset;
      // Never scroll the track's top under the sticky ruler: a whole track
      // partly under the badge beats half a track.
      if (bottom > el.scrollTop + visible) el.scrollTop = Math.min(bottom - visible, top + ROW_GAP - RULER_H);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
    // Only on layout changes, not on every edit: the user may have scrolled on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainIndex, bottomInset]);

  return (
    <div ref={outerRef} className="relative h-full min-h-0 overflow-hidden bg-timeline" data-testid="m-timeline">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        onTouchStartCapture={onTouchStartCapture}
        onPointerDownCapture={(e) => e.pointerType === 'mouse' && onTouchStartCapture()}
        onContextMenuCapture={(e) => {
          // A long press is "drag", not the desktop right-click menu.
          e.preventDefault();
          e.stopPropagation();
        }}
        className="no-scrollbar h-full overflow-auto overscroll-contain"
        data-testid="m-timeline-scroll"
      >
        <div style={{ width: GUTTER + padLeft + laneW + padRight, paddingBottom: 12 + bottomInset }} className="relative">
          {/* Ruler */}
          <div className="sticky top-0 z-20 flex border-b border-line bg-timeline">
            <div className="sticky left-0 z-10 shrink-0 bg-timeline" style={{ width: GUTTER }} />
            <div className="shrink-0" style={{ width: padLeft }} />
            <Ruler pps={pps} length={length} />
          </div>

          {doc.tracks.map((track) => {
            const h = ROW_H[track.type];
            const Icon = TRACK_ICON[track.type];
            const clips = clipsByTrack.get(track.id) ?? [];
            return (
              <div key={track.id} className="flex" style={{ height: h, marginTop: ROW_GAP }}>
                <div
                  className={cn('sticky left-0 z-10 flex shrink-0 items-center justify-center bg-timeline text-fg-subtle', track.hidden && 'opacity-40')}
                  style={{ width: GUTTER }}
                  title={track.name}
                >
                  <Icon size={15} />
                </div>
                <div className="shrink-0" style={{ width: padLeft }} onClick={onLaneClick} />
                <div
                  className="relative shrink-0"
                  style={{ width: laneW + padRight }}
                  data-lane-track-id={track.id}
                  onClick={onLaneClick}
                >
                  {clips.map((clip) => (
                    <TimelineClip
                      key={clip.id}
                      clip={clip}
                      media={mediaById.get(clip.mediaId)}
                      trackType={track.type}
                      height={h}
                      pps={pps}
                      selected={selectedIds.has(clip.id)}
                      locked={track.locked}
                      dragging={!!previews[clip.id]}
                      onPointerDown={onClipPointerDown}
                    />
                  ))}
                  {clips.map((clip) =>
                    clip.id === single && !track.locked ? (
                      <TrimHandles key={`h-${clip.id}`} clip={clip} pps={pps} height={h} onDown={onTrimDown} />
                    ) : null,
                  )}
                  {!dragging && (track.type === 'video' || track.type === 'overlay') && !track.locked && (
                    <CutMarkers clips={clips} track={track} pps={pps} height={h} transitions={doc.transitions} />
                  )}
                  {track.isMain && (
                    <button
                      type="button"
                      aria-label="Add video or photos"
                      data-testid="m-add-main"
                      onClick={(e) => {
                        e.stopPropagation();
                        useMobileStore.getState().openSheet('media');
                      }}
                      className="absolute top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg bg-fg text-app active:scale-95"
                      style={{ left: mainEnd * pps + 10 }}
                    >
                      <Plus size={20} strokeWidth={2.5} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* The playhead: fixed in the middle, the timeline moves under it. */}
      <div className="pointer-events-none absolute bottom-0 top-0 z-30 w-0.5 -translate-x-1/2 bg-white" style={{ left: width / 2 }} data-testid="m-playhead">
        <div className="absolute -left-[5px] top-0 h-0 w-0 border-x-[6px] border-t-[8px] border-x-transparent border-t-white" />
      </div>
    </div>
  );
}

/** Big, finger-sized trim handles on both ends of the selected clip. */
function TrimHandles({
  clip,
  pps,
  height,
  onDown,
}: {
  clip: Clip;
  pps: number;
  height: number;
  onDown: (e: React.PointerEvent<HTMLElement>, clipId: string, mode: ClipDragMode) => void;
}) {
  const left = clip.start * pps;
  const right = clipEnd(clip) * pps;
  const handle = 'absolute top-0 z-[8] flex touch-none items-center justify-center bg-white';
  return (
    <>
      <div
        role="slider"
        aria-label="Trim start"
        data-testid="m-trim-left"
        className={cn(handle, 'rounded-l-md')}
        style={{ left: left - HANDLE_W, width: HANDLE_W, height: height - 4, top: 2 }}
        onPointerDown={(e) => onDown(e, clip.id, 'trim-left')}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="h-5 w-1 rounded-full bg-black/70" />
      </div>
      <div
        role="slider"
        aria-label="Trim end"
        data-testid="m-trim-right"
        className={cn(handle, 'rounded-r-md')}
        style={{ left: right, width: HANDLE_W, height: height - 4, top: 2 }}
        onPointerDown={(e) => onDown(e, clip.id, 'trim-right')}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="h-5 w-1 rounded-full bg-black/70" />
      </div>
    </>
  );
}

/**
 * A button on every cut (two touching clips): tap it to pick a transition for
 * that cut – the phone version of dragging a transition onto the cut.
 */
function CutMarkers({
  clips,
  track,
  pps,
  height,
  transitions,
}: {
  clips: Clip[];
  track: Track;
  pps: number;
  height: number;
  transitions: Record<string, Transition> | undefined;
}) {
  const openCut = useMobileStore((s) => s.openCut);
  const sorted = [...clips].sort((a, b) => a.start - b.start);
  const cuts: { from: Clip; to: Clip; tr?: Transition }[] = [];
  for (let i = 0; i + 1 < sorted.length; i++) {
    const from = sorted[i];
    const to = sorted[i + 1];
    if (Math.abs(clipEnd(from) - to.start) > 1e-3) continue;
    const tr = Object.values(transitions ?? {}).find((t) => t.fromClipId === from.id && t.toClipId === to.id);
    cuts.push({ from, to, tr });
  }
  return (
    <>
      {cuts.map(({ from, to, tr }) => (
        <button
          key={`${from.id}-${to.id}`}
          type="button"
          aria-label={tr ? 'Change transition' : 'Add transition'}
          data-testid="m-cut"
          data-cut={`${from.id}|${to.id}`}
          data-has-transition={tr ? 'yes' : 'no'}
          onClick={(e) => {
            e.stopPropagation();
            useUiStore.getState().setSelection(tr ? { kind: 'transition', id: tr.id } : { kind: 'none' });
            openCut({ fromId: from.id, toId: to.id });
          }}
          className={cn(
            'absolute z-[9] flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md border-2 shadow-md shadow-black/40 active:scale-95',
            tr ? 'border-white bg-accent text-white' : 'border-black/30 bg-white text-black',
          )}
          style={{ left: to.start * pps, top: height / 2 - (track.type === 'video' ? 6 : 0) }}
        >
          <ArrowLeftRight size={14} strokeWidth={2.5} />
        </button>
      ))}
    </>
  );
}
