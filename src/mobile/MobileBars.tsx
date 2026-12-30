import type { LucideIcon } from 'lucide-react';
import {
  Blend,
  Captions,
  ChevronDown,
  Copy,
  Download,
  Gauge,
  Heart,
  ImagePlus,
  MoreHorizontal,
  Music,
  Proportions,
  PencilLine,
  Scissors,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Volume2,
  Wand2,
} from 'lucide-react';
import { selectCanUndo, useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { useMediaStore } from '../store/mediaStore';
import { useExportStore } from '../services/exportService';
import { deleteSelection, duplicateSelection, splitSelectedAtPlayhead } from '../services/editingService';
import { nextAdjacent, prevAdjacent } from '../services/advancedEditing';
import { cn } from '../utils/cn';
import logoUrl from '../assets/logo.jpg';
import { useSupportMenu } from '../components/controls/SupportMenu';
import { useMobileStore, type MobileSheet } from './mobileStore';

// ---------------------------------------------------------------------------
// Top bar, tool bar and the selected clip's actions.
// ---------------------------------------------------------------------------

/** The round "C" of the Cutistic logo (links to the website). */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <a href="/" aria-label="Cutistic home" className="block shrink-0 overflow-hidden" style={{ width: size, height: size }}>
      <img
        src={logoUrl}
        alt="Cutistic"
        draggable={false}
        className="brand-logo block max-w-none mix-blend-screen"
        style={{ height: size * 1.2, marginTop: -size * 0.1 }}
      />
    </a>
  );
}

function SaveLabel() {
  const dirty = useProjectStore((s) => s.dirty);
  const savedAt = useProjectStore((s) => s.savedAt);
  const importing = useMediaStore((s) => s.importing);
  const label = importing > 0 ? `Importing ${importing}…` : dirty ? 'Saving…' : savedAt ? 'Saved' : 'Not saved yet';
  return <small className="block truncate text-[11px] font-normal text-fg-muted">{label}</small>;
}

