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

  // Sizes follow the circle (phones differ a lot). Each button is a box of
  // icon + label; its far corner must stay inside the circle, and its near
  // edge must clear the ring around play.
  const R = size / 2;
  const n = items.length;
  const few = n <= 4;
  const font = few ? 11 : 9;
  const labelH = font + 3;
  let play = Math.round(Math.max(34, Math.min(48, size * (few ? 0.22 : 0.19))));
  let hub = play / 2 + 4; // keep-clear radius around play
  // Start at the top (with four: top, right, bottom, left — labels stay clear of play).
  const start = -90;
  const angle = (i: number) => ((start + (360 / n) * i) * Math.PI) / 180;
  // Rough label width (tight sans at this size) — enough to keep labels apart.
  const labelW = (t: string) => t.length * font * 0.56 + 2;
  let btn = few ? 40 : 34;
  let radius = 0;
  let itemW = 0;
  // Try the largest buttons first; if nothing fits, make play smaller and try again.
  outer: for (; play >= 30; play -= 4, hub = play / 2 + 4)
  for (btn = few ? 40 : 34; btn >= 22; btn -= 2) {
    itemW = Math.max(btn, few ? 52 : 46);
    const itemH = btn + labelH;
    radius = R - Math.hypot(itemW / 2, itemH / 2) - 4;
    if (radius - itemH / 2 < hub) continue;
    // Icon and label boxes of every button; none may touch another button's.
    const boxes = items.map((it, i) => {
      const cx = radius * Math.cos(angle(i));
      const top = radius * Math.sin(angle(i)) - itemH / 2;
      const lw = labelW(it.label);
      // The icon itself is ~60% of its (finger-sized) box: measure what shows.
      const pad = btn * 0.2;
      const iconTop = top + pad;
      const labelTop = top + btn + 3;
      return [
        [cx - btn / 2 + pad, iconTop, cx + btn / 2 - pad, iconTop + btn - pad * 2],
        [cx - lw / 2, labelTop, cx + lw / 2, labelTop + font],
      ];
    });
    const hit = (p: number[], q: number[]) => p[0] < q[2] + 2 && q[0] < p[2] + 2 && p[1] < q[3] + 2 && q[1] < p[3] + 2;
    const clash = boxes.some((bi, i) => boxes.some((bj, j) => j > i && bi.some((p) => bj.some((q) => hit(p, q)))));
    // …nor reach into the ring around play.
    const nearHub = boxes.some((bi) => bi.some(([x0, y0, x1, y1]) => Math.hypot(Math.max(x0, 0, -x1), Math.max(y0, 0, -y1)) < hub + 2));
    if (!clash && !nearHub) break outer;
  }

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
                <span className="mt-[3px] whitespace-nowrap" style={{ height: font }}>
                  {it.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
