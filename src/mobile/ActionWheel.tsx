import { useLayoutEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ImagePlus, Music, Sparkles, Type } from 'lucide-react';
import { cn } from '../utils/cn';
import { PlayButton } from './MobilePlayer';
import { useClipActions } from './MobileBars';
import { useMobileStore } from './mobileStore';

interface WheelItem {
  id: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
  danger?: boolean;
  active?: boolean;
}

/**
 * Landscape controls, KineMaster style: play in the middle, the things you can
 * do right now around it. With no clip selected: add media, audio, text,
 * effects. With a clip selected: that clip's actions (Done sits in the header).
 * A true circle; every button (icon and label) sits fully inside it.
 */
export function ActionWheel({ className }: { className?: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(0);
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize(Math.floor(Math.min(el.clientWidth, el.clientHeight))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { actions, count } = useClipActions();
  const sheet = useMobileStore((s) => s.sheet);
  const openSheet = useMobileStore((s) => s.openSheet);

  const items: WheelItem[] =
    count > 0
      ? actions
      : [
          { id: 'media', label: 'Media', icon: ImagePlus, run: () => openSheet('media'), active: sheet === 'media' },
          { id: 'audio', label: 'Audio', icon: Music, run: () => openSheet('audio'), active: sheet === 'audio' },
          { id: 'text', label: 'Text', icon: Type, run: () => openSheet('text'), active: sheet === 'text' },
          { id: 'effects', label: 'Effects', icon: Sparkles, run: () => openSheet('effects'), active: sheet === 'effects' },
        ];

  // Real label sizes: phones with a bigger system font draw text larger than
  // its CSS size, so measure the labels instead of guessing.
  const measureRef = useRef<HTMLDivElement>(null);
  const [metrics, setMetrics] = useState<{ w: number[]; h: number } | null>(null);
  const labelKey = items.map((it) => it.label).join('|');
  useLayoutEffect(() => {
    const el = measureRef.current;
    if (!el) return;
    const spans = Array.from(el.children) as HTMLElement[];
    const measure = () => {
      // Measure the glyphs themselves (they reach past a tight line box).
      const rects = spans.map((sp) => {
        const r = document.createRange();
        r.selectNodeContents(sp);
        return r.getBoundingClientRect();
      });
      const w = rects.map((r) => r.width);
      const h = Math.max(MEASURE_PX, ...rects.map((r) => r.height));
      setMetrics((m) => (m && m.h === h && m.w.join() === w.join() ? m : { w, h }));
    };
    measure();
    // Font settings can change while open (or web fonts load late): measure again.
    const ro = new ResizeObserver(measure);
    spans.forEach((sp) => ro.observe(sp));
    return () => ro.disconnect();
  }, [labelKey]);

  const lay = layoutWheel(size, items.length, metrics ?? { w: items.map((it) => it.label.length * MEASURE_PX * 0.56), h: MEASURE_PX * 1.2 });
  const { R, play, btn, radius, itemW, font, labels } = lay;
  const angle = (i: number) => ((START + (360 / items.length) * i) * Math.PI) / 180;

  return (
    <div ref={boxRef} className={cn('relative flex min-h-0 items-center justify-center', className)} data-testid="m-wheel">
      {size > 0 && (
        <div className="relative" style={{ width: size, height: size }}>
          <div className="absolute inset-0 rounded-full border border-line bg-panel-2" />
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <PlayButton size={play} />
          </div>
          {items.map((it, i) => {
            const a = angle(i);
            const x = R + radius * Math.cos(a);
            const y = R + radius * Math.sin(a);
            return (
              <button
                key={it.id}
                type="button"
                onClick={it.run}
                data-testid={count > 0 ? `m-act-${it.id}` : `m-wheel-${it.id}`}
                aria-label={it.label}
                aria-pressed={it.active}
                className={cn(
                  'absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center font-medium leading-none tracking-tight active:opacity-60',
                  it.danger ? 'text-danger' : 'text-fg',
                )}
                style={{ left: x, top: y, width: itemW, fontSize: font }}
                title={labels ? undefined : it.label}
              >
                <span
                  className={cn(
                    'flex items-center justify-center',
                    it.active && 'text-accent',
                  )}
                  style={{ width: btn, height: btn }}
                >
                  <it.icon size={Math.round(btn * 0.6)} />
                </span>
                {labels && (
                  <span className="mt-[3px] whitespace-nowrap leading-none">{it.label}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
      <div ref={measureRef} aria-hidden className="pointer-events-none invisible absolute left-0 top-0 font-medium leading-none tracking-tight">
        {items.map((it) => (
          <span key={it.id} className="absolute whitespace-nowrap" style={{ fontSize: MEASURE_PX }}>
            {it.label}
          </span>
        ))}
      </div>
    </div>
  );
}

const MEASURE_PX = 10;
// Start at the top (with four: top, right, bottom, left — labels stay clear of play).
const START = -90;

/**
 * Sizes follow the circle (phones differ a lot). Each button is a box of icon +
 * label; its far corner must stay inside the circle, no box may touch another,
 * and all must keep well clear of play so play stays easy to tap. Tries big
 * icons and labels first, then smaller, then icons without labels.
 * `m` holds label widths and line height measured at MEASURE_PX.
 */
function layoutWheel(size: number, n: number, m: { w: number[]; h: number }) {
  const R = size / 2;
  const few = n <= 4;
  const angle = (i: number) => ((START + (360 / n) * i) * Math.PI) / 180;
  const fonts = few ? [11, 10, 9, 8] : [9, 8];
  const tries: { font: number; labels: boolean }[] = [...fonts.map((font) => ({ font, labels: true })), { font: 9, labels: false }];
  const maxPlay = Math.round(Math.max(34, Math.min(48, size * (few ? 0.22 : 0.19))));
  let last = { R, play: 30, btn: 22, radius: Math.max(0, R - 20), itemW: 30, font: 9, labels: false };
  for (const { font, labels } of tries) {
    const k = font / MEASURE_PX;
    const lh = labels ? m.h * k : 0;
    const gap = labels ? 3 : 0;
    for (let play = maxPlay; play >= 30; play -= 4) {
      const hub = play / 2 + 10; // generous keep-clear ring so play is easy to hit
      for (let btn = few ? 40 : 34; btn >= 24; btn -= 2) {
        const lws = m.w.map((w) => (labels ? w * k + 2 : 0));
        const itemW = Math.max(btn, ...lws);
        const itemH = btn + gap + lh;
        const radius = R - Math.hypot(itemW / 2, itemH / 2) - 3;
        last = { R, play, btn, radius, itemW, font, labels };
        if (radius - itemH / 2 < hub) continue;
        const boxes = lws.map((lw, i) => {
          const cx = radius * Math.cos(angle(i));
          const top = radius * Math.sin(angle(i)) - itemH / 2;
          const pad = btn * 0.2; // the icon itself is ~60% of its finger-sized box
          const out = [[cx - btn / 2 + pad, top + pad, cx + btn / 2 - pad, top + btn - pad]];
          if (labels) out.push([cx - lw / 2, top + btn + gap, cx + lw / 2, top + itemH]);
          return out;
        });
        const hit = (p: number[], q: number[]) => p[0] < q[2] + 4 && q[0] < p[2] + 4 && p[1] < q[3] + 4 && q[1] < p[3] + 4;
        const clash = boxes.some((bi, i) => boxes.some((bj, j) => j > i && bi.some((p) => bj.some((q) => hit(p, q)))));
        const nearHub = boxes.some((bi) => bi.some(([x0, y0, x1, y1]) => Math.hypot(Math.max(x0, 0, -x1), Math.max(y0, 0, -y1)) < hub));
        if (!clash && !nearHub) return last;
      }
    }
  }
  return last;
}
