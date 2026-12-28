import { lazy, Suspense, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Ban, CircleHelp, FilePlus2, Heart, Play, Wand2, FolderOpen, Monitor, MessageSquareText, Moon, Redo2, Rewind, Save, Settings, Sun, Upload, VolumeX } from 'lucide-react';
import { maxTransitionDuration, selectCanRedo, transitionBlocker, useProjectStore } from '../store/projectStore';
import { previewEngine } from '../engine/previewEngine';
import { DEFAULT_TRANSITION_DURATION, MIN_TRANSITION_DURATION, TRANSITIONS } from '../engine/catalog';
import { isTextClip } from '../engine/timelineModel';
import { ASPECT_RATIOS, FRAME_RATES, RESOLUTIONS, aspectToNumber, getCanvasSize } from '../utils/canvas';
import type { FrameRate } from '../types';
import type { TransitionType } from '../types';
import { useUiStore } from '../store/uiStore';
import { useMediaStore } from '../store/mediaStore';
import { applyTransition, applyTransitionToAllCuts, fitClip, setReversed, setSpeed, updateTextContent } from '../services/advancedEditing';
import { requestOpenProject, saveProject } from '../services/projectService';
import { openFilePicker } from '../utils/filePicker';
import { toggleTheme, useTheme } from '../utils/theme';
import { openSupportOncePage, openSupportPage } from '../utils/support';
import { MediaLibrary } from '../components/media/MediaLibrary';
import { TextPanel } from '../components/library/TextPanel';
import { EffectsPanel } from '../components/library/EffectsPanel';
import { FiltersPanel } from '../components/library/FiltersPanel';
import { Demo, TransitionsPanel } from '../components/library/TransitionsPanel';
import { StickersPanel } from '../components/library/StickersPanel';
import { VoiceRecorder } from '../components/library/VoiceRecorder';
import { FreeMusicSearch } from '../components/library/FreeMusicSearch';
import { PropertiesPanel } from '../components/properties/PropertiesPanel';
import { MakeShortButton } from '../components/properties/MakeShortButton';
import { SampleVideoButton } from '../components/media/SampleVideoButton';
import { cn } from '../utils/cn';
import { Sheet } from './Sheet';
import { importAndAdd } from './mobileActions';
import { switchLayout, useMobileStore, type MobileSheet } from './mobileStore';

const CaptionsPanel = lazy(() => import('../components/ai/CaptionsPanel').then((m) => ({ default: m.CaptionsPanel })));
const AiToolsPanel = lazy(() => import('../components/ai/AiToolsPanel').then((m) => ({ default: m.AiToolsPanel })));
const Loading = () => <div className="p-4 text-[13px] text-fg-subtle">Loading…</div>;

const AUDIO_ACCEPT = 'audio/*,.mp3,.wav,.ogg,.oga,.m4a,.aac,.flac,.opus,.weba';

const TITLES: Record<Exclude<MobileSheet, null>, string> = {
  media: 'Media',
  audio: 'Audio',
  text: 'Text',
  canvas: 'Canvas',
  captions: 'Captions',
  effects: 'Effects',
  ai: 'AI tools',
  shorts: 'Shorts & Reels',
  edit: 'Adjust',
  speed: 'Speed',
  volume: 'Volume',
  filters: 'Filters',
  transition: 'Transition',
  cut: 'Transition',
  more: 'More',
};

/** A desktop library / properties panel, a little larger for fingers. */
function Panel({ children }: { children: ReactNode }) {
  return <div className="m-panel min-h-0 flex-1 overflow-y-auto">{children}</div>;
}

function BigButton({ icon: Icon, children, onClick, testId }: { icon: LucideIcon; children: ReactNode; onClick: () => void; testId?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className="flex h-12 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-accent text-[15px] font-semibold text-white active:bg-accent-hover"
    >
      <Icon size={18} />
      {children}
    </button>
  );
}

