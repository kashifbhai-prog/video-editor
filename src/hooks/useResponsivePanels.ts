import { useEffect } from 'react';
import { useUiStore } from '../store/uiStore';
import { PLAYER_MIN } from '../components/layout/ResizeHandle';

/** Left icon rail + the two splitters. */
const FIXED_CHROME = 62;

const PROPERTIES_BREAKPOINT = 1180;
const LIBRARY_BREAKPOINT = 860;

/** Collapses side panels when the viewport crosses narrow breakpoints. */
export function useResponsivePanels() {
  useEffect(() => {
    let lastWidth = window.innerWidth;
    const apply = (initial: boolean) => {
      const w = window.innerWidth;
      const ui = useUiStore.getState();
      const crossedDown = (bp: number) => (initial || lastWidth >= bp) && w < bp;
      const crossedUp = (bp: number) => lastWidth < bp && w >= bp;
      if (crossedDown(PROPERTIES_BREAKPOINT)) ui.setPropertiesOpen(false);
      if (crossedUp(PROPERTIES_BREAKPOINT)) ui.setPropertiesOpen(true);
      if (crossedDown(LIBRARY_BREAKPOINT)) ui.setLibraryOpen(false);
      if (crossedUp(LIBRARY_BREAKPOINT)) ui.setLibraryOpen(true);
      // Dragged panel widths that no longer leave the player room: back to the even split.
      const s = useUiStore.getState();
      const used = (s.libraryOpen ? (s.libraryWidth ?? 0) : 0) + (s.propertiesOpen ? (s.propertiesWidth ?? 0) : 0);
      if (used && used > w - FIXED_CHROME - PLAYER_MIN) {
        s.setPanelWidth('library', null);
        s.setPanelWidth('properties', null);
      }
      // Keep the timeline within bounds when the window shrinks.
      ui.setTimelineHeight(ui.timelineHeight);
      lastWidth = w;
    };
    apply(true);
    const onResize = () => apply(false);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
}
