import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Cpu, Download, FileJson, Film, Heart, Loader2, Music, RotateCcw, X } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';
import { useProjectStore } from '../../store/projectStore';
import { useMediaStore } from '../../store/mediaStore';
import { exportProjectFile } from '../../services/projectService';
import {
  cancelExport,
  clearExportResult,
  getExportSettings,
  refreshCapabilities,
  setExportSettings,
  startExport,
  useExportStore,
} from '../../services/exportService';
import {
  applyPreset,
  AUDIO_BITRATES,
  AUDIO_EXPORT_BITRATES,
  AUDIO_FORMATS,
  audioBytesPerSecond,
  audioExportBitrate,
  audioFormatInfo,
  EXPORT_FRAME_RATES,
  EXPORT_RESOLUTIONS,
  exportSize,
  exportTooLongMessage,
  formatBitrate,
  presetBitrate,
  PRESETS,
  safeFileName,
  VIDEO_CODEC_LABEL,
} from '../../engine/export/exportSettings';
import type { ExportStage } from '../../engine/export/exporter';
import { ASPECT_RATIOS } from '../../utils/canvas';
import { longestEmptyGap, sequenceDuration } from '../../engine/timelineModel';
import { formatBytes, formatDuration } from '../../utils/format';
import type { AspectRatio, AudioExportFormat, ExportOutput, ExportPreset, ExportResolution, ExportVideoCodec, FrameRate } from '../../types';
import { Dialog } from '../controls/Dialog';
import { Button } from '../controls/Button';
import { Select } from '../controls/Select';
import { InfoRow, PropertyRow } from '../properties/PropertySection';
import { cn } from '../../utils/cn';
import { isMobileLayout, useLandscape } from '../../mobile/mobileStore';
import { ExportAd, exportAdsEnabled } from './ExportAd';
import { openSupportOncePage, openSupportPage } from '../../utils/support';

/** Shown after Download: a thank-you with a gentle ask to support the project on Patreon (monthly or once). */
function SupportThanks({ audio, onClose }: { audio: boolean; onClose: () => void }) {
  const phone = isMobileLayout();
  // A sideways phone is short: no big heart, and the two buttons side by side.
  const landscape = useLandscape();
  const short = phone && landscape;
  const btn = phone ? 'h-11! text-[14px]!' : 'h-9! text-[13px]!';
  const go = (open: () => void) => () => {
    open();
    onClose();
  };
  return (
    <Dialog
      title="Download started"
      onClose={onClose}
      width={420}
      footer={
        <Button onClick={onClose} className={cn(phone && 'h-10! px-4! text-[14px]!')} data-testid="thanks-close">
          Close
        </Button>
      }
    >
      <div className="flex flex-col items-center gap-3 py-1 text-center" data-testid="support-thanks">
        {!short && (
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#f472b6]/15">
            <Heart size={24} className="fill-current text-[#f472b6]" />
          </div>
        )}
        <p className="text-[15px] font-semibold">Your {audio ? 'audio file' : 'video'} is on its way! 🎉</p>
        <p className="text-[12px] leading-relaxed text-fg-muted">
          If Cutistic saved you some time today, a small <span className="font-medium text-fg">$3 a month</span> (or a one-time <span className="font-medium text-fg">$3</span>) on Patreon helps keep it running and growing.
          Thank you! 💖
        </p>
        <div className={cn('mt-1 flex w-full gap-2', short ? 'flex-row' : 'flex-col')}>
          <Button
            data-testid="thanks-support"
            onClick={go(() => openSupportPage('after_download'))}
            className={cn('w-full justify-center border-[#f472b6]/50! bg-[#f472b6]/20! font-semibold text-fg! hover:bg-[#f472b6]/30!', btn)}
          >
            <Heart size={phone ? 16 : 14} className="fill-current text-[#f472b6]" /> Support $3 / month
          </Button>
          <Button data-testid="thanks-support-once" onClick={go(() => openSupportOncePage('after_download'))} className={cn('w-full justify-center', btn)}>
            <Heart size={phone ? 16 : 14} className="text-[#f472b6]" /> One-time $3
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

const STAGE_LABEL: Record<ExportStage, string> = {
  prepare: 'Preparing media (demuxing & decoders)',
  audio: 'Mixing audio',
  video: 'Rendering & encoding video',
  finalize: 'Writing MP4 file',
  verify: 'Verifying output',
};

const AUDIO_STAGE_LABEL: Record<ExportStage, string> = {
  prepare: 'Loading the audio encoder',
  audio: 'Mixing audio',
  video: 'Mixing audio',
  finalize: 'Encoding the audio file',
  verify: 'Verifying output',
};

/** True when the timeline has a video or audio clip (something that can make sound). */
function useHasAudio() {
  const clips = useProjectStore((s) => s.document.clips);
  return useMediaStore((s) => Object.values(clips).some((c) => ['audio', 'video'].includes(s.items.find((m) => m.id === c.mediaId)?.kind ?? '')));
}

/** Video (MP4) or audio only (MP3 / M4A / WAV). */
function OutputSwitch({ value }: { value: ExportOutput }) {
  const options: { value: ExportOutput; label: string; icon: React.ReactNode }[] = [
    { value: 'video', label: 'Video (MP4)', icon: <Film size={13} /> },
    { value: 'audio', label: 'Audio only (MP3)', icon: <Music size={13} /> },
  ];
  return (
    <div role="radiogroup" aria-label="Export type" className="grid grid-cols-2 gap-1.5" data-testid="export-output">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => setExportSettings({ output: o.value })}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-md border px-2 py-2 text-[12px] font-medium transition-colors',
            value === o.value ? 'border-accent bg-accent-soft text-fg' : 'border-line-strong text-fg-muted hover:text-fg',
          )}
        >
          {o.icon} {o.label}
        </button>
      ))}
    </div>
  );
}

