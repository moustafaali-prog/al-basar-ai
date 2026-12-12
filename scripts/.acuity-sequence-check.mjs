import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:3000/';
const browser = await chromium.launch({ headless: true });

const fail = (message) => {
  throw new Error(message);
};
const assert = (condition, message) => {
  if (!condition) fail(message);
};

async function clickText(page, text, mode = 'exact') {
  const found = await page.evaluate(({ text, mode }) => {
    const button = Array.from(document.querySelectorAll('button')).find((item) => {
      const label = item.textContent.trim();
      if (mode === 'startsWith') return label.startsWith(text);
      if (mode === 'includes') return label.includes(text);
      return label === text;
    });
    if (!button) return false;
    button.click();
    return true;
  }, { text, mode });
  if (!found) fail(`missing button: ${text}`);
  await page.waitForTimeout(220);
}

async function setupJourney(page, childName) {
  // Each scenario runs in a fresh browser context, so storage is empty by
  // construction. (Clearing localStorage inside a page that already holds a
  // live draft cannot work: the app flushes the draft back to storage on
  // pagehide/visibilitychange.)
  await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(400);

  await page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' }).click();
  await page.waitForTimeout(500);

  await page.locator('input[placeholder="مدرسة..."]').fill('مدرسة النور الابتدائية');
  await page.locator('select').selectOption({ label: 'حكومي حضري' });
  await page.locator('input[placeholder="NURSE-01"]').fill('NURSE-01');
  await clickText(page, 'كود تلقائي');
  await clickText(page, 'الصف 1', 'startsWith');
  await clickText(page, 'موجودة وموقعة', 'startsWith');
  await clickText(page, 'ذكر', 'includes');
  await clickText(page, 'بدون نظارة', 'includes');
  await clickText(page, 'بدء المؤقت');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    document.querySelectorAll('button').forEach((button) => {
      if (button.textContent.trim() === '6/6') button.click();
    });
  });
  await page.waitForTimeout(300);
  await clickText(page, 'متابعة إلى فحص البصر', 'startsWith');
  await page.waitForSelector('.who-eyes-step2', { timeout: 15000 });
  await page.waitForTimeout(500);
  await clickText(page, 'ابدأ الآن');
  await page.waitForSelector('.acuity-eye-badge', { timeout: 5000 });
}

async function readStage(page) {
  return page.evaluate(() => {
    const holder = document.querySelector('.optotype-holder');
    const letter = holder?.querySelector('.hotv-letter')?.textContent?.trim() || null;
    let rotation = null;
    if (!letter) {
      const rotated = holder?.querySelector('div[style*="rotate"]');
      const match = rotated?.getAttribute('style')?.match(/rotate\((-?\d+)deg\)/);
      rotation = match ? ((Number(match[1]) % 360) + 360) % 360 : null;
    }
    return {
      letter,
      rotation,
      eye: document.querySelector('.acuity-eye-badge strong')?.textContent?.trim() || null,
      lineText: document.querySelector('.acuity-eye-badge__line')?.textContent?.trim() || null,
      completion: document.body.innerText.includes('اكتمل فحص العينين'),
      switchGate: document.body.innerText.includes('انتقل إلى العين اليسرى'),
    };
  });
}

const E_KEYS = { 0: 'ArrowRight', 90: 'ArrowDown', 180: 'ArrowLeft', 270: 'ArrowUp' };

async function answer(page, correct) {
  const stage = await readStage(page);
  assert(stage.letter || stage.rotation !== null, 'no optotype on stage');
  let key;
  if (stage.letter) {
    key = correct
      ? stage.letter
      : ['H', 'O', 'T', 'V'].find((letter) => letter !== stage.letter);
  } else {
    const correctKey = E_KEYS[stage.rotation];
    key = correct
      ? correctKey
      : Object.values(E_KEYS).find((value) => value !== correctKey);
  }
  await page.evaluate((value) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }));
  }, key);
  await page.waitForTimeout(150);
  return stage;
}

function parseLine(stage) {
  const match = stage.lineText?.match(/السطر\s*(\d+)\/(\d+)/);
  return match ? { line: Number(match[1]), total: Number(match[2]) } : null;
}

