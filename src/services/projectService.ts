import { create } from 'zustand';
import { createDefaultDocument, migrateDocument, useProjectStore } from '../store/projectStore';
import { useMediaStore } from '../store/mediaStore';
import { useUiStore } from '../store/uiStore';
import type { MediaKind, PersistedMediaMeta, ProjectDocument, SavedProject } from '../types';
import { loadExportSettings, useExportStore } from './exportService';
import { downloadFile, mediaStorage, projectStorage, type StoredMediaRecord } from '../utils/storage';
import { validateMediaFile } from '../utils/mediaValidation';
import { buildTimelineSequence } from '../engine/sequence';
import { createId } from '../utils/id';
import { track } from './analytics';

type StoredMediaRecordList = StoredMediaRecord[];

// ---------------------------------------------------------------------------
// Project-level operations that coordinate several stores + storage.
// ---------------------------------------------------------------------------

function buildSavedProject(): SavedProject {
  const p = useProjectStore.getState();
  const media = useMediaStore.getState().items;
  return {
    version: 1,
    id: p.projectId,
    createdAt: p.createdAt,
    savedAt: Date.now(),
    document: p.document,
    mediaIds: media.filter((m) => m.status === 'ready' && m.persisted).map((m) => m.id),
    exportSettings: useExportStore.getState().settings ?? undefined,
    missingMedia: missingMedia(),
  };
}

/** Media the timeline needs whose files haven't been located yet (a project opened from a file). */
export function missingMedia(
  missing = useMediaStore.getState().missing,
  items = useMediaStore.getState().items,
  doc = useProjectStore.getState().document,
): PersistedMediaMeta[] {
  const used = new Set(Object.values(doc.clips).map((c) => c.mediaId));
  return missing.filter((m) => used.has(m.id) && !items.some((i) => i.id === m.id));
}

/** Autosave reports a failure once, not on every attempt, until a save works again. */
let autosaveErrorShown = false;
/** Media ids at the last blob clean-up (autosave runs it only when they change). */
let cleanedFor = '';

/**
 * Saves the project to this browser. `silent`: no success message.
 * `auto`: an automatic save – a failure is reported once, not every few seconds.
 */
export async function saveProject(opts: { silent?: boolean; auto?: boolean } = {}): Promise<boolean> {
  const { notify } = useUiStore.getState();
  if (useMediaStore.getState().importing > 0) {
    if (!opts.silent) notify('Please wait for media imports to finish before saving.', 'warning');
    return false;
  }
  const project = buildSavedProject();
  try {
    projectStorage.save(project);
    useProjectStore.getState().markSaved(project.savedAt);
    autosaveErrorShown = false;
    // Remove blobs of media that are no longer part of the project.
    const key = project.mediaIds.join(',');
    if (!opts.auto || key !== cleanedFor) {
      cleanedFor = key;
      mediaStorage.deleteAllExcept(new Set(project.mediaIds)).catch(() => undefined);
    }
    const notPersisted = useMediaStore.getState().items.filter((m) => !m.persisted).length;
    if (!opts.silent) {
      notify(
        notPersisted
          ? `Project saved. ${notPersisted} media file(s) could not be stored and won't be restored.`
          : 'Project saved.',
        notPersisted ? 'warning' : 'success',
      );
    }
    return true;
  } catch (err) {
    if (!opts.auto || !autosaveErrorShown) {
      autosaveErrorShown = !!opts.auto;
      notify(
        `${opts.auto ? 'Autosave' : 'Save'} failed: ${err instanceof Error ? err.message : 'storage unavailable'}. Download a project file (Export › Project file) to keep a copy.`,
        'error',
      );
    }
    return false;
  }
}