function AudioSettingsView() {
  const doc = useProjectStore((s) => s.document);
  const settings = useExportStore((s) => s.settings) ?? getExportSettings();
  const hasAudio = useHasAudio();
  const missing = useMediaStore((s) => Object.values(doc.clips).filter((c) => !c.text && s.items.find((m) => m.id === c.mediaId)?.status !== 'ready').length);
  const duration = sequenceDuration(doc);
  const tooLong = exportTooLongMessage(duration, longestEmptyGap(doc));
  const fmt = audioFormatInfo(settings.audioFormat);
  const isWav = fmt.value === 'wav';
  const bitrate = audioExportBitrate(settings);
  return (
    <div className="space-y-4" data-testid="audio-export">
      <OutputSwitch value="audio" />
      <p className="-mt-2 text-[11px] text-fg-subtle">Saves only the sound of your timeline – music, voice and the audio of your videos, with all volume changes and effects.</p>
      <div className="space-y-2.5">
        <PropertyRow label="File name">
          <div className="flex items-center gap-1">
            <input
              aria-label="Output file name"
              className="field"
              value={settings.fileName}
              onChange={(e) => setExportSettings({ fileName: e.target.value })}
              onBlur={(e) => setExportSettings({ fileName: safeFileName(e.target.value) })}
            />
            <span className="text-[11px] text-fg-subtle">.{fmt.ext}</span>
          </div>
        </PropertyRow>
        <PropertyRow label="Format">
          <Select<AudioExportFormat>
            ariaLabel="Audio format"
            value={fmt.value}
            options={AUDIO_FORMATS.map((f) => ({ value: f.value, label: f.label }))}
            onChange={(audioFormat) => setExportSettings({ audioFormat })}
          />
        </PropertyRow>
        {!isWav && (
          <PropertyRow label="Quality">
            <Select<number>
              ariaLabel="Audio quality"
              value={bitrate}
              options={AUDIO_EXPORT_BITRATES.map((b) => ({ value: b, label: `${b / 1000} kbps` }))}
              onChange={(audioBitrate) => setExportSettings({ audioBitrate })}
            />
          </PropertyRow>
        )}
      </div>
      <p className="-mt-1 text-[11px] text-fg-subtle">
        {fmt.hint}
        {!isWav && '. Quality: 128 kbps is enough for speech, 192 kbps is right for music, 320 kbps is the best.'}
      </p>
      <div className="space-y-1.5 rounded-md border border-line bg-panel-2 p-3" data-testid="export-summary">
        <InfoRow label="Output" value={<span className="font-mono">{fmt.label} · {isWav ? '16-bit' : `${bitrate / 1000} kbps`} · 48 kHz stereo</span>} />
        <InfoRow label="Duration" value={formatDuration(duration)} />
        <InfoRow label="Estimated size" value={`≈ ${formatBytes(audioBytesPerSecond(fmt.value, bitrate) * duration)}`} />
      </div>
      {!hasAudio && Object.keys(doc.clips).length > 0 && <Warn>The timeline has no video or audio clips, so there is no sound to export.</Warn>}
      {tooLong && <Warn>{tooLong}</Warn>}
      {missing > 0 && <Warn>{missing} clip(s) have missing media and must be removed, or their files located (Media panel › Locate files), before exporting.</Warn>}
      {Object.values(doc.clips).some((c) => c.reversed) && <p className="text-[11px] text-fg-subtle">Reversed clips are silent in the audio file (as in the preview).</p>}
    </div>
  );
}