function Tabs<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="mx-4 mb-2 flex shrink-0 gap-1 rounded-xl bg-panel p-1" role="tablist">
      {options.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          onClick={() => onChange(id)}
          className={cn('h-9 flex-1 rounded-lg text-[13px]', value === id ? 'bg-panel-3 font-semibold text-fg' : 'text-fg-muted')}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function MediaSheet() {
  return (
    <>
      <div className="shrink-0 space-y-1 px-4 pb-2">
        <BigButton icon={Upload} onClick={() => void importAndAdd()} testId="m-import">
          Add video or photos
        </BigButton>
        <SampleVideoButton />
      </div>
      <Panel>
        <MediaLibrary />
      </Panel>
    </>
  );
}

function AudioSheet() {
  return (
    <>
      <div className="shrink-0 px-4 pb-2">
        <BigButton icon={Upload} onClick={() => void importAndAdd(AUDIO_ACCEPT)} testId="m-import-audio">
          Add music or sound
        </BigButton>
      </div>
      <Panel>
        <VoiceRecorder />
        <FreeMusicSearch />
        <MediaLibrary lockedKind="audio" title="Audio" accept={AUDIO_ACCEPT} emptyHint="Imported music, voice-overs and sound effects appear here." />
      </Panel>
    </>
  );
}

function TextSheet() {
  const [tab, setTab] = useState<'text' | 'stickers'>('text');
  return (
    <>
      <Tabs value={tab} onChange={setTab} options={[['text', 'Text'], ['stickers', 'Stickers']]} />
      <Panel>{tab === 'text' ? <TextPanel /> : <StickersPanel />}</Panel>
    </>
  );
}

function EffectsSheet() {
  const [tab, setTab] = useState<'filters' | 'effects' | 'transitions'>('filters');
  return (
    <>
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          ['filters', 'Filters'],
          ['effects', 'Effects'],
          ['transitions', 'Transitions'],
        ]}
      />
      <Panel>{tab === 'filters' ? <FiltersPanel /> : tab === 'effects' ? <EffectsPanel /> : <TransitionsPanel />}</Panel>
    </>
  );
}

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];

function SpeedSheet({ clipId }: { clipId: string }) {
  const clip = useProjectStore((s) => s.document.clips[clipId]);
  if (!clip) return null;
  return (
    <div className="space-y-4 pt-1" data-testid="m-speed">
      <div className="grid grid-cols-4 gap-2">
        {SPEEDS.map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setSpeed(clipId, v)}
            className={cn('h-11 rounded-xl text-[14px] font-semibold', Math.abs(clip.speed - v) < 1e-3 ? 'bg-accent text-white' : 'bg-panel text-fg')}
          >
            {v}×
          </button>
        ))}
      </div>
      <p className="text-[13px] text-fg-muted">Below 1× is slow motion, above 1× plays faster. The sound keeps its natural pitch.</p>
      <button
        type="button"
        onClick={() => setReversed(clipId, !clip.reversed)}
        className={cn('flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[14px] font-semibold', clip.reversed ? 'bg-accent text-white' : 'bg-panel text-fg')}
      >
        <Rewind size={17} />
        {clip.reversed ? 'Reversed (tap to play forwards)' : 'Play backwards'}
      </button>
    </div>
  );
}

function VolumeSheet({ clipId }: { clipId: string }) {
  const clip = useProjectStore((s) => s.document.clips[clipId]);
  const updateClip = useProjectStore((s) => s.updateClip);
  if (!clip) return null;
  const pct = Math.round(clip.volume * 100);
  return (
    <div className="space-y-4 pt-1" data-testid="m-volume">
      <div className="flex items-center justify-between text-[14px]">
        <span className="text-fg-muted">Clip volume</span>
        <b>{pct}%</b>
      </div>
      <input
        type="range"
        aria-label="Clip volume"
        min={0}
        max={1}
        step={0.01}
        value={clip.volume}
        onChange={(e) => updateClip(clipId, { volume: Number(e.target.value) }, `m-vol-${clipId}`)}
        className="range block h-8 w-full"
        style={{ ['--fill' as string]: `${pct}%` }}
      />
      <button
        type="button"
        onClick={() => updateClip(clipId, { volume: clip.volume > 0 ? 0 : 1 })}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-panel text-[14px] font-semibold text-fg"
      >
        <VolumeX size={17} />
        {clip.volume > 0 ? 'Mute this clip' : 'Unmute'}
      </button>
    </div>
  );
}

