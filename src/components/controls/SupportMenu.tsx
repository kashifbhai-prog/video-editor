import { useRef, useState, type MouseEvent } from 'react';
import { Heart, HeartHandshake } from 'lucide-react';
import { ContextMenu } from './ContextMenu';
import { track } from '../../services/analytics';
import { openSupportOncePage, openSupportPage, type SupportPlace } from '../../utils/support';

/**
 * The Support buttons open a small menu: support every month, or just once.
 * Put `toggle` and `onPointerDown` on the button; render `menu` next to it.
 */
export function useSupportMenu(place: SupportPlace) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  // Pressing the button while the menu is open also counts as an "outside" press: the
  // menu's capture listener closes it before the button's own handlers run. Remember that
  // this press closed it, so the click that follows doesn't open it again.
  const pressedWhileOpen = useRef(false);
  const closedAt = useRef(-1e9);
  const close = () => {
    closedAt.current = performance.now();
    setAt(null);
  };
  const onPointerDown = () => {
    pressedWhileOpen.current = !!at || performance.now() - closedAt.current < 100;
  };
  const toggle = (e: MouseEvent<HTMLElement>) => {
    const wasOpen = at || pressedWhileOpen.current;
    pressedWhileOpen.current = false;
    if (wasOpen) return close();
    const r = e.currentTarget.getBoundingClientRect();
    // Under the button, right-aligned with it (the menu is 230 px wide and kept on screen).
    setAt({ x: r.right - 230, y: r.bottom + 6 });
    track('support_menu_open', { place });
  };
  const menu = at ? (
    <ContextMenu
      x={at.x}
      y={at.y}
      label="Support Cutistic"
      onClose={close}
      items={[
        { id: 'monthly', label: 'Support $3 / month', icon: Heart, onSelect: () => openSupportPage(place) },
        { id: 'once', label: 'One-time $3', icon: HeartHandshake, onSelect: () => openSupportOncePage(place) },
      ]}
    />
  ) : null;
  return { toggle, onPointerDown, menu, open: !!at };
}
