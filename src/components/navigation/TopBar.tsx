import { useEffect, useState } from 'react';
import { useExportStore } from '../../services/exportService';
import { CircleHelp, Download, Heart, FilePlus2, FolderOpen, MessageSquareText, Moon, PanelRight, Redo2, Save, Settings, Sun, Undo2 } from 'lucide-react';
import { toggleTheme, useTheme } from '../../utils/theme';
import { selectCanRedo, selectCanUndo, useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { useMediaStore } from '../../store/mediaStore';
import { requestOpenProject, saveProject } from '../../services/projectService';
import { openFilePicker } from '../../utils/filePicker';
import { formatRelativeTime } from '../../utils/format';
import { IconButton } from '../controls/IconButton';
import { Tooltip } from '../controls/Tooltip';
import { ProjectNameEditor } from './ProjectNameEditor';
import { cn } from '../../utils/cn';
import logoUrl from '../../assets/logo.jpg';
import { useSupportMenu } from '../controls/SupportMenu';

function BrandMark() {
  // The logo is drawn on black: "screen" blending makes the black blend into the top bar.
  return (
    // Links to the website's home page (the browser asks first if there are unsaved changes).
    <a href="/" title="Cutistic home" aria-label="Cutistic home" className="flex items-center rounded pr-2">
      <img src={logoUrl} alt="Cutistic" draggable={false} className="brand-logo h-7 w-auto select-none mix-blend-screen" />
    </a>
  );
}

function SaveStatus() {
  const dirty = useProjectStore((s) => s.dirty);
  const savedAt = useProjectStore((s) => s.savedAt);
  const importing = useMediaStore((s) => s.importing);
  const autosave = useUiStore((s) => s.autosaveInterval);
  const [, tick] = useState(0);

  // Refresh relative time label.
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 15000);
    return () => window.clearInterval(id);
  }, []);

  let label = 'Not saved yet';
  if (importing > 0) label = `Importing ${importing} file${importing === 1 ? '' : 's'}…`;
  else if (dirty) label = autosave > 0 && autosave <= 5 ? 'Saving…' : 'Unsaved changes';
  else if (savedAt) label = `Saved ${formatRelativeTime(savedAt)}`;

  return (
    <span className="flex items-center gap-1.5 text-[11px] text-fg-subtle">
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          importing > 0 ? 'animate-pulse bg-accent' : dirty ? 'bg-warning' : savedAt ? 'bg-success' : 'bg-fg-subtle',
        )}
      />
      {label}
    </span>
  );
}

function ThemeToggle() {
  const theme = useTheme((s) => s.theme);
  const dark = theme === 'dark';
  return (
    <span data-testid="theme-toggle" data-theme-state={theme}>
      <IconButton icon={dark ? Sun : Moon} label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggleTheme} />
    </span>
  );
}

export function TopBar() {
  const support = useSupportMenu('editor_topbar');
  // Visible while an export runs in the background (dialog hidden).
  const exportProgress = useExportStore((st) => (st.status === 'running' ? (st.progress?.progress ?? 0) : null));
  const canUndo = useProjectStore(selectCanUndo);
  const canRedo = useProjectStore(selectCanRedo);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const openDialog = useUiStore((s) => s.openDialog);
  const propertiesOpen = useUiStore((s) => s.propertiesOpen);
  const setPropertiesOpen = useUiStore((s) => s.setPropertiesOpen);

  return (
    <header className="relative flex h-11 shrink-0 items-center justify-between border-b border-line bg-panel px-3">
      <div className="flex min-w-0 items-center gap-2">
        <BrandMark />
        <div className="mx-1 h-5 w-px bg-line" />
        <IconButton icon={Undo2} label="Undo" shortcut="Ctrl+Z" disabled={!canUndo} onClick={undo} />
        <IconButton icon={Redo2} label="Redo" shortcut="Ctrl+Shift+Z" disabled={!canRedo} onClick={redo} />
        <div className="mx-1 h-5 w-px bg-line" />
        <Tooltip label="Start a new project (the current one will be removed)">
          <button
            type="button"
            onClick={() => openDialog('newProject')}
            aria-label="New project"
            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line-strong px-2.5 text-[12px] font-medium text-fg transition-colors hover:bg-hover"
          >
            <FilePlus2 size={14} strokeWidth={2} />
            <span className="hidden lg:inline">New project</span>
          </button>
        </Tooltip>
        <Tooltip label="Open a project file (.json) downloaded from Export › Project file">
          <button
            type="button"
            onClick={() => void openFilePicker('.json,application/json', false).then((f) => f[0] && requestOpenProject(f[0]))}
            aria-label="Open project"
            data-testid="open-project"
            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line-strong px-2.5 text-[12px] font-medium text-fg transition-colors hover:bg-hover"
          >
            <FolderOpen size={14} strokeWidth={2} />
            <span className="hidden lg:inline">Open</span>
          </button>
        </Tooltip>
      </div>

      <div className="absolute left-1/2 flex -translate-x-1/2 flex-col items-center">
        <ProjectNameEditor />
      </div>

      <div className="flex items-center gap-1.5">
        <div className="mr-2 hidden lg:block">
          <SaveStatus />
        </div>
        <Tooltip label="Support Cutistic on Patreon – monthly or one-time">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={support.open}
            data-testid="support-button"
            onClick={support.toggle}
            onPointerDown={support.onPointerDown}
            className="mr-1 inline-flex h-7 items-center gap-1.5 rounded-md border border-[#f472b6]/40 bg-[#f472b6]/15 px-2.5 text-[12px] font-semibold text-fg transition-colors hover:bg-[#f472b6]/25"
          >
            <Heart size={14} strokeWidth={2} className="fill-current text-[#f472b6]" />
            <span className="hidden sm:inline">Support</span>
          </button>
        </Tooltip>
        {support.menu}
        <Tooltip label="Report an issue or send a suggestion">
          <button
            type="button"
            onClick={() => openDialog('feedback')}
            className="mr-1 inline-flex h-7 items-center gap-1.5 rounded-md bg-success px-2.5 text-[12px] font-semibold text-white transition-[filter] hover:brightness-110"
          >
            <MessageSquareText size={14} strokeWidth={2} />
            <span className="hidden sm:inline">Feedback</span>
          </button>
        </Tooltip>
        <ThemeToggle />
        <IconButton icon={Save} label="Save project" shortcut="Ctrl+S" onClick={() => void saveProject()} />
        <IconButton icon={CircleHelp} label="Help Center (opens in a new tab)" onClick={() => window.open('/help/', '_blank', 'noopener')} />
        <IconButton icon={Settings} label="Settings" onClick={() => openDialog('settings')} />
        <IconButton
          icon={PanelRight}
          label={propertiesOpen ? 'Hide properties panel' : 'Show properties panel'}
          active={propertiesOpen}
          onClick={() => setPropertiesOpen(!propertiesOpen)}
        />
        <Tooltip label="Export" shortcut="Ctrl+E">
          <button
            type="button"
            onClick={() => openDialog('export')}
            className="ml-1 inline-flex h-7 items-center gap-1.5 rounded-md bg-accent px-3 text-[12px] font-semibold text-white transition-colors hover:bg-accent-hover"
          >
            <Download size={14} strokeWidth={2} />
            {exportProgress !== null ? 'Exporting ' + Math.floor(exportProgress * 100) + '%' : 'Export'}
          </button>
        </Tooltip>
      </div>
    </header>
  );
}