/** Restores the last saved project (metadata + stored media). Returns true if a project was found. */
export async function restoreProject(): Promise<boolean> {
  const saved = projectStorage.load();
  if (!saved) {
    // No project: drop any orphaned blobs from unsaved sessions.
    mediaStorage.clear().catch(() => undefined);
    return false;
  }
  useProjectStore.getState().loadProject({
    id: saved.id,
    createdAt: saved.createdAt,
    savedAt: saved.savedAt,
    document: saved.document,
  });
  loadExportSettings(saved.exportSettings);

  const records: StoredMediaRecordList = [];
  let missing = 0;
  try {
    for (const id of saved.mediaIds) {
      const rec = await mediaStorage.get(id);
      if (rec) records.push(rec);
      else missing++;
    }
    await mediaStorage.deleteAllExcept(new Set(saved.mediaIds));
  } catch {
    missing = saved.mediaIds.length - records.length;
  }
  useMediaStore.getState().restoreFromRecords(records);
  useMediaStore.getState().setMissing(saved.missingMedia ?? []);

  const { notify, setPreviewMedia } = useUiStore.getState();
  // Show the edited timeline when there is one; otherwise preview a source.
  const hasClips = Object.keys(useProjectStore.getState().document.clips).length > 0;
  const firstVisual = records.find((r) => r.meta.kind === 'video') ?? records[0];
  if (!hasClips && firstVisual) setPreviewMedia(firstVisual.id);
  notify(
    missing
      ? `Restored "${saved.document.name}". ${missing} media file(s) were unavailable.`
      : `Restored "${saved.document.name}".`,
    missing ? 'warning' : 'info',
  );
  return true;
}

/** Starts a fresh project and removes the saved one. */
export async function resetProject() {
  projectStorage.clear();
  await mediaStorage.clear().catch(() => undefined);
  useMediaStore.getState().clearAll();
  useProjectStore.getState().resetProject();
  loadExportSettings(undefined);
  const ui = useUiStore.getState();
  ui.setPreviewMedia(null);
  ui.setSelection({ kind: 'none' });
  ui.notify('Started a new project.', 'info');
}

/** Marks files written by exportProjectFile (older files, named *.reelforge.json, lack it). */
const PROJECT_FILE_FORMAT = 'cutistic-project';

/** Downloads the project description (settings, tracks, media list) as JSON; Open project reads it back. */
export function exportProjectFile() {
  const project = buildSavedProject();
  const listed: Omit<PersistedMediaMeta, 'thumbnail' | 'waveform'>[] = [...useMediaStore.getState().items, ...(project.missingMedia ?? [])].map(
    (m) => ({
      id: m.id,
      name: m.name,
      kind: m.kind,
      mimeType: m.mimeType,
      size: m.size,
      duration: m.duration,
      width: m.width,
      height: m.height,
      importedAt: m.importedAt,
    }),
  );
  // The media list says which files to locate when the project is opened again.
  const { missingMedia: _inList, ...rest } = project;
  const safeName = project.document.name.replace(/[^\w\- ]+/g, '').trim() || 'project';
  downloadFile(`${safeName}.cutistic.json`, JSON.stringify({ format: PROJECT_FILE_FORMAT, ...rest, media: listed }, null, 2));
}

// ---- Opening a project file --------------------------------------------------

