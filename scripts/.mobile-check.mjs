import { chromium } from 'playwright';

const base = 'http://localhost:4173/';
const browser = await chromium.launch({ headless: true });
const results = {};

// --- Mobile layout: fresh local-only session ------------------------------
const mobile = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: 'ar-IQ',
  serviceWorkers: 'block',
});
const page = await mobile.newPage();
const mobileErrors = [];
page.on('console', (msg) => { if (msg.type() === 'error') mobileErrors.push(msg.text()); });
page.on('pageerror', (err) => mobileErrors.push(String(err)));
await page.goto(base, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).click();
await page.waitForTimeout(500);
await page.evaluate(() => window.scrollTo(0, 0));

results.mobile = await page.evaluate(() => {
  const css = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return 'missing';
    const s = getComputedStyle(el);
    return { display: s.display, position: s.position, height: Math.round(el.getBoundingClientRect().height) };
  };
  const rect = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) };
  };
  return {
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    scrollY: window.scrollY,
    scrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    bodyPaddingBottom: getComputedStyle(document.body).paddingBottom,
    maxScrollY: document.documentElement.scrollHeight - window.innerHeight,
    lastStationBottom: Math.round(document.querySelector('.station-content')?.getBoundingClientRect().bottom || 0),
    stepIndicator: css('.step-indicator'),
    pageIntro: css('.page-intro'),
    coach: css('.coach-banner'),
    bottomTabs: css('.bottom-tabs'),
    mobileActions: css('.mobile-step-actions'),
    topbar: rect('.topbar'),
    coachRect: rect('.coach-banner'),
    stationRect: rect('.station-content'),
    firstHeading: document.querySelector('.station-content h2, .station-content h3')?.textContent?.trim().slice(0, 80),
    buttonsVisible: Array.from(document.querySelectorAll('.mobile-step-actions button')).map(b => ({ text: b.textContent.trim(), disabled: b.disabled })),
  };
});
await page.screenshot({ path: 'screenshots/.mobile-step1.png', fullPage: false });

// --- Lazy chunk failure: station error boundary ----------------------------
const failure = await browser.newContext({
  viewport: { width: 390, height: 844 },
  locale: 'ar-IQ',
  serviceWorkers: 'block',
});
const failPage = await failure.newPage();
const failErrors = [];
failPage.on('pageerror', (err) => failErrors.push(String(err)));
await failPage.route('**/RegistrationAndPaperStation-*.js', (route) => route.abort());
await failPage.goto(base, { waitUntil: 'networkidle' });
await failPage.evaluate(() => localStorage.clear());
await failPage.reload({ waitUntil: 'networkidle' });
await failPage.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).click();
await failPage.waitForTimeout(700);
results.failure = await failPage.evaluate(() => ({
  errorCard: !!document.querySelector('.app-error-card'),
  errorText: document.querySelector('.app-error-card')?.innerText?.slice(0, 220),
  retryButton: Array.from(document.querySelectorAll('.app-error-card button')).map(b => b.textContent.trim()),
  hasFallback: !!document.querySelector('.lazy-content-fallback'),
}));
await failPage.screenshot({ path: 'screenshots/.mobile-error.png', fullPage: false });

results.mobileErrors = mobileErrors;
results.failureErrors = failErrors;
console.log(JSON.stringify(results, null, 2));
await browser.close();