export function ProjectTitle({ className }: { className?: string }) {
  const name = useProjectStore((s) => s.document.name);
  const setName = useProjectStore((s) => s.setName);
  return (
    <div className={cn('min-w-0', className)}>
      <input
        aria-label="Project name"
        data-testid="m-project-name"
        defaultValue={name}
        key={name}
        maxLength={80}
        onBlur={(e) => {
          const v = e.target.value.trim();
          if (v && v !== name) setName(v);
          else e.target.value = name;
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        className="block w-full truncate bg-transparent text-[15px] font-semibold text-fg outline-none focus:rounded focus:bg-panel-3 focus:px-1"
      />
      <SaveLabel />
    </div>
  );
}

export function UndoButton() {
  const canUndo = useProjectStore(selectCanUndo);
  const undo = useProjectStore((s) => s.undo);
  return (
    <button
      type="button"
      aria-label="Undo"
      data-testid="m-undo"
      disabled={!canUndo}
      onClick={undo}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-fg active:bg-hover disabled:opacity-30"
    >
      <Undo2 size={20} />
    </button>
  );
}

/** Heart: a menu to support Cutistic on Patreon, monthly or once (opens in a new tab). */
export function SupportButton({ compact }: { compact?: boolean }) {
  const support = useSupportMenu(compact ? 'mobile_landscape' : 'mobile_header');
  return (
    <>
    <button
      type="button"
      aria-haspopup="menu"
      aria-expanded={support.open}
      aria-label="Support Cutistic"
      title="Support Cutistic"
      data-testid="m-support"
      onClick={support.toggle}
            onPointerDown={support.onPointerDown}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-xl bg-[#f472b6]/15 text-[#f472b6] active:bg-[#f472b6]/30',
        compact ? 'h-9 w-9' : 'h-10 w-10',
      )}
    >
      <Heart size={compact ? 18 : 20} className="fill-current" />
    </button>
    {support.menu}
    </>
  );
}

export function MoreButton() {
  const openSheet = useMobileStore((s) => s.openSheet);
  return (
    <button
      type="button"
      aria-label="More"
      data-testid="m-more"
      onClick={() => openSheet('more')}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-fg active:bg-hover"
    >
      <MoreHorizontal size={20} />
    </button>
  );
}

export function ExportButton({ wide }: { wide?: boolean }) {
  const openDialog = useUiStore((s) => s.openDialog);
  const progress = useExportStore((st) => (st.status === 'running' ? (st.progress?.progress ?? 0) : null));
  return (
    <button
      type="button"
      data-testid="m-export"
      aria-label="Export"
      title="Export"
      onClick={() => openDialog('export')}
      className={cn(
        // Icon only; while exporting it shows the progress instead.
        'flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-accent text-[13px] font-semibold text-white active:bg-accent-hover',
        progress !== null && 'px-2.5',
        wide && 'w-full',
      )}
    >
      <Download size={19} />
      {progress !== null && `${Math.floor(progress * 100)}%`}
    </button>
  );
}

export function MobileTopBar() {
  return (
    <header className="flex h-[52px] shrink-0 items-center gap-1.5 border-b border-line bg-panel pl-3 pr-2">
      <LogoMark />
      <div className="mx-1 h-6 w-px shrink-0 bg-line" />
      <ProjectTitle className="flex-1" />
      <SupportButton />
      <UndoButton />
      <MoreButton />
      <ExportButton />
    </header>
  );
}

// ---- Tools ----------------------------------------------------------------------

interface Tool {
  sheet: Exclude<MobileSheet, null>;
  label: string;
  icon: LucideIcon;
}

export const TOOLS: Tool[] = [
  { sheet: 'media', label: 'Media', icon: ImagePlus },
  { sheet: 'audio', label: 'Audio', icon: Music },
  { sheet: 'text', label: 'Text', icon: Type },
  { sheet: 'canvas', label: 'Canvas', icon: Proportions },
  { sheet: 'captions', label: 'Captions', icon: Captions },
  { sheet: 'effects', label: 'Effects', icon: Sparkles },
  { sheet: 'ai', label: 'AI tools', icon: Wand2 },
  { sheet: 'shorts', label: 'Shorts', icon: Smartphone },
];

/** Portrait: a row along the bottom. Landscape (`vertical`): a rail on the left. */
export function ToolBar({ vertical }: { vertical?: boolean }) {
  const sheet = useMobileStore((s) => s.sheet);
  const openSheet = useMobileStore((s) => s.openSheet);
  return (
    <nav
      aria-label="Tools"
      data-testid="m-toolbar"
      className={cn(
        'no-scrollbar flex shrink-0 bg-panel',
        vertical ? 'm-pad-bottom h-full flex-col items-center gap-0.5 overflow-y-auto pt-1' : 'm-safe-bottom h-auto items-stretch justify-around overflow-x-auto border-t border-line',
      )}
    >
      {TOOLS.map(({ sheet: id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          data-testid={`m-tool-${id}`}
          aria-pressed={sheet === id}
          onClick={() => openSheet(id)}
          className={cn(
            'flex shrink-0 flex-col items-center justify-center gap-1 active:bg-hover',
            vertical ? 'h-[52px] w-[60px] rounded-xl text-[11px]' : 'h-[62px] min-w-[40px] flex-1 text-[10.5px] tracking-tight',
            sheet === id ? 'text-accent' : 'text-fg-muted',
          )}
        >
          <Icon size={22} strokeWidth={1.8} />
          {label}
        </button>
      ))}
    </nav>
  );
}

// ---- Selected clip ------------------------------------------------------------------

interface Action {
  id: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
  danger?: boolean;
}

/** What can be done with the selected clip(s), depending on their kind. */
export function useClipActions(): { actions: Action[]; count: number } {
  const selection = useUiStore((s) => s.selection);
  const clips = useProjectStore((s) => s.document.clips);
  const items = useMediaStore((s) => s.items);
  const openSheet = useMobileStore((s) => s.openSheet);
  const ids = selection.kind === 'clips' ? selection.ids.filter((id) => clips[id]) : [];
  if (!ids.length) return { actions: [], count: 0 };
  const first = clips[ids[0]];
  const kind = first.text ? 'text' : items.find((m) => m.id === first.mediaId)?.kind;
  const single = ids.length === 1;
  const actions: Action[] = [];
  if (single) actions.push({ id: 'edit', label: kind === 'text' ? 'Edit text' : 'Adjust', icon: PencilLine, run: () => openSheet('edit') });
  actions.push({ id: 'split', label: 'Split', icon: Scissors, run: splitSelectedAtPlayhead });
  if (single && kind === 'video') actions.push({ id: 'speed', label: 'Speed', icon: Gauge, run: () => openSheet('speed') });
  if (single && (kind === 'video' || kind === 'audio')) actions.push({ id: 'volume', label: 'Volume', icon: Volume2, run: () => openSheet('volume') });
  if (kind === 'video' || kind === 'image') actions.push({ id: 'filters', label: 'Filters', icon: Blend, run: () => openSheet('filters') });
  if (single && (kind === 'video' || kind === 'image')) {
    actions.push({
      id: 'transition',
      label: 'Transition',
      icon: Sparkles,
      run: () => {
        // The cut after the clip (or before it, for the last clip).
        const next = nextAdjacent(first);
        const prev = next ? undefined : prevAdjacent(first);
        if (!next && !prev) {
          useUiStore.getState().notify('This clip does not touch another clip. Put two clips next to each other to add a transition.', 'info');
          return;
        }
        useMobileStore.getState().openCut(next ? { fromId: first.id, toId: next.id } : { fromId: prev!.id, toId: first.id });
      },
    });
  }
  actions.push({ id: 'duplicate', label: 'Duplicate', icon: Copy, run: duplicateSelection });
  actions.push({ id: 'delete', label: 'Delete', icon: Trash2, run: deleteSelection, danger: true });
  return { actions, count: ids.length };
}

const clearSelection = () => useUiStore.getState().setSelection({ kind: 'none' });

/** Portrait: replaces the tool bar while a clip is selected. Landscape: a grid in the side panel. */
export function ClipActionBar({ grid }: { grid?: boolean }) {
  const { actions } = useClipActions();
  const btn = (a: Action) => (
    <button
      key={a.id}
      type="button"
      data-testid={`m-act-${a.id}`}
      onClick={a.run}
      className={cn('flex shrink-0 flex-col items-center gap-1.5 text-[11px]', grid ? 'w-full' : 'w-[60px]', a.danger ? 'text-danger' : 'text-fg')}
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-panel-3 active:bg-hover">
        <a.icon size={20} />
      </span>
      {a.label}
    </button>
  );
  if (grid) {
    return (
      <div className="grid grid-cols-3 gap-x-1 gap-y-3 px-2" data-testid="m-clip-actions">
        {actions.map(btn)}
      </div>
    );
  }
  return (
    <div className="m-safe-bottom flex shrink-0 border-t border-line bg-panel" data-testid="m-clip-actions">
      <div className="no-scrollbar flex flex-1 items-start gap-1 overflow-x-auto px-2 pb-2 pt-2.5">
        <button type="button" onClick={clearSelection} data-testid="m-act-done" className="flex w-[60px] shrink-0 flex-col items-center gap-1.5 text-[11px] text-fg">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-line-strong active:bg-hover">
            <ChevronDown size={20} />
          </span>
          Done
        </button>
        {actions.map(btn)}
      </div>
    </div>
  );
}