export interface ProjectFile {
  project: SavedProject;
  /** The project's media (files are not inside a project file: they are located again). */
  media: PersistedMediaMeta[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const MEDIA_KINDS: MediaKind[] = ['video', 'image', 'audio'];
const TRACK_TYPES = ['video', 'overlay', 'text', 'audio'];

/** Whether a dropped / picked file looks like a project file rather than media. */
export const isProjectFile = (f: File) => /\.json$/i.test(f.name) || f.type === 'application/json';

/**
 * Reads a project file (from Download project file, or an older *.reelforge.json) and checks
 * it thoroughly, so a damaged or foreign file is refused before the current project is touched.
 * Throws an Error whose message is shown to the user.
 */
export function parseProjectFile(text: string): ProjectFile {
  const notProject = 'This is not a Cutistic project file.';
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(`${notProject} It could not be read as JSON – it may be damaged.`);
  }
  if (!isObj(raw)) throw new Error(notProject);
  if (isNum(raw.version) && raw.version > 1) throw new Error('This project file was made by a newer version of Cutistic. Reload the editor and try again.');
  const d = raw.document;
  if (raw.version !== 1 || !isObj(d) || !Array.isArray(d.tracks)) throw new Error(notProject);
  if (!d.tracks.every((t) => isObj(t) && typeof t.id === 'string' && TRACK_TYPES.includes(t.type as string))) {
    throw new Error('The project file is damaged: its track list is invalid.');
  }
  if (d.clips !== undefined && !isObj(d.clips)) throw new Error('The project file is damaged: its clip list is invalid.');
  for (const c of Object.values(d.clips ?? {})) {
    if (!isObj(c) || typeof c.id !== 'string' || typeof c.trackId !== 'string' || ![c.start, c.sourceIn, c.sourceOut].every(isNum)) {
      throw new Error('The project file is damaged: a clip is invalid.');
    }
  }
  const def = createDefaultDocument();
  let document: ProjectDocument;
  try {
    document = migrateDocument({
      ...def,
      ...(d as unknown as ProjectDocument),
      name: typeof d.name === 'string' && d.name.trim() ? d.name : def.name,
      canvas: { ...def.canvas, ...(isObj(d.canvas) ? d.canvas : {}) },
    });
    // The timeline must build: a document that would break the editor is refused here.
    buildTimelineSequence(document, new Map());
  } catch {
    throw new Error('The project file is damaged and cannot be opened.');
  }
  const media: PersistedMediaMeta[] = [];
  for (const m of Array.isArray(raw.media) ? raw.media : []) {
    if (!isObj(m) || typeof m.id !== 'string' || typeof m.name !== 'string' || !MEDIA_KINDS.includes(m.kind as MediaKind)) continue;
    media.push({
      id: m.id,
      name: m.name,
      kind: m.kind as MediaKind,
      mimeType: typeof m.mimeType === 'string' ? m.mimeType : 'application/octet-stream',
      size: isNum(m.size) ? m.size : 0,
      duration: isNum(m.duration) ? m.duration : undefined,
      width: isNum(m.width) ? m.width : undefined,
      height: isNum(m.height) ? m.height : undefined,
      importedAt: isNum(m.importedAt) ? m.importedAt : Date.now(),
    });
  }
  return {
    project: {
      version: 1,
      id: typeof raw.id === 'string' ? raw.id : createId('prj'),
      createdAt: isNum(raw.createdAt) ? raw.createdAt : Date.now(),
      savedAt: Date.now(),
      document,
      mediaIds: [],
      exportSettings: isObj(raw.exportSettings) ? (raw.exportSettings as unknown as SavedProject['exportSettings']) : undefined,
    },
    media,
  };
}

/** A project file waiting for the user to confirm that it replaces the current project. */
export const usePendingProjectFile = create<{ file: ProjectFile | null; fileName: string }>(() => ({ file: null, fileName: '' }));

/** Reads a picked / dropped project file; asks first when it would replace a project with content. */
export async function requestOpenProject(file: File) {
  const { notify, openDialog } = useUiStore.getState();
  if (useExportStore.getState().status === 'running') return notify('Wait for the export to finish before opening a project.', 'warning');
  if (useMediaStore.getState().importing > 0) return notify('Wait for the media imports to finish before opening a project.', 'warning');
  let parsed: ProjectFile;
  try {
    parsed = parseProjectFile(await file.text());
  } catch (err) {
    return notify(`Could not open "${file.name}": ${err instanceof Error ? err.message : 'unreadable file.'}`, 'error');
  }
  const doc = useProjectStore.getState().document;
  const empty = Object.keys(doc.clips).length === 0 && useMediaStore.getState().items.length === 0;
  if (empty) return void (await openProjectFile(parsed));
  usePendingProjectFile.setState({ file: parsed, fileName: file.name });
  openDialog('openProject');
}

/** Replaces the current project with an opened project file and saves it in this browser. */
export async function openProjectFile({ project, media }: ProjectFile) {
  // Files still stored in this browser (the same project opened again) reconnect by themselves.
  const getStored = (id: string) =>
    Promise.race([
      mediaStorage.get(id).catch(() => undefined),
      new Promise<undefined>((r) => setTimeout(() => r(undefined), 5000)),
    ]);
  const used = new Set(Object.values(project.document.clips).map((c) => c.mediaId));
  const records: StoredMediaRecord[] = [];
  const missing: PersistedMediaMeta[] = [];
  for (const m of media) {
    const rec = await getStored(m.id);
    if (rec && rec.blob.size === m.size) records.push(rec);
    else if (used.has(m.id)) missing.push(m);
  }

  const mediaStore = useMediaStore.getState();
  mediaStore.clearAll();
  useProjectStore.getState().loadProject({ id: project.id, createdAt: project.createdAt, savedAt: project.savedAt, document: project.document });
  loadExportSettings(project.exportSettings);
  mediaStore.restoreFromRecords(records);
  mediaStore.setMissing(missing);
  const ui = useUiStore.getState();
  ui.setSelection({ kind: 'none' });
  ui.setPreviewMedia(null);
  const firstVisual = records.find((r) => r.meta.kind === 'video') ?? records[0];
  if (!Object.keys(project.document.clips).length && firstVisual) ui.setPreviewMedia(firstVisual.id);
  await saveProject({ silent: true });

  track('project_open', { missing: missing.length });
  ui.notify(
    missing.length
      ? `Opened "${project.document.name}". ${missing.length} media file${missing.length === 1 ? ' is' : 's are'} not in this browser – click "Locate files" in the Media panel to add ${missing.length === 1 ? 'it' : 'them'} again.`
      : `Opened "${project.document.name}".`,
    missing.length ? 'warning' : 'success',
  );
}

/**
 * Pairs chosen files with missing media: same name and size first, then a unique match by
 * name, then a unique match by size (a renamed file). Exported for tests.
 */
export function matchMissingFiles(files: File[], missing: PersistedMediaMeta[]) {
  const ids = new Map<File, string>();
  const taken = new Set<string>();
  const unmatched: File[] = [];
  const rules: ((f: File, k: MediaKind, m: PersistedMediaMeta) => boolean)[] = [
    (f, _k, m) => m.name === f.name && m.size === f.size,
    (f, k, m) => m.kind === k && m.name.toLowerCase() === f.name.toLowerCase(),
    (f, k, m) => m.kind === k && m.size > 0 && m.size === f.size,
  ];
  let left = files.filter((f) => {
    const v = validateMediaFile(f);
    if (!v.ok) unmatched.push(f);
    return v.ok;
  });
  rules.forEach((rule, i) => {
    left = left.filter((f) => {
      const kind = (validateMediaFile(f) as { kind: MediaKind }).kind;
      const found = missing.filter((m) => !taken.has(m.id) && rule(f, kind, m));
      // An exact name + size match is safe to take; the looser rules need a single candidate.
      if (!found.length || (i > 0 && found.length > 1)) return true;
      ids.set(f, found[0].id);
      taken.add(found[0].id);
      return false;
    });
  });
  return { ids, unmatched: [...unmatched, ...left] };
}

/** Files dropped on the editor: a project file is opened, media is imported. */
export async function importDroppedFiles(list: FileList | File[]) {
  const files = Array.from(list);
  const projects = files.filter(isProjectFile);
  const media = files.filter((f) => !isProjectFile(f));
  if (projects.length > 1) useUiStore.getState().notify('Drop one project file at a time.', 'warning');
  else if (projects.length) await requestOpenProject(projects[0]);
  if (media.length) await useMediaStore.getState().importFiles(media);
}

/** Imports chosen files in place of missing media, so the clips that use them work again. */
export async function locateMissingFiles(files: File[]) {
  if (!files.length) return;
  const { notify } = useUiStore.getState();
  const { ids, unmatched } = matchMissingFiles(files, missingMedia());
  if (unmatched.length) {
    const names = unmatched.slice(0, 3).map((f) => `"${f.name}"`).join(', ') + (unmatched.length > 3 ? '…' : '');
    notify(`${names} ${unmatched.length === 1 ? "doesn't" : "don't"} match any missing file (compared by name and size), so ${unmatched.length === 1 ? 'it was' : 'they were'} not added.`, 'warning');
  }
  if (ids.size) await useMediaStore.getState().importFiles([...ids.keys()], { ids });
}
