import { chromium } from 'playwright';

const base = 'https://moustafaali-prog.github.io/al-basar-ai/?v=bd3833f-cold';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: 'ar-IQ',
  serviceWorkers: 'block',
});
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
const errors = [];
page.on('pageerror', (err) => errors.push(String(err)));
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(800);

const metrics = await page.evaluate(() => {
  const nav = performance.getEntriesByType('navigation')[0];
  const resources = performance.getEntriesByType('resource');
  const js = resources.filter((entry) => entry.name.endsWith('.js')).map((entry) => ({
    name: entry.name.split('/').pop(),
    encoded: entry.encodedBodySize,
    transfer: entry.transferSize,
    duration: Math.round(entry.duration),
  }));
  const css = resources.filter((entry) => entry.name.endsWith('.css')).map((entry) => ({
    name: entry.name.split('/').pop(),
    encoded: entry.encodedBodySize,
    transfer: entry.transferSize,
  }));
  const cssStyle = (selector) => {
    const element = document.querySelector(selector);
    if (!element) return 'missing';
    const style = getComputedStyle(element);
    return { display: style.display, position: style.position, height: Math.round(element.getBoundingClientRect().height) };
  };
  return {
    fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0),
    dcl: Math.round(nav.domContentLoadedEventEnd),
    load: Math.round(nav.loadEventEnd),
    ttfb: Math.round(nav.responseStart),
    js,
    css,
    totalJsEncoded: js.reduce((sum, item) => sum + item.encoded, 0),
    totalJsTransfer: js.reduce((sum, item) => sum + item.transfer, 0),
    totalCssEncoded: css.reduce((sum, item) => sum + item.encoded, 0),
    totalCssTransfer: css.reduce((sum, item) => sum + item.transfer, 0),
    gate: !!document.querySelector('.auth-dialog'),
    horizontalOverflow: document.documentElement.scrollWidth - innerWidth,
    bodyPaddingBottom: getComputedStyle(document.body).paddingBottom,
    stepIndicator: cssStyle('.step-indicator'),
    pageIntro: cssStyle('.page-intro'),
    coach: cssStyle('.coach-banner'),
    bottomTabs: cssStyle('.bottom-tabs'),
    mobileActions: cssStyle('.mobile-step-actions'),
    scrollY: window.scrollY,
  };
});

console.log(JSON.stringify({ metrics, errors }, null, 2));
await browser.close();
