import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-IQ' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (err) => errors.push(String(err)));
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.evaluate(async () => {
  await navigator.serviceWorker.ready;
});
await page.waitForTimeout(3500);

const online = await page.evaluate(async () => {
  const keys = await caches.keys();
  const cache = await caches.open(keys.find((k) => k.startsWith('albasar-app-shell-')) || keys[0]);
  const entries = await cache.keys();
  const names = entries.map((r) => r.url.split('/').pop());
  return {
    keys,
    count: entries.length,
    hasAdaptive: names.some((n) => n.startsWith('AdaptiveAcuityStation-')),
    hasBiometry: names.some((n) => n.startsWith('OcularBiometryStation-')),
    hasCdss: names.some((n) => n.startsWith('CDSSAndEmpathySimulator-')),
    hasRegistration: names.some((n) => n.startsWith('RegistrationAndPaperStation-')),
    hasSupabase: names.some((n) => n.startsWith('supabase-')),
    hasCss: names.some((n) => n.endsWith('.css')),
    hasWebManifest: names.includes('manifest.webmanifest'),
    hasBuildManifest: names.includes('manifest.json'),
  };
});

await context.setOffline(true);
const reloadErrors = [];
page.on('pageerror', (err) => reloadErrors.push(String(err)));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1200);
await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).click();
await page.waitForTimeout(500);

const offline = await page.evaluate(async () => {
  const keys = await caches.keys();
  const cache = await caches.open(keys[0]);
  const urls = (await cache.keys()).map((r) => r.url).filter((url) => url.endsWith('.js'));
  const checks = [];
  for (const url of urls) {
    try {
      const response = await fetch(url);
      checks.push({ name: url.split('/').pop(), ok: response.ok, status: response.status });
    } catch (error) {
      checks.push({ name: url.split('/').pop(), ok: false, error: String(error) });
    }
  }
  return {
    title: document.title,
    hasShell: !!document.querySelector('.app-shell'),
    hasStation: !!document.querySelector('.station-content'),
    gate: !!document.querySelector('.auth-dialog'),
    body: document.body.innerText.slice(0, 160),
    chunkChecks: checks,
  };
});

console.log(JSON.stringify({ online, offline, errors, reloadErrors }, null, 2));
await browser.close();
