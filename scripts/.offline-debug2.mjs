import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-IQ' });
const page = await context.newPage();
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.evaluate(async () => { await navigator.serviceWorker.ready; });
await page.waitForTimeout(4000);
const info = await page.evaluate(async () => {
  const keys = await caches.keys();
  const cache = await caches.open(keys[0]);
  const urls = (await cache.keys()).map((r) => r.url);
  const target = location.origin + '/assets/index-ux7ogi8j.js';
  const direct = await cache.match(target);
  const asRequest = await cache.match(new Request(target, { mode: 'cors', credentials: 'same-origin' }));
  const index = await cache.match(location.origin + '/');
  const indexHtml = index ? await index.text() : '';
  return {
    urls,
    direct: !!direct,
    asRequest: !!asRequest,
    indexScripts: Array.from(indexHtml.matchAll(/assets\/[^"']+\.(?:js|css)/g)).map((m) => m[0]),
  };
});
console.log(JSON.stringify(info, null, 2));
await browser.close();
