/**
 * Development only: a stand-in for Netlify's floating "Powered by Netlify"
 * badge, which the live site shows at the bottom right of every page. Showing
 * it locally too lets us lay the UI out around it. Never part of a production
 * build (imported only under import.meta.env.DEV). Add ?nobadge to hide it.
 *
 * Taps go through it (pointer-events: none) so it never blocks testing.
 */
export function showDevBadge() {
  if (new URLSearchParams(location.search).has('nobadge')) return;
  if (document.getElementById('dev-netlify-badge')) return;
  const el = document.createElement('div');
  el.id = 'dev-netlify-badge';
  el.setAttribute('aria-hidden', 'true');
  el.title = 'Stand-in for the Netlify badge (dev only)';
  el.innerHTML =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#32e6e2" stroke-width="2.4" stroke-linecap="round">' +
    '<path d="M12 3v5M12 16v5M3 12h5M16 12h5"/></svg>' +
    '<span>Powered by <b>Netlify</b></span>';
  Object.assign(el.style, {
    position: 'fixed',
    right: '16px',
    bottom: '16px',
    zIndex: '2147483647',
    height: '40px',
    padding: '0 16px',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    borderRadius: '999px',
    background: '#0d2a33',
    border: '1px solid rgba(255,255,255,0.12)',
    color: '#ffffff',
    font: '500 14px/1 system-ui, sans-serif',
    boxShadow: '0 4px 16px rgba(0,0,0,0.35)',
    pointerEvents: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  document.body.appendChild(el);
}
