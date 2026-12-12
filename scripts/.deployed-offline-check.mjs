import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'https://moustafaali-prog.github.io/al-basar-ai/?v=9a5b573-offline';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-IQ' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (err) => errors.push(String(err)));
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
await page.evaluate(async () => { await navigator.serviceWorker.ready; });
await page.waitForTimeout(5000);

const online = await page.evaluate(async () => {
  const keys = await caches.keys();
  const cache = await caches.open(keys.find((key) => key.startsWith('albasar-app-shell-')) || keys[0]);
  const entries = await cache.keys();
  const names = entries.map((entry) => entry.url.split('/').pop());
  return {
    controller: navigator.serviceWorker.controller?.scriptURL || null,
    keys,
    count: entries.length,
    hasAdaptive: names.some((name) => name.startsWith('AdaptiveAcuityStation-')),
    hasBiometry: names.some((name) => name.startsWith('OcularBiometryStation-')),
    hasCdss: names.some((name) => name.startsWith('CDSSAndEmpathySimulator-')),
    hasRegistration: names.some((name) => name.startsWith('RegistrationAndPaperStation-')),
    hasSupabase: names.some((name) => name.startsWith('supabase-')),
    hasCss: names.some((name) => name.endsWith('.css')),
    hasWebManifest: names.includes('manifest.webmanifest'),
  };
});

await context.setOffline(true);
const reloadErrors = [];
page.on('pageerror', (err) => reloadErrors.push(String(err)));
await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(1500);
const gateVisible = await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).count();
if (gateVisible) {
  await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).click();
  await page.waitForTimeout(600);
}

const offline = await page.evaluate(async () => {
  const keys = await caches.keys();
  const cache = await caches.open(keys[0]);
  const urls = (await cache.keys()).map((entry) => entry.url).filter((url) => url.endsWith('.js'));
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
    body: document.body.innerText.slice(0, 180),
    chunkChecks: checks,
  };
});

console.log(JSON.stringify({ online, offline, errors, reloadErrors }, null, 2));
await browser.close();
