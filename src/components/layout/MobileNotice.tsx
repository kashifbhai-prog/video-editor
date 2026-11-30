import { useEffect, useState } from 'react';
import { Check, Copy, Monitor, Send } from 'lucide-react';
import { track } from '../../services/analytics';
import { Dialog } from '../controls/Dialog';
import { Button } from '../controls/Button';

// ---------------------------------------------------------------------------
// On phones the editor is cramped and some can't export at all, so the first
// visit shows a short note suggesting a computer, with ways to send the link
// to yourself. Never blocks: "Continue on this phone" closes it for good.
// ---------------------------------------------------------------------------

const KEY = 'cutistic.mobileNotice.dismissed';
let shownTracked = false;

/** A touch device whose screen's short side is phone-sized (tablets and laptops are left alone). */
export function isPhone(): boolean {
  try {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    return coarse && Math.min(window.screen.width, window.screen.height) < 768;
  } catch {
    return false;
  }
}

function dismissed(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function MobileNotice() {
  const [open, setOpen] = useState(() => isPhone() && !dismissed());
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}/editor/`;
  const shortLink = link.replace(/^https?:\/\/(www\.)?/, '');

  useEffect(() => {
    // Module flag: StrictMode runs effects twice in development.
    if (open && !shownTracked) {
      shownTracked = true;
      track('mobile_notice_shown');
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const close = (action: string) => {
    track('mobile_notice_action', { action });
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* private mode: shown again next visit */
    }
    setOpen(false);
  };

  const copy = async () => {
    track('mobile_notice_action', { action: 'copy' });
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // Older browsers: select-and-copy fallback.
      const t = document.createElement('textarea');
      t.value = link;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    setCopied(true);
  };

  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`Cutistic – free video editor (open on a computer): ${link}`)}`;

  return (
    <Dialog title="Best on a computer" onClose={() => close('close')} width={400}>
      <div className="space-y-4 text-center" data-testid="mobile-notice">
        <Monitor size={36} className="mx-auto text-accent" aria-hidden />
        <div className="space-y-2">
          <p className="text-[15px] font-semibold text-fg">Cutistic works best on a laptop or PC</p>
          <p className="text-[13px] leading-relaxed text-fg-muted">
            Video editing needs a bigger screen and more power than a phone has. Open this link on your computer:
          </p>
          <p className="select-all rounded-md border border-line-strong bg-panel-2 px-3 py-2 font-mono text-[13px] text-fg">{shortLink}</p>
        </div>
        <div className="grid gap-2">
          <a
            href={whatsapp}
            target="_blank"
            rel="noopener"
            onClick={() => track('mobile_notice_action', { action: 'whatsapp' })}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-success text-[13px] font-semibold text-white hover:brightness-110"
          >
            <Send size={15} /> Send the link to WhatsApp
          </a>
          <Button className="h-10 justify-center text-[13px]" onClick={() => void copy()}>
            {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Link copied' : 'Copy link'}
          </Button>
          <button type="button" onClick={() => close('continue')} className="mt-1 text-[12px] text-fg-muted underline underline-offset-2 hover:text-fg">
            Continue on this phone anyway
          </button>
        </div>
      </div>
    </Dialog>
  );
}