/** Transition for one cut: tap a tile to put it on the cut (the phone version of drag and drop). */
function CutSheet() {
  const cut = useMobileStore((s) => s.cut);
  const doc = useProjectStore((s) => s.document);
  const updateTransition = useProjectStore((s) => s.updateTransition);
  const removeTransition = useProjectStore((s) => s.removeTransition);
  const from = cut ? doc.clips[cut.fromId] : undefined;
  const to = cut ? doc.clips[cut.toId] : undefined;
  if (!from || !to) return <p className="pt-2 text-[14px] text-fg-muted">These clips have changed. Tap a cut on the timeline again.</p>;
  const tr = Object.values(doc.transitions ?? {}).find((t) => t.fromClipId === from.id && t.toClipId === to.id);
  const blocker = tr ? null : transitionBlocker(doc, from.id, to.id);
  const max = maxTransitionDuration(doc, from.id, to.id);
  const cutAt = to.start;
  const preview = (duration: number) => {
    useUiStore.getState().showTimeline();
    previewEngine.seek(Math.max(0, cutAt - duration / 2 - 0.6));
    previewEngine.play();
  };
  const pick = (type: TransitionType) => {
    if (tr) {
      updateTransition(tr.id, { type });
      preview(tr.duration);
      return;
    }
    const duration = Math.min(DEFAULT_TRANSITION_DURATION, max);
    if (applyTransition(from.id, to.id, type, duration)) preview(duration);
  };
  const tile = 'flex flex-col gap-1 rounded-xl p-1 text-left';
  return (
    <div className="space-y-3 pt-1" data-testid="m-cut-sheet">
      {blocker && <p className="rounded-lg bg-warning/15 p-2 text-[13px] text-warning">{blocker}</p>}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          data-testid="m-tr-none"
          onClick={() => tr && removeTransition(tr.id)}
          className={cn(tile, !tr && 'ring-2 ring-accent')}
        >
          <span className="flex aspect-video items-center justify-center rounded-md bg-panel text-fg-muted">
            <Ban size={20} />
          </span>
          <span className="truncate px-0.5 text-[12px]">None</span>
        </button>
        {TRANSITIONS.map((def) => (
          <button
            key={def.type}
            type="button"
            data-testid={`m-tr-${def.type}`}
            disabled={!!blocker}
            onClick={() => pick(def.type)}
            className={cn(tile, 'group disabled:opacity-40', tr?.type === def.type && 'ring-2 ring-accent')}
          >
            <Demo def={def} />
            <span className="truncate px-0.5 text-[12px]">{def.name}</span>
          </button>
        ))}
      </div>
      {tr && (
        <div className="space-y-2 rounded-xl bg-panel p-3">
          <div className="flex items-center justify-between text-[14px]">
            <span className="text-fg-muted">Length</span>
            <b>{tr.duration.toFixed(1)}s</b>
          </div>
          <input
            type="range"
            aria-label="Transition length"
            min={MIN_TRANSITION_DURATION}
            max={max}
            step={0.05}
            value={tr.duration}
            onChange={(e) => updateTransition(tr.id, { duration: Number(e.target.value) }, `m-tr-${tr.id}`)}
            className="range block h-8 w-full"
            style={{ ['--fill' as string]: `${((tr.duration - MIN_TRANSITION_DURATION) / Math.max(0.01, max - MIN_TRANSITION_DURATION)) * 100}%` }}
          />
          <button type="button" onClick={() => preview(tr.duration)} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-panel-3 text-[14px] font-semibold">
            <Play size={16} /> Preview
          </button>
        </div>
      )}
      <button
        type="button"
        data-testid="m-tr-all"
        onClick={() => applyTransitionToAllCuts(tr?.type ?? 'crossfade')}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-line-strong text-[14px] font-medium text-fg"
      >
        <Wand2 size={16} className="text-accent" />
        Use {tr ? TRANSITIONS.find((t) => t.type === tr.type)?.name : 'Crossfade'} on all cuts
      </button>
    </div>
  );
}

