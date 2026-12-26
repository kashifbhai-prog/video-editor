import { useCallback, useEffect, useMemo, useRef } from 'react';
import { ArrowLeft, Maximize, Pause, Play, Upload } from 'lucide-react';
import { useUiStore } from '../store/uiStore';
import { useMediaStore } from '../store/mediaStore';
import { useProjectStore } from '../store/projectStore';
import { usePlaybackStore } from '../store/playbackStore';
import { previewEngine } from '../engine/previewEngine';
import { setTextInvalidateListener } from '../engine/textRenderer';
import { TransformOverlay } from '../components/preview/TransformOverlay';
import { drawPreviewFrame, QUALITY_FACTOR } from '../components/preview/previewCanvas';
import { SampleVideoButton } from '../components/media/SampleVideoButton';
import { useElementSize } from '../hooks/useElementSize';
import { aspectToNumber, fitRect, getCanvasSize } from '../utils/canvas';
import { PREVIEW_STAGE_ID, togglePreviewFullscreen } from '../utils/fullscreen';
import { formatTimecode } from '../utils/format';
import { cn } from '../utils/cn';
import { importAndAdd } from './mobileActions';

/** The video, fitted to the space it gets. Layers can be dragged with a finger. */
export function MobilePlayer({ className, style }: { className?: string; style?: React.CSSProperties }) {
  const quality = useUiStore((s) => s.previewQuality);
  const mode = useUiStore((s) => s.previewMode);
  const showTimeline = useUiStore((s) => s.showTimeline);
  const hasMedia = useMediaStore((s) => s.items.length > 0);
  const hasClips = useProjectStore((s) => Object.keys(s.document.clips).length > 0);
  const canvasSettings = useProjectStore((s) => s.document.canvas);

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stage = useElementSize(stageRef);
  const display = fitRect(stage.width - 16, stage.height - 16, aspectToNumber(canvasSettings.aspectRatio));

  const pixelSize = useMemo(() => {
    const base = getCanvasSize(canvasSettings.aspectRatio, canvasSettings.resolution);
    const f = QUALITY_FACTOR[quality];
    return { width: Math.max(2, Math.round(base.width * f)), height: Math.max(2, Math.round(base.height * f)) };
  }, [canvasSettings.aspectRatio, canvasSettings.resolution, quality]);

  const inputs = useRef({ background: canvasSettings.backgroundColor, pixelSize });
  inputs.current = { background: canvasSettings.backgroundColor, pixelSize };

  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) drawPreviewFrame(ctx, inputs.current.background, inputs.current.pixelSize);
  }, []);

  useEffect(() => previewEngine.onFrame(draw), [draw]);
  useEffect(() => {
    setTextInvalidateListener(() => previewEngine.emitFrame());
    return () => setTextInvalidateListener(null);
  }, []);
  useEffect(draw, [draw, canvasSettings.backgroundColor, pixelSize, display.width, display.height]);

  const empty = !hasMedia && !hasClips;

  return (
    <div
      id={PREVIEW_STAGE_ID}
      ref={stageRef}
      data-testid="m-player"
      className={cn('relative flex min-h-0 items-center justify-center overflow-hidden bg-stage touch-none', className)}
      style={style}
    >
      <div className="relative" style={{ width: display.width, height: display.height }}>
        <canvas ref={canvasRef} width={pixelSize.width} height={pixelSize.height} className="block h-full w-full" />
        {!empty && <TransformOverlay displayWidth={display.width} displayHeight={display.height} />}
      </div>
      {empty && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center">
          <button
            type="button"
            data-testid="m-import-empty"
            onClick={() => void importAndAdd()}
            className="inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-accent px-5 text-[14px] font-semibold text-white shadow-lg active:bg-accent-hover"
          >
            <Upload size={17} />
            Add video or photos
          </button>
          <div className="whitespace-nowrap rounded-lg bg-black/60 px-1">
            <SampleVideoButton variant="player" />
          </div>
        </div>
      )}
      {mode === 'source' && (
        <button
          type="button"
          onClick={showTimeline}
          className="absolute left-2 top-2 inline-flex h-9 items-center gap-1.5 rounded-full bg-black/70 px-3 text-[13px] font-medium text-white"
        >
          <ArrowLeft size={15} />
          Back to my video
        </button>
      )}
    </div>
  );
}

export function PlayButton({ size = 44 }: { size?: number }) {
  const isPlaying = usePlaybackStore((s) => s.isPlaying);
  const playable = usePlaybackStore((s) => s.playable);
  const Icon = isPlaying ? Pause : Play;
  return (
    <button
      type="button"
      aria-label={isPlaying ? 'Pause' : 'Play'}
      data-testid="m-play"
      disabled={!playable}
      onClick={() => previewEngine.toggle()}
      className="flex shrink-0 items-center justify-center rounded-full bg-fg text-app active:scale-95 disabled:opacity-30"
      style={{ width: size, height: size }}
    >
      <Icon size={size * 0.45} className="fill-current" />
    </button>
  );
}

export function TimeLabel({ className }: { className?: string }) {
  const currentTime = usePlaybackStore((s) => s.currentTime);
  const duration = usePlaybackStore((s) => s.duration);
  const fps = useProjectStore((s) => s.document.canvas.frameRate);
  const short = (t: number) => formatTimecode(t, fps).replace(/^00:/, '').replace(/:\d\d$/, '');
  return (
    <span className={cn('font-mono text-[12px] tabular-nums text-fg-muted', className)} data-testid="m-time">
      <b className="font-semibold text-fg">{short(currentTime)}</b> / {short(duration)}
    </span>
  );
}

export function FullscreenButton() {
  return (
    <button
      type="button"
      aria-label="Fullscreen"
      onClick={togglePreviewFullscreen}
      className="flex h-11 w-11 items-center justify-center rounded-xl text-fg active:bg-hover"
    >
      <Maximize size={19} />
    </button>
  );
}

/** Portrait: time, play and fullscreen in one row under the video. */
export function PlayerControls() {
  return (
    <div className="relative flex h-12 shrink-0 items-center justify-center border-y border-line bg-panel">
      <TimeLabel className="absolute left-3" />
      <PlayButton size={40} />
      <div className="absolute right-1">
        <FullscreenButton />
      </div>
    </div>
  );
}