async function runAllCorrect(page, eyeName) {
  const lines = [];
  const eyes = new Set();
  for (let index = 0; index < 24; index += 1) {
    const stage = await readStage(page);
    if (stage.switchGate || stage.completion) break;
    const parsed = parseLine(stage);
    assert(parsed, `missing line progress before answer ${index + 1}`);
    lines.push(parsed.line);
    eyes.add(stage.eye);
    await answer(page, true);
  }
  return { lines, eyes: [...eyes] };
}

const errors = [];
const contexts = [];
const openSession = async (label) => {
  const sessionContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'ar-IQ',
    serviceWorkers: 'block',
  });
  contexts.push(sessionContext);
  const sessionPage = await sessionContext.newPage();
  sessionPage.on('pageerror', (error) => errors.push(`${label}: ${error}`));
  sessionPage.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${label}: ${message.text()}`);
  });
  return sessionPage;
};
const page = await openSession('A');

const result = {};

// Scenario A: both eyes complete, all lines in order.
await setupJourney(page, 'تسلسل العينين');
result.od = await runAllCorrect(page, 'OD');
const odGate = await readStage(page);
result.odGate = {
  gate: odGate.switchGate,
  completion: odGate.completion,
  text: await page.evaluate(() => document.body.innerText.match(/نتيجة العين اليمنى OD[\s\S]{0,40}/)?.[0] || null),
};
assert(odGate.switchGate, 'OD did not stop at the OS cover gate');
assert(!odGate.completion, 'both eyes completed without an OS test');

await clickText(page, 'ابدأ فحص العين اليسرى', 'includes');
await page.waitForSelector('.acuity-eye-badge', { timeout: 5000 });
const osBadge = await readStage(page);
result.osStart = { eye: osBadge.eye, line: osBadge.lineText };
assert(osBadge.eye?.includes('العين اليسرى'), 'OS badge did not switch to the left eye');
assert(parseLine(osBadge)?.line === 1, 'OS did not restart at the first line');

result.os = await runAllCorrect(page, 'OS');
await page.waitForTimeout(400);
result.completed = await readStage(page);
result.completedText = await page.evaluate(() =>
  document.body.innerText.match(/اكتمل فحص العينين[\s\S]{0,90}/)?.[0] || null,
);
const nextButton = await page.evaluate(() => {
  const button = Array.from(document.querySelectorAll('button')).find((item) =>
    item.textContent.trim().startsWith('متابعة إلى فحص العين'));
  return button ? { text: button.textContent.trim(), disabled: button.disabled } : null;
});
result.nextButton = nextButton;

const expectedLines = [];
for (let line = 1; line <= 8; line += 1) expectedLines.push(line, line, line);
result.expectedLines = expectedLines;

const sameLines = (actual) =>
  actual.length === expectedLines.length && actual.every((value, index) => value === expectedLines[index]);

result.assertions = {
  odCompleteLines: sameLines(result.od.lines),
  osCompleteLines: sameLines(result.os.lines),
  odOnlyBeforeGate: result.od.eyes.length === 1 && result.od.eyes[0]?.includes('العين اليمنى'),
  osOnlyAfterGate: result.os.eyes.length === 1 && result.os.eyes[0]?.includes('العين اليسرى'),
  completion: result.completed.completion,
  bothEyesSixSix: result.completedText?.includes('OD: 6/6') && result.completedText?.includes('OS: 6/6'),
  nextEnabled: Boolean(nextButton && !nextButton.disabled),
};

// Scenario B: fail OS at 6/12 → result must be the last fully passed line 6/18.
const pageB = await openSession('B');
await setupJourney(pageB, 'تسلسل فشل العين');
result.bOd = await runAllCorrect(pageB, 'OD');
assert((await readStage(pageB)).switchGate, 'OD gate missing in failure scenario');
await clickText(pageB, 'ابدأ فحص العين اليسرى', 'includes');
await pageB.waitForSelector('.acuity-eye-badge', { timeout: 5000 });

const failureLines = [];
for (let index = 0; index < 12; index += 1) {
  const stage = await readStage(pageB);
  failureLines.push(parseLine(stage)?.line ?? null);
  await answer(pageB, true);
}
for (let index = 0; index < 2; index += 1) {
  const stage = await readStage(pageB);
  failureLines.push(parseLine(stage)?.line ?? null);
  await answer(pageB, false);
}
await pageB.waitForTimeout(500);
result.failure = {
  lines: failureLines,
  stage: await readStage(pageB),
  text: await pageB.evaluate(() =>
    document.body.innerText.match(/اكتمل فحص العينين[\s\S]{0,90}/)?.[0] || null,
  ),
};
result.failure.assertions = {
  testedInOrder: failureLines.slice(0, 12).every((line, index) => line === Math.floor(index / 3) + 1),
  failedLineFive: failureLines[12] === 5 && failureLines[13] === 5,
  completed: result.failure.stage.completion,
  osThreshold: result.failure.text?.includes('OS: 6/18') ?? false,
};

const exitFullscreen = async (targetPage) => {
  await targetPage.locator('button[aria-label="الخروج من ملء الشاشة السريري"]').click();
  await targetPage.waitForTimeout(220);
};

// Scenario C: WHO code 88 must be recorded per eye and still pass through the OS gate.
const pageC = await openSession('C');
await setupJourney(pageC, 'رمز 88 لكل عين');
await exitFullscreen(pageC);
await clickText(pageC, 'كود 88', 'includes');
await pageC.waitForFunction(
  () => document.body.innerText.includes('انتقل إلى العين اليسرى'),
  { timeout: 5000 },
);
const code88Od = await pageC.evaluate(() => ({
  gate: document.body.innerText.includes('انتقل إلى العين اليسرى'),
  result: document.body.innerText.match(/نتيجة العين اليمنى OD:\s*([^\n]+)/)?.[1]?.trim() || null,
  completed: document.body.innerText.includes('اكتمل فحص العينين'),
}));
assert(code88Od.gate && !code88Od.completed, 'code 88 on OD skipped the OS gate');
assert(code88Od.result?.includes('88'), 'code 88 was not recorded for OD');
await clickText(pageC, 'ابدأ فحص العين اليسرى', 'includes');
await pageC.waitForSelector('.acuity-eye-badge', { timeout: 5000 });
const code88OsStart = await readStage(pageC);
assert(code88OsStart.eye?.includes('العين اليسرى'), 'OS did not start after code 88 gate');
await exitFullscreen(pageC);
await clickText(pageC, 'كود 88', 'includes');
await pageC.waitForFunction(
  () => document.body.innerText.includes('اكتمل فحص العينين'),
  { timeout: 5000 },
);
const code88Done = await pageC.evaluate(() =>
  document.body.innerText.match(/اكتمل فحص العينين[\s\S]{0,100}/)?.[0] || null,
);
result.code88 = {
  od: code88Od,
  osStartEye: code88OsStart.eye,
  completed: Boolean(code88Done),
  text: code88Done,
  assertions: {
    odGate: code88Od.gate && !code88Od.completed,
    odRecorded: code88Od.result?.includes('88') ?? false,
    osStarted: code88OsStart.eye?.includes('العين اليسرى') ?? false,
    completed: Boolean(code88Done),
    osRecorded: code88Done?.includes('OS: 88') ?? false,
  },
};
assert(result.code88.assertions.osRecorded, 'code 88 was not recorded for OS');

// Scenario D: one wrong answer must not fail the line; three correct answers still pass it.
const pageD = await openSession('D');
await setupJourney(pageD, 'خطأ واحد ثم نجاح');
const lineBeforeWrong = await readStage(pageD);
await answer(pageD, false);
const lineAfterWrong = await readStage(pageD);
await answer(pageD, true);
await answer(pageD, true);
const lineBeforePass = await readStage(pageD);
await answer(pageD, true);
const lineAfterPass = await readStage(pageD);
result.singleWrong = {
  before: lineBeforeWrong.lineText,
  afterWrong: lineAfterWrong.lineText,
  beforePass: lineBeforePass.lineText,
  afterPass: lineAfterPass.lineText,
  assertions: {
    stayedOnLineOne: parseLine(lineAfterWrong)?.line === 1,
    twoCorrectAfterWrong: parseLine(lineBeforePass)?.line === 1 && lineBeforePass.lineText?.includes('2/3'),
    passedToLineTwo: parseLine(lineAfterPass)?.line === 2 && lineAfterPass.lineText?.includes('0/3'),
    sameEye: lineAfterPass.eye?.includes('العين اليمنى') ?? false,
  },
};

result.errors = errors;
console.log(JSON.stringify(result, null, 2));
for (const sessionContext of contexts) await sessionContext.close();
await browser.close();
