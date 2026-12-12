import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-IQ' });
const page = await context.newPage();
const failed = [];
page.on('requestfailed', (req) => failed.push({ url: req.url(), error: req.failure()?.errorText, type: req.resourceType() }));
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.evaluate(async () => { await navigator.serviceWorker.ready; });
await page.waitForTimeout(4000);

const before = await page.evaluate(async () => {
  const keys = await caches.keys();
  const cache = await caches.open(keys[0]);
  const entries = await cache.keys();
  const indexUrl = location.origin + '/';
  const indexCached = await cache.match(indexUrl);
  const indexText = indexCached ? (await indexCached.text()).slice(0, 700) : '';
  return {
    controller: navigator.serviceWorker.controller?.scriptURL || null,
    keys,
    count: entries.length,
    sample: entries.map((r) => r.url).slice(0, 8),
    indexCached: !!indexCached,
    indexText,
  };
});

await context.setOffline(true);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1500);
const after = await page.evaluate(async () => {
  const keys = await caches.keys();
  const cache = keys[0] ? await caches.open(keys[0]) : null;
  return {
    controller: navigator.serviceWorker.controller?.scriptURL || null,
    keys,
    body: document.body.innerText.slice(0, 120),
    scripts: Array.from(document.scripts).map((s) => s.src),
    cacheMatch: cache ? !!(await cache.match(location.origin + '/')) : false,
  };
});
console.log(JSON.stringify({ before, after, failed }, null, 2));
await browser.close();
