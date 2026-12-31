// IndexNow: after every successful PRODUCTION deploy, tell Bing (and the other IndexNow search
// engines – Yandex, Seznam, Naver…) about every page in the sitemap, so new and changed pages
// are crawled within hours instead of weeks. Bing's index also feeds ChatGPT search and Copilot.
//
// Netlify runs a function named "deploy-succeeded" automatically when a deploy goes live.
// The key below is public by design: the same value is served at /8c14c769181629080a9b1524bfbe5f14.txt so the
// search engines can check that the request really comes from the owner of the site.

const KEY = '8c14c769181629080a9b1524bfbe5f14';
const INDEXNOW = 'https://api.indexnow.org/indexnow';

export const handler = async (event) => {
  try {
    const deploy = JSON.parse(event.body || '{}').payload ?? {};
    // Only the live site – not deploy previews or branch deploys.
    if (deploy.context !== 'production') return { statusCode: 200, body: 'skipped: ' + deploy.context };

    const site = (process.env.URL || 'https://cutistic.com').replace(/\/$/, '');
    const host = new URL(site).host;
    const xml = await (await fetch(site + '/sitemap.xml')).text();
    const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter((u) => new URL(u).host === host);
    if (!urlList.length) return { statusCode: 200, body: 'no urls' };

    const res = await fetch(INDEXNOW, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host, key: KEY, keyLocation: site + '/' + KEY + '.txt', urlList }),
    });
    console.log('IndexNow', res.status, urlList.length, 'urls');
    return { statusCode: 200, body: 'IndexNow ' + res.status + ' – ' + urlList.length + ' urls' };
  } catch (err) {
    // Never fail loudly: indexing is a bonus, the deploy is already live.
    console.log('IndexNow error', String(err));
    return { statusCode: 200, body: 'error' };
  }
};
