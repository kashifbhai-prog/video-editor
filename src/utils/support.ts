import { track } from '../services/analytics';

/**
 * Where the "Support Cutistic" buttons lead: straight to the payment page of the
 * Patreon "Supporter" tier ($3/month, rid=30414157), so nobody lands on the free
 * tier or the gift page by mistake. Also set in site/content.ts; keep both the same.
 */
export const SUPPORT_URL = 'https://www.patreon.com/checkout/Cutistic?rid=30414157';

/** A $3 post sold on Patreon: a one-time payment for people who don't want a monthly membership. */
export const SUPPORT_ONCE_URL = 'https://www.patreon.com/Cutistic/posts/support-cutistic-179563345';

/** Where a Support click came from, for the `support_click` analytics event. */
export type SupportPlace = 'editor_topbar' | 'mobile_header' | 'mobile_landscape' | 'mobile_more' | 'after_download';

export function openSupportPage(place: SupportPlace) {
  track('support_click', { plan: 'monthly', place });
  window.open(SUPPORT_URL, '_blank', 'noopener');
}

export function openSupportOncePage(place: SupportPlace) {
  track('support_click', { plan: 'one_time', place });
  window.open(SUPPORT_ONCE_URL, '_blank', 'noopener');
}
