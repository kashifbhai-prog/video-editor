import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { BADGE_SPACE, isMobileLayout, useLandscape } from '../../mobile/mobileStore';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}

export function Dialog({ title, onClose, children, footer, width = 460 }: DialogProps) {
  const landscape = useLandscape();
  // On phones the live site shows Netlify's badge in the bottom-right corner:
  // upright, the dialog stays above it; sideways, its buttons sit on the left.
  const badge = BADGE_SPACE && isMobileLayout();
  return createPortal(
    <div
      className={cn('fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4', badge && !landscape && 'pb-[76px]')}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[min(85vh,100%)] w-full flex-col overflow-hidden rounded-lg border border-line-strong bg-panel shadow-2xl shadow-black/60"
        style={{ maxWidth: width }}
      >
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-line px-4">
          <h2 className="text-[13px] font-semibold">{title}</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded p-1 text-fg-muted hover:bg-hover hover:text-fg"
          >
            <X size={15} />
          </button>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        {footer && (
          <div className={cn('flex shrink-0 items-center gap-2 border-t border-line px-4 py-3', badge && landscape ? 'justify-start' : 'justify-end')}>
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
