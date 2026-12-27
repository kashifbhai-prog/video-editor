/**
 * Where the "Support Cutistic" buttons lead: straight to the payment page of the
 * Patreon "Supporter" tier ($3/month, rid=30414157), so nobody lands on the free
 * tier or the gift page by mistake. Also set in site/content.ts; keep both the same.
 */
export const SUPPORT_URL = 'https://www.patreon.com/checkout/Cutistic?rid=30414157';

export function openSupportPage() {
  window.open(SUPPORT_URL, '_blank', 'noopener');
}