const BG_SWATCHES = ['#000000', '#ffffff', '#1c1d22', '#6c7cff', '#22c3a6', '#f5a524', '#f0525f', '#2b2a4c'];

function Label({ children }: { children: ReactNode }) {
  return <div className="mb-2 mt-4 text-[13px] font-medium text-fg-muted first:mt-1">{children}</div>;
}

/** Canvas: shape of the video, how the video sits in it, background, quality. */
function CanvasSheet() {
  const canvas = useProjectStore((s) => s.document.canvas);
  const doc = useProjectStore((s) => s.document);
  const setAspect = useProjectStore((s) => s.setAspectRatio);
  const setResolution = useProjectStore((s) => s.setResolution);
  const setFrameRate = useProjectStore((s) => s.setFrameRate);
  const setColor = useProjectStore((s) => s.setBackgroundColor);
  const transaction = useProjectStore((s) => s.transaction);
  const items = useMediaStore((s) => s.items);
  const size = getCanvasSize(canvas.aspectRatio, canvas.resolution);
  // Videos and photos on the main track: "Fit" shows the whole picture, "Fill" covers the frame.
  const main = doc.tracks.find((t) => t.isMain);
  const visuals = Object.values(doc.clips).filter((c) => c.trackId === main?.id && !isTextClip(c) && items.find((m) => m.id === c.mediaId)?.kind !== 'audio');
  const filled = visuals.length > 0 && visuals.every((c) => c.fit === 'cover');
  const setFit = (mode: 'contain' | 'cover') => transaction(() => visuals.forEach((c) => fitClip(c.id, mode)));
  const seg = (active: boolean) => cn('h-11 flex-1 rounded-lg text-[14px]', active ? 'bg-accent font-semibold text-white' : 'bg-panel text-fg');
  return (
    <div className="pb-2" data-testid="m-canvas">
      <Label>Shape</Label>
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Aspect ratio">
        {ASPECT_RATIOS.map((a) => {
          const r = aspectToNumber(a.value);
          const w = r >= 1 ? 30 : 30 * r;
          const h = r >= 1 ? 30 / r : 30;
          const active = canvas.aspectRatio === a.value;
          return (
            <button
              key={a.value}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`m-aspect-${a.value}`}
              onClick={() => setAspect(a.value)}
              className={cn(
                'flex h-[86px] flex-col items-center justify-center gap-1 rounded-xl border-2 text-[13px]',
                active ? 'border-accent bg-accent-soft text-accent' : 'border-transparent bg-panel text-fg',
              )}
            >
              <span className="flex h-8 items-center justify-center">
                <span className="rounded-[3px] border-2 border-current" style={{ width: w, height: h }} />
              </span>
              <b className="font-semibold">{a.label}</b>
              <span className="text-[10px] leading-none text-fg-muted">{a.hint.split(' · ')[1]}</span>
            </button>
          );
        })}
      </div>

      <Label>Video in the frame</Label>
      <div className="flex gap-2">
        <button type="button" data-testid="m-fit" disabled={!visuals.length} onClick={() => setFit('contain')} className={cn(seg(!filled && visuals.length > 0), 'disabled:opacity-40')}>
          Fit (whole video)
        </button>
        <button type="button" data-testid="m-fill" disabled={!visuals.length} onClick={() => setFit('cover')} className={cn(seg(filled), 'disabled:opacity-40')}>
          Fill (no bars)
        </button>
      </div>
      <p className="mt-1.5 text-[12px] text-fg-muted">Fill crops the sides. Drag the video in the player to choose which part shows.</p>

      <Label>Background colour</Label>
      <div className="flex flex-wrap items-center gap-2">
        {BG_SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Background ${c}`}
            onClick={() => setColor(c)}
            className={cn('h-10 w-10 rounded-full border-2', canvas.backgroundColor.toLowerCase() === c ? 'border-accent ring-2 ring-accent' : 'border-line-strong')}
            style={{ background: c }}
          />
        ))}
        <label className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-line-strong text-[18px] text-fg-muted">
          +
          <input type="color" aria-label="Custom background colour" value={canvas.backgroundColor} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 opacity-0" />
        </label>
      </div>

      <Label>Quality</Label>
      <div className="flex gap-1.5">
        {RESOLUTIONS.map((r) => (
          <button key={r.value} type="button" onClick={() => setResolution(r.value)} className={seg(canvas.resolution === r.value)}>
            {r.value === '2160p' ? '4K' : r.value}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[12px] text-fg-muted">
        {size.width} × {size.height} px
      </p>

      <Label>Frames per second</Label>
      <div className="flex gap-1.5">
        {FRAME_RATES.map((f) => (
          <button key={f} type="button" onClick={() => setFrameRate(f as FrameRate)} className={seg(canvas.frameRate === f)}>
            {f}
          </button>
        ))}
      </div>
    </div>
  );
}

function ShortsSheet() {
  return (
    <div className="space-y-3 pt-1 text-[14px] leading-relaxed">
      <p className="text-fg-muted">
        One tap turns your video vertical (9:16) for YouTube Shorts, Instagram Reels and TikTok, and makes it fill the tall frame.
      </p>
      <div className="m-panel">
        <MakeShortButton />
      </div>
    </div>
  );
}

function MoreRow({ icon: Icon, label, onClick, disabled }: { icon: LucideIcon; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex h-12 w-full items-center gap-3 rounded-xl px-2 text-left text-[15px] text-fg active:bg-hover disabled:opacity-30"
    >
      <Icon size={19} className="text-fg-muted" />
      {label}
    </button>
  );
}

function MoreSheet() {
  const openDialog = useUiStore((s) => s.openDialog);
  const canRedo = useProjectStore(selectCanRedo);
  const redo = useProjectStore((s) => s.redo);
  const dark = useTheme((s) => s.theme) === 'dark';
  const close = useMobileStore((s) => s.closeSheet);
  const then = (fn: () => void) => () => {
    close();
    fn();
  };
  return (
    <div className="pb-2" data-testid="m-more-sheet">
      <MoreRow icon={Redo2} label="Redo" disabled={!canRedo} onClick={redo} />
      <MoreRow icon={FilePlus2} label="New project" onClick={then(() => openDialog('newProject'))} />
      <MoreRow
        icon={FolderOpen}
        label="Open project file"
        onClick={then(() => void openFilePicker('.json,application/json', false).then((f) => f[0] && requestOpenProject(f[0])))}
      />
      <MoreRow icon={Save} label="Save now" onClick={then(() => void saveProject())} />
      <MoreRow icon={dark ? Sun : Moon} label={dark ? 'Light theme' : 'Dark theme'} onClick={toggleTheme} />
      <MoreRow icon={MessageSquareText} label="Send feedback" onClick={then(() => openDialog('feedback'))} />
      <MoreRow icon={Settings} label="Settings" onClick={then(() => openDialog('settings'))} />
      <MoreRow icon={CircleHelp} label="Help Center" onClick={() => window.open('/help/', '_blank', 'noopener')} />
      <MoreRow icon={Heart} label="Support Cutistic ($3/month)" onClick={() => openSupportPage('mobile_more')} />
      <MoreRow icon={Heart} label="One-time support ($3)" onClick={() => openSupportOncePage('mobile_more')} />
      <MoreRow icon={Monitor} label="Use the desktop layout" onClick={() => switchLayout('desktop')} />
    </div>
  );
}

/**
 * The words of a text clip, at the top of its sheet. Every keystroke shows on
 * the video and the timeline straight away (one undo step for a burst of
 * typing). The starter words are selected on focus, so typing replaces them.
 */
function TextContentField({ clipId }: { clipId: string }) {
  const content = useProjectStore((s) => s.document.clips[clipId]?.text?.content ?? '');
  const [draft, setDraft] = useState(content);
  const [focused, setFocused] = useState(false);
  // Follow outside changes (undo, editing on the video) while not typing here.
  const shown = focused ? draft : content;
  return (
    <div className="min-w-0 flex-1">
      <textarea
        aria-label="Text"
        data-testid="m-text-input"
        dir="auto"
        rows={1}
        value={shown}
        placeholder="Type your text"
        onFocus={(e) => {
          setDraft(content);
          setFocused(true);
          const el = e.currentTarget;
          requestAnimationFrame(() => el.select());
        }}
        onChange={(e) => {
          const v = e.target.value;
          setDraft(v);
          // An empty box keeps the last words on the video until something is typed.
          if (v.trim()) updateTextContent(clipId, v, `m-text-${clipId}`);
        }}
        onBlur={() => setFocused(false)}
        className="field-sizing-content block max-h-[4.6em] min-h-10 w-full resize-none rounded-xl border border-line-strong bg-app px-3 py-2 text-[16px] leading-snug text-fg outline-none focus:border-accent"
      />
    </div>
  );
}

/** The open tool's sheet (bottom sheet in portrait, side panel in landscape). */
export function MobileSheetHost({ side }: { side?: boolean }) {
  const sheet = useMobileStore((s) => s.sheet);
  const close = useMobileStore((s) => s.closeSheet);
  const selection = useUiStore((s) => s.selection);
  const clips = useProjectStore((s) => s.document.clips);
  useMediaStore((s) => s.items.length);
  if (!sheet) return null;
  const clipId = selection.kind === 'clips' && selection.ids.length === 1 && clips[selection.ids[0]] ? selection.ids[0] : null;
  // Clip sheets close by themselves when their clip goes away (deleted, undone).
  if ((sheet === 'speed' || sheet === 'volume' || sheet === 'edit') && !clipId) return null;
  const textClip = sheet === 'edit' && clipId && clips[clipId]?.text ? clipId : null;

  const fill = !['speed', 'volume', 'shorts', 'more', 'cut', 'canvas'].includes(sheet);
  let body: ReactNode = null;
  switch (sheet) {
    case 'media':
      body = <MediaSheet />;
      break;
    case 'audio':
      body = <AudioSheet />;
      break;
    case 'text':
      body = <TextSheet />;
      break;
    case 'captions':
      body = (
        <Panel>
          <Suspense fallback={<Loading />}>
            <CaptionsPanel />
          </Suspense>
        </Panel>
      );
      break;
    case 'ai':
      body = (
        <Panel>
          <Suspense fallback={<Loading />}>
            <AiToolsPanel />
          </Suspense>
        </Panel>
      );
      break;
    case 'effects':
      body = <EffectsSheet />;
      break;
    case 'filters':
      body = (
        <Panel>
          <FiltersPanel />
        </Panel>
      );
      break;
    case 'transition':
      body = (
        <Panel>
          <TransitionsPanel />
        </Panel>
      );
      break;
    case 'edit':
      body = (
        <>
          <div className="m-panel h-full min-h-0 flex-1" data-text-clip={clipId && clips[clipId]?.text ? '' : undefined}>
            <PropertiesPanel />
          </div>
        </>
      );
      break;
    case 'speed':
      body = clipId && <SpeedSheet clipId={clipId} />;
      break;
    case 'volume':
      body = clipId && <VolumeSheet clipId={clipId} />;
      break;
    case 'canvas':
      body = <CanvasSheet />;
      break;
    case 'cut':
      body = <CutSheet />;
      break;
    case 'shorts':
      body = <ShortsSheet />;
      break;
    case 'more':
      body = <MoreSheet />;
      break;
  }
  return (
    <Sheet
      title={textClip ? 'Edit text' : TITLES[sheet]}
      // Editing text: the text box takes the heading's place, so the settings below get the room.
      header={textClip ? <TextContentField key={textClip} clipId={textClip} /> : undefined}
      onClose={close}
      side={side}
      fill={fill}
      raised={sheet === 'more'}
    >
      {body}
    </Sheet>
  );
}
