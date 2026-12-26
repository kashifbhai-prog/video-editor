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
 * The ring is an oval so it can use the panel's full width.
 */
export function ActionWheel({ className }: { className?: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const h = el.clientHeight;
      // No wider than 1.35× its height, so it still reads as a wheel.
      setBox({ w: Math.floor(Math.min(el.clientWidth, h * 1.35)), h: Math.floor(h) });
    });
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

  // Button size and ring radius follow the space available (phones differ a lot).
  const { w, h } = box;
  const size = Math.min(w, h);
  const many = items.length > 6;
  const btn = many ? (size >= 200 ? 38 : 34) : size >= 200 ? 44 : 38;
  const label = 14;
  const itemH = btn + label;
  const rx = Math.max(0, w / 2 - (btn + 18) / 2 - 2);
  const ry = Math.max(0, h / 2 - itemH / 2 - 2);
  const play = Math.max(40, Math.min(58, size * 0.27));
  // Start at the top; with four items sit them on the diagonals so they don't crowd play.
  const start = items.length === 4 ? -135 : -90;

  return (
    <div ref={boxRef} className={cn('relative flex min-h-0 items-center justify-center', className)} data-testid="m-wheel">
      {size > 0 && (
        <div className="relative" style={{ width: w, height: h }}>
          <div className="absolute inset-0 rounded-[50%] border border-line bg-panel-2" />
          <div
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-line bg-panel"
            style={{ width: play + 20, height: play + 20 }}
            aria-hidden
          />
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <PlayButton size={play} />
          </div>
          {items.map((it, i) => {
            const a = ((start + (360 / items.length) * i) * Math.PI) / 180;
            const x = w / 2 + rx * Math.cos(a);
            const y = h / 2 + ry * Math.sin(a);
            return (
              <button
                key={it.id}
                type="button"
                onClick={it.run}
                data-testid={count > 0 ? `m-act-${it.id}` : `m-wheel-${it.id}`}
                aria-label={it.label}
                aria-pressed={it.active}
                className={cn(
                  'absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center text-[10px] font-medium leading-none',
                  it.danger ? 'text-danger' : 'text-fg',
                )}
                style={{ left: x, top: y, width: btn + 18 }}
              >
                <span
                  className={cn(
                    'flex items-center justify-center rounded-full active:scale-95',
                    it.active ? 'bg-accent/25 text-accent' : 'bg-panel-3',
                  )}
                  style={{ width: btn, height: btn }}
                >
                  <it.icon size={btn * 0.46} />
                </span>
                <span className="mt-1 whitespace-nowrap" style={{ height: label - 4 }}>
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
