import { chromium } from 'playwright';

const width = Number(process.argv[2] || 360);
const base = process.env.BASE_URL || 'http://localhost:4173/';
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width, height: 844 },
  deviceScaleFactor: 2,
  locale: 'ar-IQ',
  serviceWorkers: 'block',
});
const page = await context.newPage();
await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(600);
const localContinue = page.getByRole('button', { name: /المتابعة محلياً بدون حساب/ });
if (await localContinue.count()) {
  await localContinue.first().click();
  await page.waitForTimeout(600);
}
const info = await page.evaluate(() => {
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  };
  const header = document.querySelector('.topbar');
  const inner = document.querySelector('.topbar__inner');
  const stepper = document.querySelector('.stepper');
  const actions = document.querySelector('.topbar__actions');
  const brand = document.querySelector('.brand');
  const steps = Array.from(document.querySelectorAll('.stepper__step')).map((el) => ({
    label: el.textContent.trim(),
    ...box(el),
    scroll: el.scrollWidth,
  }));
  return {
    header: box(header),
    inner: box(inner),
    innerStyle: inner ? {
      display: getComputedStyle(inner).display,
      flexWrap: getComputedStyle(inner).flexWrap,
      gap: getComputedStyle(inner).gap,
      minHeight: getComputedStyle(inner).minHeight,
    } : null,
    brand: box(brand),
    stepper: box(stepper),
    stepperScroll: stepper ? { scrollWidth: stepper.scrollWidth, clientWidth: stepper.clientWidth } : null,
    actions: box(actions),
    steps,
    mainTop: box(document.querySelector('.app-main')),
  };
});
console.log(JSON.stringify(info, null, 2));
await page.screenshot({ path: `scripts/.prompt3-topbar-${width}.png` });
await browser.close();
