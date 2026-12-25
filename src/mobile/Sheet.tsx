import { useRef, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cn } from '../utils/cn';

interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Side panel (landscape) instead of a bottom sheet (portrait). */
  side?: boolean;
  /** Content manages its own scrolling (library panels with their own lists). */
  fill?: boolean;
}

/**
 * A tool's settings: slides up from the bottom in portrait (the player stays
 * visible above it), or fills the right-hand column in landscape. Drag the
 * grab handle down to close.
 */
export function Sheet({ title, onClose, children, side, fill }: SheetProps) {
  const ref = useRef<HTMLDivElement>(null);

  const onGrab = (e: React.PointerEvent) => {
    if (side) return;
    const el = ref.current;
    if (!el) return;
    const y0 = e.clientY;
    let dy = 0;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      dy = Math.max(0, ev.clientY - y0);
      el.style.transform = `translateY(${dy}px)`;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      el.style.transform = '';
      if (dy > 80) onClose();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={title}
      data-testid="m-sheet"
      data-sheet-title={title}
      className={cn(
        'flex min-h-0 flex-col bg-panel-2 text-fg',
        side
          ? 'h-full w-full border-l border-line-strong'
          : 'absolute inset-x-0 bottom-0 z-30 max-h-[62%] rounded-t-2xl border-t border-line-strong shadow-[0_-14px_40px_rgb(0_0_0/0.45)] m-sheet-in',
        fill && !side && 'h-[62%]',
      )}
    >
      {!side && (
        <div className="flex h-5 shrink-0 cursor-grab touch-none items-center justify-center" onPointerDown={onGrab} aria-hidden>
          <span className="h-1.5 w-10 rounded-full bg-line-strong" />
        </div>
      )}
      <div className={cn('flex shrink-0 items-center justify-between px-4', side ? 'h-12' : 'h-10')}>
        <h2 className="text-[16px] font-semibold">{title}</h2>
        <button
          type="button"
          aria-label="Done"
          data-testid="m-sheet-close"
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-panel-3 text-fg active:bg-hover"
        >
          <Check size={17} />
        </button>
      </div>
      <div className={cn('min-h-0 flex-1', fill ? 'flex flex-col overflow-hidden' : 'overflow-y-auto px-4 pb-6')}>{children}</div>
    </div>
  );
}
