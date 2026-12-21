import { useProjectStore } from '../../store/projectStore';
import { useMediaStore } from '../../store/mediaStore';
import { useUiStore } from '../../store/uiStore';
import { detectSilences, levelEnvelope, levelStats } from '../../engine/ai/audioAnalysis';
import { clipDuration, clipEnd } from '../../engine/timelineModel';
import { createId } from '../../utils/id';
import type { TimeRange } from '../../engine/rippleEdit';
import type { Clip, Keyframe } from '../../types';
import { runAiJob } from './aiJobs';
import { renderTimelineAudio } from './timelineAudio';
import { track } from '../analytics';

// ---------------------------------------------------------------------------
// Auto-ducking: background music gets quieter while someone speaks and comes
// back up in the pauses. The speech is found in the mix of every OTHER clip
// (the same offline mixdown the export uses); the result is written as volume
// keyframes on the music clips, so preview and export follow it and the user
// can still adjust each point by hand. One undo step.
// ---------------------------------------------------------------------------

export type DuckStrength = 'light' | 'medium' | 'strong';

/** Music level during speech, as a fraction of its normal volume. */
export const DUCK_LEVEL: Record<DuckStrength, number> = { light: 0.5, medium: 0.3, strong: 0.15 };

/** Seconds the music takes to go down before speech starts / come back after it ends. */
const ATTACK = 0.25;
const RELEASE = 0.5;
/** Pauses shorter than this keep the music down (no pumping between words). */
const MIN_PAUSE = 0.8;
/** Sounds shorter than this (clicks, breaths) don't duck the music. */
const MIN_SPEECH = 0.2;

const project = () => useProjectStore.getState();
const notify = (m: string, tone: 'info' | 'success' | 'warning' | 'error' = 'info') => useUiStore.getState().notify(m, tone);

/** Clips that can be ducked: audio or video with sound, on an unlocked track. */
export function duckableClips(ids: string[]): Clip[] {
  const doc = project().document;
  const media = useMediaStore.getState().items;
  return ids
    .map((id) => doc.clips[id])
    .filter((c): c is Clip => {
      if (!c || c.text) return false;
      const kind = media.find((m) => m.id === c.mediaId)?.kind;
      const tr = doc.tracks.find((t) => t.id === c.trackId);
      return (kind === 'audio' || kind === 'video') && !!tr && !tr.locked;
    });
}

/** Timeline ranges with speech: the complement of the pauses, without tiny blips. */
export function speechRanges(env: Float32Array, threshold: number, duration: number): TimeRange[] {
  const pauses = detectSilences(env, { threshold, minDuration: MIN_PAUSE, padding: 0 }, duration);
  const out: TimeRange[] = [];
  let t = 0;
  for (const p of pauses) {
    if (p.start - t >= MIN_SPEECH) out.push({ start: t, end: p.start });
    t = p.end;
  }
  if (duration - t >= MIN_SPEECH) out.push({ start: t, end: duration });
  return out;
}

/**
 * Volume keyframes (clip-local) for one clip: `base` outside speech, `base * level`
 * during it, with short ramps. Null when no speech overlaps the clip.
 */
export function duckKeyframes(clip: Pick<Clip, 'start' | 'sourceIn' | 'sourceOut' | 'speed'>, speech: TimeRange[], base: number, level: number): Keyframe[] | null {
  const start = clip.start;
  const dur = clipDuration(clip as Clip);
  const end = start + dur;
  const low = base * level;
  // Envelope points in timeline time; ramps that would overlap are merged so
  // the music stays down across short gaps.
  const pts: { t: number; v: number }[] = [];
  for (const r of speech) {
    if (r.end + RELEASE <= start || r.start - ATTACK >= end) continue;
    const last = pts[pts.length - 1];
    if (last && r.start - ATTACK <= last.t) {
      pts.pop();
      pts[pts.length - 1].t = Math.max(pts[pts.length - 1].t, r.end);
      pts.push({ t: r.end + RELEASE, v: base });
      continue;
    }
    pts.push({ t: r.start - ATTACK, v: base }, { t: r.start, v: low }, { t: r.end, v: low }, { t: r.end + RELEASE, v: base });
  }
  if (!pts.length) return null;
  const at = (t: number) => {
    if (t <= pts[0].t) return pts[0].v;
    for (let i = 1; i < pts.length; i++) {
      if (t <= pts[i].t) {
        const a = pts[i - 1];
        const b = pts[i];
        return b.t - a.t > 0 ? a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t) : b.v;
      }
    }
    return pts[pts.length - 1].v;
  };
  const kf = (t: number, v: number): Keyframe => ({ id: createId('kf'), time: Math.round(t * 1000) / 1000, value: Math.round(v * 1000) / 1000, easing: 'linear' });
  const out: Keyframe[] = [kf(0, at(start))];
  for (const p of pts) if (p.t - start > 0.002 && end - p.t > 0.002) out.push(kf(p.t - start, p.v));
  out.push(kf(dur, at(end)));
  return out;
}

