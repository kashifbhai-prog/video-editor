/**
 * Where the "Support Cutistic" buttons lead: straight to the payment page of the
 * Patreon "Supporter" tier ($3/month, rid=30414157), so nobody lands on the free
 * tier or the gift page by mistake. Also set in site/content.ts; keep both the same.
 */
export const SUPPORT_URL = 'https://www.patreon.com/checkout/Cutistic?rid=30414157';

/** A $3 post sold on Patreon: a one-time payment for people who don't want a monthly membership. */
export const SUPPORT_ONCE_URL = 'https://www.patreon.com/Cutistic/posts/support-cutistic-179563345';

export function openSupportPage() {
  window.open(SUPPORT_URL, '_blank', 'noopener');
}

export function openSupportOncePage() {
  window.open(SUPPORT_ONCE_URL, '_blank', 'noopener');
}