const fmtClock = (s: number) => {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

function SettingsView() {
  const doc = useProjectStore((s) => s.document);
  const setAspectRatio = useProjectStore((s) => s.setAspectRatio);
  const caps = useExportStore((s) => s.capabilities);
  const probing = useExportStore((s) => s.probing);
  const settings = useExportStore((s) => s.settings) ?? getExportSettings();
  const missing = useMediaStore((s) => Object.values(doc.clips).filter((c) => !c.text && s.items.find((m) => m.id === c.mediaId)?.status !== 'ready').length);
  const duration = sequenceDuration(doc);
  const tooLong = exportTooLongMessage(duration, longestEmptyGap(doc));
  const { width, height } = exportSize(doc.canvas.aspectRatio, settings.resolution);
  const resSupport = caps?.video[settings.videoCodec].find((r) => r.resolution === settings.resolution);
  const hasAudio = useMediaStore((s) => Object.values(doc.clips).some((c) => ['audio', 'video'].includes(s.items.find((m) => m.id === c.mediaId)?.kind ?? '')));
  const audioBitrates = caps?.audioBitrates?.length ? caps.audioBitrates : AUDIO_BITRATES;
  // What the export will really use: the requested bitrate, or the highest one below it the browser accepts.
  const audioBitrate = [...audioBitrates].reverse().find((b) => b <= settings.audioBitrate) ?? audioBitrates[0];
  const estBytes = ((settings.videoBitrate + (caps?.audioCodec && hasAudio ? audioBitrate : 0)) * duration) / 8;

  // Re-probe when aspect or frame rate change (encoder support depends on both).
  useEffect(() => {
    void refreshCapabilities();
  }, [doc.canvas.aspectRatio, settings.frameRate]);

  const custom = (patch: Partial<typeof settings>) => setExportSettings({ ...patch, preset: 'custom' });
  const setPreset = (preset: ExportPreset) => setExportSettings(applyPreset(settings, preset, doc.canvas.aspectRatio));
  const codecSupported = (c: ExportVideoCodec) => !!caps?.video[c].some((r) => r.supported);

  return (
    <div className="space-y-4">
      <OutputSwitch value="video" />
      <div role="radiogroup" aria-label="Quality preset" className="grid grid-cols-4 gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.value}
            type="button"
            role="radio"
            aria-checked={settings.preset === p.value}
            title={p.description}
            onClick={() => setPreset(p.value)}
            className={cn(
              'rounded-md border px-2 py-1.5 text-[11px] transition-colors',
              settings.preset === p.value ? 'border-accent bg-accent-soft text-fg' : 'border-line-strong text-fg-muted hover:text-fg',
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      <p className="-mt-2 text-[11px] text-fg-subtle">{PRESETS.find((p) => p.value === settings.preset)?.description}</p>

      <div className="space-y-2.5">
        <PropertyRow label="File name">
          <div className="flex items-center gap-1">
            <input
              aria-label="Output file name"
              className="field"
              value={settings.fileName}
              onChange={(e) => setExportSettings({ fileName: e.target.value })}
              onBlur={(e) => setExportSettings({ fileName: safeFileName(e.target.value) })}
            />
            <span className="text-[11px] text-fg-subtle">.mp4</span>
          </div>
        </PropertyRow>
        <PropertyRow label="Aspect ratio">
          <Select<AspectRatio>
            ariaLabel="Export aspect ratio"
            value={doc.canvas.aspectRatio}
            options={ASPECT_RATIOS.map((a) => ({ value: a.value, label: `${a.label} – ${a.hint.split(' · ')[0]}` }))}
            onChange={(a) => setAspectRatio(a)}
          />
        </PropertyRow>
        <PropertyRow label="Resolution">
          <Select<ExportResolution>
            ariaLabel="Export resolution"
            value={settings.resolution}
            options={EXPORT_RESOLUTIONS.map((r) => {
              const sup = caps?.video[settings.videoCodec].find((x) => x.resolution === r.value);
              const size = exportSize(doc.canvas.aspectRatio, r.value);
              return { value: r.value, label: `${r.label} (${size.width}×${size.height})${sup && !sup.supported ? ' – unavailable' : ''}` };
            })}
            onChange={(resolution) => {
              const s = exportSize(doc.canvas.aspectRatio, resolution);
              const p = settings.preset === 'custom' ? 'standard' : settings.preset;
              setExportSettings({ resolution, preset: 'custom', videoBitrate: presetBitrate(p, s.width, s.height, settings.frameRate, settings.videoCodec) });
            }}
          />
        </PropertyRow>
        <PropertyRow label="Frame rate">
          <Select<FrameRate>
            ariaLabel="Export frame rate"
            value={settings.frameRate}
            options={EXPORT_FRAME_RATES.map((f) => ({ value: f, label: `${f} fps${f === doc.canvas.frameRate ? ' (project)' : ''}` }))}
            onChange={(frameRate) => custom({ frameRate })}
          />
        </PropertyRow>
        <PropertyRow label="Video codec">
          <Select<ExportVideoCodec>
            ariaLabel="Video codec"
            value={settings.videoCodec}
            options={(['avc', 'hevc'] as const).map((c) => ({ value: c, label: `${VIDEO_CODEC_LABEL[c]}${caps && !codecSupported(c) ? ' – unavailable' : ''}` }))}
            onChange={(videoCodec) => custom({ videoCodec })}
          />
        </PropertyRow>
        <PropertyRow label={`Video bitrate`}>
          <div className="flex items-center gap-2">
            <input
              type="range"
              aria-label="Video bitrate"
              min={0.5}
              max={80}
              step={0.5}
              value={settings.videoBitrate / 1e6}
              onChange={(e) => custom({ videoBitrate: Number(e.target.value) * 1e6 })}
              className="range w-full"
              style={{ ['--fill' as string]: `${(settings.videoBitrate / 80e6) * 100}%` }}
            />
            <span className="w-16 shrink-0 text-right font-mono text-[11px]">{formatBitrate(settings.videoBitrate)}</span>
          </div>
        </PropertyRow>
        <PropertyRow label="Audio bitrate">
          <Select<number>
            ariaLabel="Audio bitrate"
            value={audioBitrate}
            options={audioBitrates.map((b) => ({ value: b, label: `${b / 1000} kbps` }))}
            onChange={(audioBitrate) => custom({ audioBitrate })}
          />
        </PropertyRow>
      </div>

      <div className="space-y-1.5 rounded-md border border-line bg-panel-2 p-3" data-testid="export-summary">
        <InfoRow label="Output" value={<span className="font-mono">{width} × {height} · {settings.frameRate} fps · MP4</span>} />
        <InfoRow label="Video" value={`${VIDEO_CODEC_LABEL[settings.videoCodec]} · ${formatBitrate(settings.videoBitrate)}${caps ? (caps.hardwareAvc ? ' · hardware encoder available' : ' · software encoder') : ''}`} />
        <InfoRow
          label="Audio"
          value={
            !hasAudio
              ? 'No audio clips'
              : caps
                ? caps.audioCodec
                  ? `${caps.audioCodec === 'aac' ? 'AAC' : 'Opus'} · ${audioBitrate / 1000} kbps · 48 kHz stereo`
                  : 'No audio encoder in this browser – the video will be exported WITHOUT audio'
                : 'Checking…'
          }
        />
        <InfoRow label="Duration" value={formatDuration(duration)} />
        <InfoRow label="Estimated size" value={`≈ ${formatBytes(estBytes)}`} />
      </div>

      {probing && !caps && (
        <p className="flex items-center gap-1.5 text-[11px] text-fg-subtle">
          <Loader2 size={12} className="animate-spin" /> Checking encoder support…
        </p>
      )}
      {caps &&
        !caps.webCodecs &&
        (window.isSecureContext ? (
          <Warn>This browser has no WebCodecs video encoder, so it cannot render video files. Use a recent Chrome, Edge or Safari 16.4+ / Firefox 130+.</Warn>
        ) : (
          // Browsers only offer their video encoder on https:// (or localhost) pages.
          <Warn>
            Video export needs a secure page. This one was opened over plain http (address {location.host}), so the browser turns its video encoder off. Open
            it over https://, or as localhost.
          </Warn>
        ))}
      {caps?.webCodecs && resSupport && !resSupport.supported && <Warn>{resSupport.reason}. Choose a lower resolution or the other codec.</Warn>}
      {hasAudio && caps?.audioCodec === 'opus' && (
        <Warn>
          This browser can only save the sound as Opus. Some players and apps (Windows Media Player, WhatsApp, Instagram) play such files without sound. For
          sound that works everywhere, export in Chrome or Edge.
        </Warn>
      )}
      {tooLong && <Warn>{tooLong}</Warn>}
      {missing > 0 && <Warn>{missing} clip(s) have missing media and must be removed, or their files located (Media panel › Locate files), before exporting.</Warn>}
      {Object.values(doc.clips).some((c) => c.reversed) && (
        <p className="text-[11px] text-fg-subtle">Reversed clips are exported silent (as in the preview); their picture is rendered backwards.</p>
      )}

      <div className="flex items-start gap-3 rounded-md border border-line p-3">
        <FileJson size={18} className="mt-0.5 shrink-0 text-accent" />
        <div className="flex-1">
          <div className="text-[12px] font-medium">Project file (.json)</div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-fg-subtle">Your timeline, settings and media list (not the media files) – a backup you can open again with Open in the top bar.</p>
        </div>
        <Button
          onClick={() => {
            exportProjectFile();
            useUiStore.getState().notify('Project file downloaded.', 'success');
          }}
        >
          Download
        </Button>
      </div>
    </div>
  );
}

function Warn({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-1.5 rounded-md border border-warning/40 bg-warning/10 p-2 text-[11px] leading-relaxed text-warning">
      <AlertTriangle size={13} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function ProgressView() {
  const progress = useExportStore((s) => s.progress);
  const startedAt = useExportStore((s) => s.startedAt);
  const settings = useExportStore((s) => s.settings) ?? getExportSettings();
  const aspect = useProjectStore((s) => s.document.canvas.aspectRatio);
  const [now, setNow] = useState(performance.now());
  useEffect(() => {
    const iv = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(iv);
  }, []);
  const elapsed = (now - startedAt) / 1000;
  const p = progress?.progress ?? 0;
  // ETA from the rendering stage's frame rate (the dominant stage).
  const eta = p > 0.15 && p < 1 ? (elapsed / p) * (1 - p) : null;
  const { width, height } = exportSize(aspect, settings.resolution);
  const audioOnly = settings.output === 'audio';
  const fmt = audioFormatInfo(settings.audioFormat);
  return (
    <div className="space-y-4" data-testid="export-progress">
      <div className="flex items-center gap-2 text-[12px]">
        <Loader2 size={14} className="animate-spin text-accent" />
        <span>{progress ? (audioOnly ? AUDIO_STAGE_LABEL : STAGE_LABEL)[progress.stage] : 'Starting…'}</span>
      </div>
      <div className="space-y-1.5">
        <div
          role="progressbar"
          aria-label="Export progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(p * 100)}
          className="h-2 overflow-hidden rounded-full bg-panel-3"
        >
          <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${p * 100}%` }} />
        </div>
        <div className="flex justify-between font-mono text-[11px] text-fg-muted">
          <span>{Math.floor(p * 100)}%</span>
          {progress && progress.frames > 0 && (
            <span>
              frame {progress.frame} / {progress.frames}
            </span>
          )}
        </div>
      </div>
      {exportAdsEnabled() && <ExportAd />}
      <div className="space-y-1.5 rounded-md border border-line bg-panel-2 p-3">
        <InfoRow label="Elapsed" value={<span className="font-mono">{fmtClock(elapsed)}</span>} />
        <InfoRow label="Remaining" value={<span className="font-mono">{eta !== null ? `≈ ${fmtClock(eta)}` : '—'}</span>} />
        <InfoRow label="Output" value={audioOnly ? `${fmt.label} audio` : `${width} × ${height} · ${settings.frameRate} fps`} />
      </div>
      <p className="text-[11px] text-fg-subtle">You can keep editing other panels; don't close this tab until the export finishes.</p>
    </div>
  );
}

function ResultView() {
  const r = useExportStore((s) => s.result)!;
  return (
    <div className="space-y-3" data-testid="export-result">
      <div className="flex items-center gap-1.5 text-[12px] text-success">
        <CheckCircle2 size={14} /> Export complete and verified
      </div>
      {r.kind === 'audio' ? (
        <audio src={r.url} controls className="w-full" aria-label="Exported audio" />
      ) : (
        <video src={r.url} controls className="aspect-video w-full rounded-md bg-black" aria-label="Exported video" />
      )}
      <div className="space-y-1.5 rounded-md border border-line bg-panel-2 p-3">
        <InfoRow label="File" value={r.fileName} />
        <InfoRow label="Size" value={formatBytes(r.size)} />
        <InfoRow label="Duration" value={`${r.duration.toFixed(2)} s`} />
        {r.kind === 'audio' ? (
          <InfoRow label="Format" value={r.audioCodec ?? ''} />
        ) : (
          <>
        <InfoRow label="Resolution" value={`${r.width} × ${r.height} · ${r.frameRate} fps`} />
        <InfoRow label="Codecs" value={`${r.videoCodec}${r.audioCodec ? ` + ${r.audioCodec}` : ' (no audio)'}`} />
        <InfoRow
          label="Rendered in"
          value={
            <span className="inline-flex items-center gap-1">
              <Cpu size={11} /> {r.renderSeconds.toFixed(1)} s · {r.hardwareEncoding ? 'hardware' : 'software'} encoder
            </span>
          }
        />
          </>
        )}
      </div>
      {r.audioSkipped.length > 0 && (
        <p className="text-[11px] text-fg-subtle">Silent in the export (as in the preview): {r.audioSkipped.map((s) => `${s.name} – ${s.reason}`).join('; ')}</p>
      )}
    </div>
  );
}

export function ExportDialog() {
  const status = useExportStore((s) => s.status);
  const error = useExportStore((s) => s.error);
  const caps = useExportStore((s) => s.capabilities);
  const settings = useExportStore((s) => s.settings) ?? getExportSettings();
  const result = useExportStore((s) => s.result);
  const phone = isMobileLayout();
  const hasClips = useProjectStore((s) => Object.keys(s.document.clips).length > 0);
  const aspect = useProjectStore((s) => s.document.canvas.aspectRatio);
  const missingCount = useMediaStore((s) => {
    const clips = useProjectStore.getState().document.clips;
    return Object.values(clips).filter((c) => !c.text && s.items.find((m) => m.id === c.mediaId)?.status !== 'ready').length;
  });
  const close = () => useUiStore.getState().openDialog(null);
  const supported = !!caps?.video[settings.videoCodec].find((r) => r.resolution === settings.resolution)?.supported;
  const tooLong = useProjectStore((s) => !!exportTooLongMessage(sequenceDuration(s.document), { start: 0, length: 0 }));
  const audioOnly = settings.output === 'audio';
  const hasAudio = useHasAudio();
  const canExport = hasClips && (audioOnly ? hasAudio : supported) && !tooLong && missingCount === 0 && !!settings.fileName.trim();
  const size = useMemo(() => exportSize(aspect, settings.resolution), [aspect, settings.resolution]);
  const [thanks, setThanks] = useState(false);

  let body: React.ReactNode;
  let footer: React.ReactNode;
  if (status === 'running') {
    body = <ProgressView />;
    footer = (
      <>
        <Button onClick={close}>Hide</Button>
        <Button variant="danger" onClick={cancelExport}>
          <X size={13} /> Cancel export
        </Button>
      </>
    );
  } else if (status === 'done' && result) {
    body = <ResultView />;
    footer = (
      <>
        <Button onClick={() => clearExportResult()} className={cn(phone && 'h-10! whitespace-nowrap px-4! text-[14px]!')}>
          <RotateCcw size={phone ? 16 : 13} /> Export again
        </Button>
        <a
          href={result.url}
          download={result.fileName}
          title={`Download ${result.fileName}`}
          aria-label={`Download ${result.fileName}`}
          // The browser saves the file as usual; a moment later the thank-you appears.
          onClick={() => window.setTimeout(() => setThanks(true), 300)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md bg-accent px-3 font-medium text-white hover:bg-accent-hover',
            phone ? 'h-10 whitespace-nowrap rounded-lg px-4 text-[14px]' : 'h-7 text-[12px]',
          )}
        >
          {/* On a phone the file name doesn't fit; it is shown in the details above. */}
          <Download size={phone ? 16 : 13} /> {phone ? 'Download' : `Download ${result.fileName}`}
        </a>
      </>
    );
  } else {
    body = (
      <>
        {status === 'error' && error && (
          <div className="mb-4">
            <Warn>{error}</Warn>
          </div>
        )}
        {status === 'cancelled' && <p className="mb-4 text-[11px] text-fg-muted">Export cancelled. Nothing was saved.</p>}
        {audioOnly ? <AudioSettingsView /> : <SettingsView />}
      </>
    );
    footer = (
      <>
        <Button onClick={close}>Close</Button>
        <Button variant="primary" disabled={!canExport} onClick={() => void startExport()}>
          {audioOnly ? (
            <>
              <Music size={13} /> Export {audioFormatInfo(settings.audioFormat).label.split(' ')[0]}
            </>
          ) : (
            <>
              <Film size={13} /> Export {size.width}×{size.height}
            </>
          )}
        </Button>
      </>
    );
  }
  return (
    <Dialog title="Export" onClose={close} footer={footer} width={status === 'running' && exportAdsEnabled() ? 600 : 520}>
      {!hasClips && status !== 'running' && !result ? <p className="mb-3 text-[11px] text-fg-muted">The timeline is empty – add clips to export {audioOnly ? 'the audio' : 'a video'}.</p> : null}
      {body}
      {thanks && <SupportThanks audio={result?.fileName.toLowerCase().endsWith('.mp4') === false} onClose={() => setThanks(false)} />}
    </Dialog>
  );
}