/** The clip's normal volume: its static value, or the loudest keyframe (so ducking twice is safe). */
const baseVolume = (c: Clip) => {
  const list = c.keyframes?.volume;
  return list?.length ? Math.max(...list.map((k) => k.value)) : c.volume;
};

/**
 * Lowers the given music clips while the rest of the timeline has speech.
 * Returns how many clips were changed, or null when cancelled / failed.
 */
export async function duckMusic(musicIds: string[], strength: DuckStrength = 'medium'): Promise<number | null> {
  const music = duckableClips(musicIds);
  if (!music.length) {
    notify('Select the music clip(s) to lower under the voice.', 'info');
    return 0;
  }
  const doc = project().document;
  const musicSet = new Set(music.map((c) => c.id));
  const from = Math.min(...music.map((c) => c.start));
  const to = Math.max(...music.map(clipEnd));
  const others = Object.values(doc.clips).filter((c) => !musicSet.has(c.id) && c.start < to && clipEnd(c) > from).map((c) => c.id);
  return runAiJob('ducking', 'Auto-ducking', async (ctl) => {
    const audio = others.length ? await renderTimelineAudio({ clipIds: others, sampleRate: 16000 }, ctl, [0, 0.85]) : null;
    if (!audio) throw new Error('No voice was found: there is no other audible clip under the selected music (check muted tracks).');
    ctl.progress('Finding speech', 0.9);
    const env = levelEnvelope(audio.mono, audio.sampleRate);
    const { threshold } = levelStats(env);
    const speech = speechRanges(env, threshold, audio.duration);
    if (!speech.length) throw new Error('No speech was found under the selected music.');
    const level = DUCK_LEVEL[strength];
    let changed = 0;
    project().transaction(() => {
      for (const id of musicSet) {
        const c = project().document.clips[id];
        if (!c) continue;
        const keys = duckKeyframes(c, speech, baseVolume(c), level);
        if (!keys) continue;
        project().updateClip(id, { keyframes: { ...c.keyframes, volume: keys } });
        changed++;
      }
    });
    if (changed) {
      const talk = speech.reduce((s, r) => s + Math.max(0, Math.min(r.end, to) - Math.max(r.start, from)), 0);
      notify(`Music lowered under ${talk.toFixed(0)} s of speech in ${changed} clip${changed === 1 ? '' : 's'}. Undo with Ctrl+Z.`, 'success');
      track('ai_ducking', { clips: changed, strength });
    } else notify('No speech overlaps the selected music.', 'info');
    return changed;
  });
}

/** Removes the volume keyframes (ducking) from clips, keeping their normal volume. */
export function removeDucking(ids: string[]): number {
  const clips = duckableClips(ids).filter((c) => c.keyframes?.volume?.length);
  if (!clips.length) return 0;
  project().transaction(() => {
    for (const c of clips) {
      const keyframes = { ...c.keyframes };
      delete keyframes.volume;
      project().updateClip(c.id, { keyframes, volume: baseVolume(c) });
    }
  });
  notify(`Volume changes removed from ${clips.length} clip${clips.length === 1 ? '' : 's'}.`, 'success');
  return clips.length;
}
