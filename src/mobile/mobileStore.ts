import { create } from 'zustand';
import { useEffect, useState } from 'react';

// ---------------------------------------------------------------------------
// Phone layout: which layout to use, the open sheet and the orientation.
// ---------------------------------------------------------------------------

const LAYOUT_KEY = 'cutistic:layout';

/** A touch device whose screen's short side is phone-sized (tablets and laptops keep the desktop editor). */
function isPhoneDevice(): boolean {
  try {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    return coarse && Math.min(window.screen.width, window.screen.height) < 768;
  } catch {
    return false;
  }
}

/**
 * Whether the editor opens in the phone layout. `?layout=mobile` / `?layout=desktop`
 * overrides the detection for this tab (handy for testing on a computer).
 */
/**
 * The live site shows Netlify's floating "Powered by Netlify" badge at the
 * bottom right (it can't be turned off on our plan). The phone layout keeps
 * that corner free so the badge never covers buttons. Kept on local servers
 * too (where there is no badge) so the layout matches the live site;
 * ?nobadge turns it off.
 */
export const BADGE_SPACE = typeof location === 'undefined' || !new URLSearchParams(location.search).has('nobadge');

export function isMobileLayout(): boolean {
  try {
    const forced = new URLSearchParams(location.search).get('layout');
    if (forced === 'mobile' || forced === 'desktop') sessionStorage.setItem(LAYOUT_KEY, forced);
    const saved = sessionStorage.getItem(LAYOUT_KEY);
    if (saved === 'mobile') return true;
    if (saved === 'desktop') return false;
  } catch {
    /* storage unavailable: fall back to detection */
  }
  return isPhoneDevice();
}

/** Switches this tab to the other layout (reloads; the project is saved in the browser). */
export function switchLayout(to: 'mobile' | 'desktop') {
  try {
    sessionStorage.setItem(LAYOUT_KEY, to);
  } catch {
    /* ignore */
  }
  const url = new URL(location.href);
  url.searchParams.delete('layout');
  location.replace(url.toString());
}

export type MobileSheet =
  | 'media'
  | 'audio'
  | 'text'
  | 'canvas'
  | 'captions'
  | 'effects'
  | 'ai'
  | 'shorts'
  | 'edit'
  | 'speed'
  | 'volume'
  | 'filters'
  | 'transition'
  | 'cut'
  | 'more'
  | null;

/** The cut between two touching clips whose transition is being edited. */
export interface MobileCut {
  fromId: string;
  toId: string;
}

interface MobileState {
  sheet: MobileSheet;
  cut: MobileCut | null;
  /** Set by the new-project screen: the next videos added fill the frame (vertical shapes). */
  fillNextClips: boolean;
  openSheet: (sheet: MobileSheet) => void;
  closeSheet: () => void;
  /** Opens the transition picker for a cut (tap on the marker between two clips). */
  openCut: (cut: MobileCut) => void;
}

export const useMobileStore = create<MobileState>()((set, get) => ({
  sheet: null,
  cut: null,
  fillNextClips: false,
  // Tapping the open tool again closes it.
  openSheet: (sheet) => set({ sheet: get().sheet === sheet ? null : sheet }),
  closeSheet: () => set({ sheet: null }),
  openCut: (cut) => set({ sheet: 'cut', cut }),
}));

/** True when the screen is wider than tall (phone turned sideways). */
export function useLandscape(): boolean {
  const get = () => window.innerWidth > window.innerHeight;
  const [landscape, setLandscape] = useState(get);
  useEffect(() => {
    let width = window.innerWidth;
    const on = () => {
      // The on-screen keyboard only makes the page shorter. On a phone held
      // upright that can leave it wider than tall; switching layout then would
      // drop the text box being typed in (and close the keyboard). Turning the
      // phone always changes the width, so only a width change counts while typing.
      if (window.innerWidth === width && isTyping()) return;
      width = window.innerWidth;
      setLandscape(get());
    };
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => {
      window.removeEventListener('resize', on);
      window.removeEventListener('orientationchange', on);
    };
  }, []);
  return landscape;
}

function isTyping(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && !['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset'].includes((el as HTMLInputElement).type);
}
