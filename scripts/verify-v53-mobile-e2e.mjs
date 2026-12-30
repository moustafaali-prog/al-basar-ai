#!/usr/bin/env node
/**
 * Al-Basar v5.3 — production-bundle mobile E2E regression.
 *
 * The suite runs against `vite preview`, exercises the same built assets that
 * are deployed to GitHub Pages, and covers both Step-3 photo-consent paths at
 * 360×800 and 390×844.
 *
 * Usage:
 *   npm run build
 *   npm run preview -- --host 127.0.0.1 --port 4173
 *   npx tsx scripts/verify-v53-mobile-e2e.mjs
 *
 * Environment:
 *   BASE_URL   default http://127.0.0.1:4173/
 *
 * Exit codes: 0 = all checks passed, 1 = one or more checks failed.
 */

import { chromium } from 'playwright';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:4173/').replace(/\/?$/, '/');
const PROJECT_ROOT = resolve(process.cwd());
const HOTV_LETTERS = ['H', 'O', 'T', 'V'];

let allPassed = true;
const results = [];

const record = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  if (pass) {
    console.log(`✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    console.error(`❌ FAIL: ${name}${detail ? ` — ${detail}` : ''}`);
    allPassed = false;
  }
};

const assert = (name, condition, detail = '') => record(name, Boolean(condition), detail);

/* ------------------------------------------------------------------ *
 * Synthetic eye photo (2:1 band, two pupils + reflexes)               *
 * ------------------------------------------------------------------ */
const makeEyePhoto = (path) => {
  const width = 640;
  const height = 320;
  const buffer = Buffer.alloc(width * height * 3);
  const eyeCenters = [width * 0.33, width * 0.67];
  const eyeCy = height * 0.5;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let r = 200;
      let g = 152;
      let b = 126;
      for (const cx of eyeCenters) {
        const dx = x - cx;
        const dy = y - eyeCy;
        const sclera = (dx * dx) / (83 * 83) + (dy * dy) / (44 * 44);
        if (sclera <= 1) {
          r = 242;
          g = 237;
          b = 232;
        }
        // Brown iris with a sharp limbus edge, then a dark round pupil.
        const iris = (dx * dx) / (38 * 38) + (dy * dy) / (38 * 38);
        if (iris <= 1) {
          r = 92;
          g = 58;
          b = 35;
        }
        if (dx * dx + dy * dy <= 14 * 14) {
          r = 7;
          g = 7;
          b = 7;
        }
        // Small corneal reflex; no upper-lid line so MRD₁ stays deliberately
        // incomplete and the quick-confirm path can be tested.
        const rx = x - (cx + 2);
        const ry = y - (eyeCy - 2);
        if (rx * rx + ry * ry <= 3.4 * 3.4) {
          r = 255;
          g = 255;
          b = 255;
        }
      }
      const index = (y * width + x) * 3;
      buffer[index] = Math.max(0, Math.min(255, Math.round(r)));
      buffer[index + 1] = Math.max(0, Math.min(255, Math.round(g)));
      buffer[index + 2] = Math.max(0, Math.min(255, Math.round(b)));
    }
  }

  // Minimal uncompressed 24-bit BMP writer (accepted by Chromium and WebKit).
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const pixelDataSize = rowSize * height;
  const fileSize = 54 + pixelDataSize;
  const header = Buffer.alloc(54);
  header.write('BM', 0, 'ascii');
  header.writeUInt32LE(fileSize, 2);
  header.writeUInt32LE(54, 10);
  header.writeUInt32LE(40, 14);
  header.writeInt32LE(width, 18);
  header.writeInt32LE(height, 22);
  header.writeUInt16LE(1, 26);
  header.writeUInt16LE(24, 28);
  header.writeUInt32LE(pixelDataSize, 34);

  const rows = Buffer.alloc(pixelDataSize);
  for (let y = 0; y < height; y += 1) {
    const srcStart = (height - 1 - y) * width * 3;
    for (let x = 0; x < width; x += 1) {
      const source = srcStart + x * 3;
      const destination = y * rowSize + x * 3;
      rows[destination] = buffer[source + 2];
      rows[destination + 1] = buffer[source + 1];
      rows[destination + 2] = buffer[source];
    }
  }

  writeFileSync(path, Buffer.concat([header, rows]));
};

const photoPath = join(tmpdir(), 'albasar-e2e-eye.bmp');
if (!existsSync(photoPath)) makeEyePhoto(photoPath);

/* ------------------------------------------------------------------ *
 * Browser helpers                                                     *
 * ------------------------------------------------------------------ */
const clickVisibleButton = async (page, text, mode = 'exact') => {
  const found = await page.evaluate(({ text, mode }) => {
    const button = Array.from(document.querySelectorAll('button')).find((item) => {
      const rect = item.getBoundingClientRect();
      const label = (item.textContent || '').trim();
      if (rect.width <= 0 || rect.height <= 0 || item.disabled) return false;
      if (mode === 'startsWith') return label.startsWith(text);
      if (mode === 'includes') return label.includes(text);
      return label === text;
    });
    if (!button) return false;
    button.scrollIntoView({ block: 'center', inline: 'center' });
    button.click();
    return true;
  }, { text, mode });
  if (!found) throw new Error(`missing visible button: ${text}`);
  await page.waitForTimeout(180);
};

const clickVisibleAria = async (page, ariaLabel) => {
  const found = await page.evaluate((label) => {
    const button = Array.from(document.querySelectorAll('button[aria-label]')).find((item) => {
      const rect = item.getBoundingClientRect();
      return item.getAttribute('aria-label') === label && rect.width > 0 && rect.height > 0 && !item.disabled;
    });
    if (!button) return false;
    button.scrollIntoView({ block: 'center', inline: 'center' });
    button.click();
    return true;
  }, ariaLabel);
  if (!found) throw new Error(`missing visible aria button: ${ariaLabel}`);
  await page.waitForTimeout(180);
};

const gateActive = async (page) => {
  const escapeHatch = page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' });
  try {
    await escapeHatch.waitFor({ state: 'visible', timeout: 3500 });
    await escapeHatch.click();
    await page.waitForTimeout(450);
    return true;
  } catch {
    return false;
  }
};

const waitForServiceWorker = async (page) => {
  await page.waitForFunction(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const registration = await navigator.serviceWorker.ready;
    return registration.active?.state === 'activated';
  }, undefined, { timeout: 20_000 });

  // The first worker claims the page without reloading it. Wait until the page
  // is controlled so the later offline reload exercises the real PWA shell.
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, {
    timeout: 10_000,
  });
};

const fillRegistration = async (page, { consentPhoto, grade }) => {
  await page.locator('.session-bar').waitFor({ state: 'visible', timeout: 15_000 });
  // The school/examiner panel starts collapsed on phones so the registration
  // grid stays above the fold. Expand it before typing the session fields.
  const sessionSummary = page.locator('.session-bar__summary');
  if ((await sessionSummary.getAttribute('aria-expanded')) !== 'true') {
    await sessionSummary.click();
    await page.waitForTimeout(150);
  }
  await page.locator('input[placeholder="مدرسة..."]').fill('مدرسة النور الابتدائية');
  await page.locator('.session-bar__panel select').selectOption({ label: 'حكومي حضري' });
  await page.locator('input[placeholder="NURSE-01"]').fill('NURSE-01');

  await clickVisibleAria(page, 'توليد كود تلقائي');
  await page.waitForFunction(() => Boolean(document.querySelector('#child-id')?.value), undefined, {
    timeout: 5000,
  });

  await page.locator(`button[aria-label="الصف ${grade}"]`).evaluate((button) => button.click());
  await page.locator('button[aria-label="موافقة الفحص"]').evaluate((button) => button.click());
  await page.getByRole('button', { name: 'ذكر', exact: true }).evaluate((button) => button.click());
  await page.locator('.reg-field', { hasText: 'النظارة' })
    .getByRole('button', { name: 'بدون', exact: true })
    .evaluate((button) => button.click());
  const photoToggle = page.locator('button[aria-label="موافقة التصوير"]');
  const photoOn = (await photoToggle.getAttribute('aria-checked')) === 'true';
  if (photoOn !== (consentPhoto === 1)) {
    await photoToggle.evaluate((button) => button.click());
  }

  // Healthy WHO pre-screen: one explicit "No" applies the complete safe set.
  const preScreenClicked = await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll('.prescreen-gate button')).find((item) =>
      (item.textContent || '').trim() === 'لا',
    );
    if (!button) return false;
    button.scrollIntoView({ block: 'center', inline: 'center' });
    button.click();
    return true;
  });
  if (!preScreenClicked) throw new Error('healthy WHO pre-screen control not found');
  await page.waitForTimeout(180);

  const childId = await page.locator('#child-id').inputValue();
  const paperExaminerId = await page
    .locator('.session-bar__grid .field', { hasText: 'فاحص 6م' })
    .locator('input')
    .inputValue();
  if (!childId || !paperExaminerId) {
    throw new Error(`registration identifiers missing (child=${childId}, paper=${paperExaminerId})`);
  }

  // The compact session summary must be collapsible after the school context
  // is complete; the paper station must not be permanently covered by it.
  await page.locator('.session-bar__summary').evaluate((button) => button.click());
  await page.waitForTimeout(120);

  return { childId, paperExaminerId };
};

const completePaperStation = async (page) => {
  const paperCard = page.locator('.paper-card');
  if (!(await paperCard.evaluate((element) => element.open))) {
    await paperCard.locator('.paper-card__summary').evaluate((button) => button.click());
  }
  await clickVisibleAria(page, 'بدء مؤقت فحص 6م');

  const paperEyes = page.locator('.paper-eye');
  await paperEyes.nth(0).getByRole('button', { name: '6/6', exact: true })
    .evaluate((button) => button.click());
  await paperEyes.nth(1).getByRole('button', { name: '6/6', exact: true })
    .evaluate((button) => button.click());
  await page.waitForTimeout(450);

  const timer = Number((await page.locator('.paper-timer strong').textContent()) || 0);
  if (!(timer > 0)) throw new Error(`paper timer did not advance (${timer})`);
};

const readStoredRecords = async (page) => page.evaluate(async () => {
  const db = await new Promise((resolve) => {
    const request = indexedDB.open('albasar_master_db');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
  if (!db) return [];
  return await new Promise((resolve) => {
    const request = db.transaction('records', 'readonly').objectStore('records').getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => resolve([]);
  });
});

const waitForStoredRecord = async (page, childId, timeoutMs = 12_000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const rows = await readStoredRecords(page);
    const row = rows.find((item) => item?.Child_ID === childId);
    if (row) return row;
    await page.waitForTimeout(150);
  }
  return null;
};

const assertFullscreenLayout = async (page, tag) => {
  const layout = await page.evaluate(() => {
    const root = document.querySelector('.who-eyes-step2.is-clinical-fullscreen');
    const pad = document.querySelector('.acuity-pad');
    const stage = document.querySelector('.acuity-stage');
    const topBar = document.querySelector('.acuity-clinical-top-bar');
    const mobileActions = document.querySelector('.mobile-step-actions');
    const rootRect = root?.getBoundingClientRect();
    const padRect = pad?.getBoundingClientRect();
    const stageRect = stage?.getBoundingClientRect();
    const topBarRect = topBar?.getBoundingClientRect();
    return {
      fullscreen: Boolean(root),
      rootPosition: root ? getComputedStyle(root).position : 'missing',
      rootHeight: rootRect?.height,
      rootClientHeight: root?.clientHeight,
      rootScrollHeight: root?.scrollHeight,
      bodyOverflow: document.body.style.overflow,
      scrollY: window.scrollY,
      padVisible: Boolean(padRect && padRect.width > 0 && padRect.height > 0),
      padHeight: padRect?.height,
      padInsideViewport: Boolean(
        padRect && padRect.left >= -1 && padRect.right <= window.innerWidth + 1
        && padRect.top >= -1 && padRect.bottom <= window.innerHeight + 1,
      ),
      stageVisible: Boolean(stageRect && stageRect.width > 0 && stageRect.height > 0),
      stageHeight: stageRect?.height,
      topBarHeight: topBarRect?.height,
      stageHud: Boolean(stage?.querySelector('.acuity-stage-hud')),
      viewportHeight: window.innerHeight,
      mobileActionsDisplay: mobileActions ? getComputedStyle(mobileActions).display : 'missing',
    };
  });

  assert(`${tag} · acuity enters clinical fullscreen`, layout.fullscreen === true);
  assert(`${tag} · active test is a fixed 100dvh cockpit`,
    layout.rootPosition === 'fixed' && Math.abs((layout.rootHeight || 0) - layout.viewportHeight) <= 1,
    `position=${layout.rootPosition} height=${layout.rootHeight}/${layout.viewportHeight}`);
  assert(`${tag} · cockpit locks background scrolling`,
    layout.bodyOverflow === 'hidden' && layout.scrollY === 0,
    `body=${layout.bodyOverflow} y=${layout.scrollY}`);
  assert(`${tag} · cockpit never scrolls`,
    layout.rootScrollHeight === layout.rootClientHeight,
    `scroll=${layout.rootScrollHeight}/${layout.rootClientHeight}`);
  assert(`${tag} · compact top strip stays 48–56px`,
    layout.topBarHeight >= 48 && layout.topBarHeight <= 56,
    `${layout.topBarHeight}px`);
  assert(`${tag} · pure-white stage has no overlapping HUD`, layout.stageHud === false);
  assert(`${tag} · fullscreen response pad stays inside viewport`,
    layout.padVisible && layout.padInsideViewport,
    `visible=${layout.padVisible} inside=${layout.padInsideViewport}`);
  assert(`${tag} · response deck never exceeds 210px`,
    layout.padHeight <= 210,
    `${layout.padHeight}px`);
  assert(`${tag} · fullscreen acuity stage remains visible`, layout.stageVisible === true);
  assert(`${tag} · stage keeps at least 420px of clean height`,
    layout.stageHeight >= 420,
    `${layout.stageHeight}px`);
  assert(`${tag} · mobile navigation cannot collide with active acuity`,
    layout.mobileActionsDisplay === 'none',
    `display=${layout.mobileActionsDisplay}`);
};

const assertHotvOrdering = async (page, tag) => {
  const boxes = await page.evaluate(() => Array.from(
    document.querySelectorAll('.acuity-response-btn'),
  ).map((button) => {
    const rect = button.getBoundingClientRect();
    return { label: (button.textContent || '').trim(), x: rect.x };
  }).sort((a, b) => a.x - b.x));
  const order = boxes.map((item) => item.label).join('');
  assert(`${tag} · HOTV response deck is H→O→T→V from left to right`,
    order === HOTV_LETTERS.join(''),
    `order=${order || 'missing'}`);
};

const assertArrowOrdering = async (page, tag) => {
  const boxes = await page.evaluate(() => {
    const right = document.querySelector('button[aria-label="يمين (0°)"]')?.getBoundingClientRect();
    const left = document.querySelector('button[aria-label="يسار (180°)"]')?.getBoundingClientRect();
    const up = document.querySelector('button[aria-label="أعلى (270°)"]')?.getBoundingClientRect();
    const down = document.querySelector('button[aria-label="أسفل (90°)"]')?.getBoundingClientRect();
    return {
      rightX: right?.x,
      leftX: left?.x,
      upY: up?.y,
      downY: down?.y,
    };
  });
  assert(`${tag} · RTL ArrowRight(0°) sits right of ArrowLeft(180°)`,
    Number.isFinite(boxes.rightX) && Number.isFinite(boxes.leftX) && boxes.rightX > boxes.leftX,
    `0° x=${boxes.rightX} · 180° x=${boxes.leftX}`);
  assert(`${tag} · Tumbling-E up arrow sits above down arrow`,
    Number.isFinite(boxes.upY) && Number.isFinite(boxes.downY) && boxes.upY < boxes.downY,
    `270° y=${boxes.upY} · 90° y=${boxes.downY}`);
};

const assertUndo = async (page, tag) => {
  const target = ((await page.locator('.hotv-letter').textContent()) || '').trim()[0];
  const wrong = HOTV_LETTERS.find((letter) => letter !== target);
  if (!wrong) throw new Error('HOTV target unavailable for Undo test');

  await page.locator(`button[aria-label="تسجيل الحرف ${wrong}"]`).click();
  await page.waitForTimeout(180);
  const changedTarget = ((await page.locator('.hotv-letter').textContent()) || '').trim()[0];

  const undo = page.locator('button[aria-label="إلغاء الإجابة الأخيرة"]');
  const enabledBeforeUndo = await undo.isEnabled();
  await undo.click();
  await page.waitForTimeout(380);
  const restoredTarget = ((await page.locator('.hotv-letter').textContent()) || '').trim()[0];

  assert(`${tag} · Undo restores the pre-mistake HOTV target`,
    enabledBeforeUndo && changedTarget !== target && restoredTarget === target,
    `before=${target} wrong=${wrong} changed=${changedTarget} restored=${restoredTarget}`);

  // A correct answer must be undoable too: a nurse can mis-tap the right letter
  // and must not be forced to restart the station or lose the line.
  const correctTarget = ((await page.locator('.hotv-letter').textContent()) || '').trim()[0];
  const lineBefore = ((await page.locator('.acuity-line-pill').textContent()) || '').trim();
  await page.locator(`button[aria-label="تسجيل الحرف ${correctTarget}"]`).click();
  await page.waitForTimeout(180);
  const changedAfterCorrect = ((await page.locator('.hotv-letter').textContent()) || '').trim()[0];
  const passDotsAfterCorrect = await page.locator('.acuity-trial-dots .is-pass-dot').count();
  const undoAfterCorrect = page.locator('button[aria-label="إلغاء الإجابة الأخيرة"]');
  const enabledAfterCorrect = await undoAfterCorrect.isEnabled();
  await undoAfterCorrect.click();
  await page.waitForTimeout(380);
  const restoredAfterCorrect = ((await page.locator('.hotv-letter').textContent()) || '').trim()[0];
  const lineAfter = ((await page.locator('.acuity-line-pill').textContent()) || '').trim();
  const passDotsAfterUndo = await page.locator('.acuity-trial-dots .is-pass-dot').count();
  assert(`${tag} · Undo restores the pre-answer state after a correct answer`,
    enabledAfterCorrect && changedAfterCorrect !== correctTarget
      && passDotsAfterCorrect === 1 && restoredAfterCorrect === correctTarget
      && lineAfter === lineBefore && passDotsAfterUndo === 0,
    `before=${correctTarget} after=${changedAfterCorrect} dots=${passDotsAfterCorrect} restored=${restoredAfterCorrect} dots=${passDotsAfterUndo} line=${lineBefore}→${lineAfter}`);

  // The third correct answer advances the Snellen line; Undo must also reverse
  // that line transition without restarting the eye.
  const lineBeforePass = ((await page.locator('.acuity-line-pill').textContent()) || '').trim();
  for (let index = 0; index < 3; index += 1) {
    const letter = ((await page.locator('.hotv-letter').textContent()) || '').trim()[0];
    await page.locator(`button[aria-label="تسجيل الحرف ${letter}"]`).click();
    await page.waitForTimeout(130);
  }
  const lineAfterPass = ((await page.locator('.acuity-line-pill').textContent()) || '').trim();
  const undoAfterPass = page.locator('button[aria-label="إلغاء الإجابة الأخيرة"]');
  const enabledAfterPass = await undoAfterPass.isEnabled();
  await undoAfterPass.click();
  await page.waitForTimeout(380);
  const lineRestored = ((await page.locator('.acuity-line-pill').textContent()) || '').trim();
  const passDotsRestored = await page.locator('.acuity-trial-dots .is-pass-dot').count();
  assert(`${tag} · Undo reverses a line pass and restores two correct trials`,
    enabledAfterPass && lineAfterPass !== lineBeforePass
      && lineRestored === lineBeforePass && passDotsRestored === 2,
    `line=${lineBeforePass}→${lineAfterPass}→${lineRestored} dots=${passDotsRestored}`);
};

const assertPauseResume = async (page, tag) => {
  const lineBefore = ((await page.locator('.acuity-line-pill').textContent()) || '').trim();
  await page.locator('button[aria-label="إيقاف الفحص مؤقتاً"]').click();
  await page.locator('.acuity-pause-card').waitFor({ state: 'visible', timeout: 5000 });
  const paused = await page.evaluate(() => ({
    cockpit: Boolean(document.querySelector('.who-eyes-step2.is-clinical-testing')),
    title: (document.querySelector('.acuity-pause-card')?.textContent || '').replace(/\s+/g, ' ').trim(),
  }));
  assert(`${tag} · pause preserves a resume card without the live cockpit`,
    !paused.cockpit && paused.title.includes('الفحص متوقف مؤقتاً'),
    paused.title);
  await page.getByRole('button', { name: 'استئناف الفحص', exact: true }).click();
  await page.locator('.who-eyes-step2.is-clinical-testing').waitFor({ state: 'visible', timeout: 5000 });
  const lineAfter = ((await page.locator('.acuity-line-pill').textContent()) || '').trim();
  assert(`${tag} · resume keeps the same Snellen line`, lineBefore === lineAfter,
    `${lineBefore} → ${lineAfter}`);
};

const completeHotvEye = async (page, tag) => {
  for (let answer = 0; answer < 35; answer += 1) {
    const switchGate = await page.locator('.acuity-switch-card').count();
    const completed = await page.locator('.who-eyes-step2').getByText('اكتمل فحص العينين').count();
    if (switchGate > 0 || completed > 0) return true;

    const target = ((await page.locator('.hotv-letter').textContent()) || '').trim()[0];
    if (!HOTV_LETTERS.includes(target)) {
      throw new Error(`invalid HOTV target: ${target}`);
    }
    await page.locator(`button[aria-label="تسجيل الحرف ${target}"]`).click();
    await page.waitForTimeout(115);
  }
  throw new Error(`${tag} · HOTV eye did not complete within 35 answers`);
};

const completeTumblingEye = async (page, tag) => {
  const labels = {
    0: 'يمين (0°)',
    90: 'أسفل (90°)',
    180: 'يسار (180°)',
    270: 'أعلى (270°)',
  };

  for (let answer = 0; answer < 35; answer += 1) {
    const switchGate = await page.locator('.acuity-switch-card').count();
    const completed = await page.locator('.who-eyes-step2').getByText('اكتمل فحص العينين').count();
    if (switchGate > 0 || completed > 0) return true;

    const transform = await page.locator('.optotype-holder > div').getAttribute('style');
    const match = transform?.match(/rotate\((-?\d+(?:\.\d+)?)deg\)/);
    const orientation = match ? Number(match[1]) : NaN;
    if (!labels[orientation]) {
      throw new Error(`${tag} · invalid Tumbling-E orientation: ${transform}`);
    }
    await page.locator(`button[aria-label="${labels[orientation]}"]`).click();
    await page.waitForTimeout(115);
  }
  throw new Error(`${tag} · Tumbling-E eye did not complete within 35 answers`);
};

const completeAcuityStation = async (page, tag, mode) => {
  await clickVisibleButton(page, 'ابدأ الفحص', 'exact');
  await page.locator('.who-eyes-step2.is-clinical-fullscreen').waitFor({
    state: 'visible',
    timeout: 10_000,
  });
  await assertFullscreenLayout(page, tag);
  await assertPauseResume(page, tag);

  if (mode === 'HOTV') {
    await assertHotvOrdering(page, tag);
    await assertUndo(page, tag);
    await completeHotvEye(page, tag);
  } else {
    await assertArrowOrdering(page, tag);
    await completeTumblingEye(page, tag);
  }

  await page.locator('.acuity-switch-card').waitFor({ state: 'visible', timeout: 8000 });
  const switchText = (await page.locator('.acuity-switch-card').textContent()) || '';
  assert(`${tag} · mandatory OD→OS cover switch is shown`, switchText.includes('OS'), switchText.trim());
  await clickVisibleButton(page, 'ابدأ الفحص', 'exact');
  await page.locator('.who-eyes-step2.is-clinical-fullscreen').waitFor({
    state: 'visible',
    timeout: 8000,
  });
  await assertFullscreenLayout(page, tag);

  if (mode === 'HOTV') await completeHotvEye(page, tag);
  else await completeTumblingEye(page, tag);

  await page.locator('.who-eyes-step2').getByText('اكتمل فحص العينين').waitFor({
    state: 'visible',
    timeout: 8000,
  });
  const completedText = (await page.locator('.who-eyes-step2').textContent()) || '';
  assert(`${tag} · digital acuity completes both eyes`, completedText.includes('اكتمل فحص العينين'));
};

const markExternalEyeHealthy = async (page) => {
  const clicked = await page.evaluate(() => {
    const gate = Array.from(document.querySelectorAll('.ocular-gate')).find((item) =>
      (item.querySelector('.ocular-gate__label')?.textContent || '').includes('العين الخارجية'),
    );
    const button = Array.from(gate?.querySelectorAll('button') || []).find((item) =>
      (item.textContent || '').trim().includes('سليمة'),
    );
    if (!button) return false;
    button.click();
    return true;
  });
  if (!clicked) throw new Error('external-eye healthy control not found');
  await page.waitForTimeout(220);
};

const assertBiometryNextEnabled = async (page, tag) => {
  const state = await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll('button')).find((item) => {
      const rect = item.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && (item.textContent || '').includes('عرض النتيجة');
    });
    return { found: Boolean(button), disabled: button ? button.disabled : null };
  });
  assert(`${tag} · Step 3 Next is enabled after its required measurements`,
    state.found && state.disabled === false,
    `found=${state.found} disabled=${state.disabled}`);
};

const runConsentScenario = async (browser, device, consentPhoto) => {
  const path = consentPhoto === 1 ? 'consent-1/photo' : 'consent-0/no-photo';
  const tag = `${device.name} · ${path}`;
  const grade = consentPhoto === 1 ? 4 : 1;
  const context = await browser.newContext({
    viewport: device.viewport,
    locale: 'ar-IQ',
    permissions: ['camera'],
    userAgent: device.userAgent,
  });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];

  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (/DevTools|favicon|ERR_FAILED.*favicon/i.test(text)) return;
    consoleErrors.push(text);
  });

  try {
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await gateActive(page);
    await waitForServiceWorker(page);

    /* ---------------- STEP 1 ---------------- */
    const step1 = await page.evaluate(() => {
      const inputFontSizes = Array.from(document.querySelectorAll('input, select, textarea'))
        .map((element) => parseFloat(getComputedStyle(element).fontSize) || 0);
      return {
        childNameInputs: document.querySelectorAll('#child-name, input[placeholder="ادخل اسم الطالب"]').length,
        sessionBar: Boolean(document.querySelector('.session-bar')),
        consentLabels: document.body.innerText.includes('موافقة الفحص')
          && document.body.innerText.includes('موافقة التصوير'),
        minFontSize: inputFontSizes.length ? Math.min(...inputFontSizes) : 0,
        inputCount: inputFontSizes.length,
      };
    });
    assert(`${tag} · Step 1 exposes no Child_Name field`, step1.childNameInputs === 0,
      `${step1.childNameInputs} field(s)`);
    assert(`${tag} · Step 1 shows the compact session bar`, step1.sessionBar === true);
    assert(`${tag} · Step 1 shows both correctly labelled consent controls`,
      step1.consentLabels === true);
    assert(`${tag} · Step 1 inputs are >= 16px`,
      step1.inputCount === 0 || step1.minFontSize >= 16,
      `min ${step1.minFontSize}px across ${step1.inputCount} inputs`);

    const { childId } = await fillRegistration(page, { consentPhoto, grade });
    const sessionCollapsed = await page.evaluate(() => {
      const summary = document.querySelector('.session-bar__summary');
      const panel = document.querySelector('.session-bar__panel');
      return Boolean(summary?.getAttribute('aria-expanded') === 'false' && !panel);
    });
    assert(`${tag} · Step 1 session summary collapses after setup`, sessionCollapsed === true);

    await completePaperStation(page);

    /* ---------------- STEP 2 ---------------- */
    await clickVisibleButton(page, 'متابعة إلى فحص البصر', 'startsWith');
    await page.locator('.who-eyes-step2').waitFor({ state: 'visible', timeout: 20_000 });
    await completeAcuityStation(page, tag, grade <= 3 ? 'HOTV' : 'TUMBLING_E');

    /* ---------------- STEP 3 ---------------- */
    await clickVisibleButton(page, 'متابعة إلى فحص العين', 'startsWith');
    await page.locator('.ocular-layout').waitFor({ state: 'visible', timeout: 25_000 });
    await page.waitForTimeout(450);

    if (consentPhoto === 0) {
      const pathState = await page.evaluate(() => ({
        noPhotoCards: document.querySelectorAll('.ocular-no-photo-card').length,
        cameraCards: document.querySelectorAll('.ocular-capture-card:not(.ocular-no-photo-card)').length,
        readingBoxes: document.querySelectorAll('.reading-box').length,
        externalGates: Array.from(document.querySelectorAll('.ocular-gate__label'))
          .filter((node) => (node.textContent || '').includes('العين الخارجية')).length,
        symptomGates: Array.from(document.querySelectorAll('.ocular-gate__label'))
          .filter((node) => (node.textContent || '').includes('أعراض')).length,
      }));
      assert(`${tag} · Step 3 consent=0 renders exactly one no-photo card`,
        pathState.noPhotoCards === 1, `${pathState.noPhotoCards}`);
      assert(`${tag} · Step 3 consent=0 renders no camera card`,
        pathState.cameraCards === 0, `${pathState.cameraCards}`);
      assert(`${tag} · Step 3 consent=0 renders no Hirschberg/MRD₁ reading boxes`,
        pathState.readingBoxes === 0, `${pathState.readingBoxes}`);
      assert(`${tag} · Step 3 consent=0 has one external-eye and one symptom gate`,
        pathState.externalGates === 1 && pathState.symptomGates === 1,
        `external=${pathState.externalGates} symptom=${pathState.symptomGates}`);

      await markExternalEyeHealthy(page);
    } else {
      const pathState = await page.evaluate(() => ({
        noPhotoCards: document.querySelectorAll('.ocular-no-photo-card').length,
        cameraCards: document.querySelectorAll('.ocular-capture-card:not(.ocular-no-photo-card)').length,
        readingBoxes: document.querySelectorAll('.reading-box').length,
      }));
      assert(`${tag} · Step 3 consent=1 renders the camera path`,
        pathState.noPhotoCards === 0 && pathState.cameraCards === 1,
        `noPhoto=${pathState.noPhotoCards} camera=${pathState.cameraCards}`);
      assert(`${tag} · Step 3 consent=1 renders Hirschberg/MRD₁ readings`,
        pathState.readingBoxes === 2, `${pathState.readingBoxes}`);

      const uploadInputs = page.locator('.capture-actions input[type="file"]');
      await uploadInputs.nth(1).setInputFiles(photoPath);
      try {
        await page.waitForFunction(
          () => document.body.innerText.includes('أكمل MRD₁'),
          undefined,
          { timeout: 20_000 },
        );
      } catch (error) {
        const debug = await page.evaluate(() => ({
          statuses: Array.from(document.querySelectorAll('.ocular-status, .capture-error-text'))
            .map((node) => (node.textContent || '').replace(/\s+/g, ' ').trim()),
          scanner: document.body.innerText.includes('جارٍ تجهيز الصورة')
            || document.body.innerText.includes('جارٍ تحليل الصورة'),
          uploadLabel: document.body.innerText.includes('رفع صورة'),
          quickBar: Boolean(document.querySelector('.mrd-quick-bar')),
          bodySnippet: document.body.innerText.replace(/\s+/g, ' ').slice(0, 600),
        }));
        console.error('PHOTO DEBUG', JSON.stringify(debug, null, 2));
        console.error('PAGE ERRORS', pageErrors);
        console.error('CONSOLE ERRORS', consoleErrors);
        throw error;
      }
      const missingMrd = await page.evaluate(() => ({
        prompt: document.body.innerText.includes('أكمل MRD₁'),
        quickBar: Boolean(document.querySelector('.mrd-quick-bar')),
        falseGreen: document.body.innerText.includes('تم الرصد'),
      }));
      assert(`${tag} · Step 3 consent=1 asks for the missing MRD₁`,
        missingMrd.prompt && missingMrd.quickBar && !missingMrd.falseGreen,
        `prompt=${missingMrd.prompt} quick=${missingMrd.quickBar} falseGreen=${missingMrd.falseGreen}`);

      await page.locator('.mrd-quick-chip').first().click();
      await page.waitForFunction(
        () => document.body.innerText.includes('تم الرصد'),
        undefined,
        { timeout: 8000 },
      );
      assert(`${tag} · Step 3 consent=1 MRD₁ quick chip completes the measurement`, true);
      await markExternalEyeHealthy(page);
    }

    await assertBiometryNextEnabled(page, tag);
    await clickVisibleButton(page, 'عرض النتيجة', 'includes');

    /* ---------------- STEP 4 ---------------- */
    await page.locator('.whoeyes-step4 .result-hero').waitFor({
      state: 'visible',
      timeout: 15_000,
    });
    assert(`${tag} · Steps 1–4 reach the clinical result card`, true);

    await clickVisibleButton(page, 'حفظ والتالي', 'includes');
    const stored = await waitForStoredRecord(page, childId);
    assert(`${tag} · Step 4 record persists in IndexedDB`, Boolean(stored),
      stored ? `Child_ID=${stored.Child_ID}` : `Child_ID=${childId} not found`);

    if (stored) {
      const clinicalState = {
        consent: stored.Consent_Flash_Photo,
        hirschberg: stored.Hirschberg_Asym_mm,
        mrd1: stored.MRD1_Min_mm,
        smartOd: stored.Smart_LogMAR_OD,
        smartOs: stored.Smart_LogMAR_OS,
        iod: stored.Smart_IOD_LogMAR,
      };
      if (consentPhoto === 0) {
        assert(`${tag} · consent=0 keeps Hirschberg/MRD₁ null locally`,
          clinicalState.hirschberg === null && clinicalState.mrd1 === null,
          `Hirschberg=${clinicalState.hirschberg} MRD₁=${clinicalState.mrd1}`);
      } else {
        assert(`${tag} · consent=1 persists measured Hirschberg/MRD₁`,
          typeof clinicalState.hirschberg === 'number' && typeof clinicalState.mrd1 === 'number',
          `Hirschberg=${clinicalState.hirschberg} MRD₁=${clinicalState.mrd1}`);
      }
      assert(`${tag} · committed acuity values are numeric and IOD is present`,
        typeof clinicalState.smartOd === 'number' && typeof clinicalState.smartOs === 'number'
        && typeof clinicalState.iod === 'number',
        `OD=${clinicalState.smartOd} OS=${clinicalState.smartOs} IOD=${clinicalState.iod}`);
    }

    /* ---------------- OFFLINE RELOAD ---------------- */
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForTimeout(900);
    const offlineRows = await readStoredRecords(page);
    const offlineRow = offlineRows.find((item) => item?.Child_ID === childId);
    assert(`${tag} · offline PWA reload keeps the record in IndexedDB`, Boolean(offlineRow),
      offlineRow ? `Child_ID=${offlineRow.Child_ID}` : `Child_ID=${childId} not found`);
    await context.setOffline(false);

    assert(`${tag} · zero page errors during the workflow`, pageErrors.length === 0,
      pageErrors.slice(0, 3).join(' | '));
    assert(`${tag} · zero console errors during the workflow`, consoleErrors.length === 0,
      consoleErrors.slice(0, 3).join(' | '));
  } catch (error) {
    record(`${tag} · scenario completes without an unexpected crash`, false, String(error));
  } finally {
    await context.close();
  }
};

/* ------------------------------------------------------------------ *
 * Main                                                                *
 * ------------------------------------------------------------------ */
console.log('='.repeat(72));
console.log('Al-Basar v5.3 — Production Mobile E2E Regression');
console.log(`BASE_URL: ${BASE_URL}`);
console.log('='.repeat(72));

const devices = [
  {
    name: 'Android 360×800',
    viewport: { width: 360, height: 800 },
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  },
  {
    name: 'iPhone 390×844',
    viewport: { width: 390, height: 844 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  },
];

const browser = await chromium.launch({ headless: true });
try {
  for (const device of devices) {
    console.log(`\n──── ${device.name} (${device.viewport.width}×${device.viewport.height}) ────`);
    await runConsentScenario(browser, device, 0);
    await runConsentScenario(browser, device, 1);
  }
} catch (error) {
  record('E2E suite completes without an unexpected browser crash', false, String(error));
} finally {
  await browser.close();
}

// Static asset checks that must ship with the PWA.
const distDir = join(PROJECT_ROOT, 'dist');
if (existsSync(join(distDir, 'sw.js'))) {
  const sw = readFileSync(join(distDir, 'sw.js'), 'utf-8');
  assert('dist/sw.js ships the SKIP_WAITING listener', sw.includes('SKIP_WAITING'));
  assert('dist/sw.js deletes stale app-shell caches on activate',
    sw.includes('caches.delete') && sw.includes('CACHE_PREFIX'));
  const version = sw.match(/CACHE_PREFIX\}\s*v(\d+)/)?.[1] ?? sw.match(/v(\d+)/)?.[1] ?? '?';
  assert('dist/sw.js exposes the release cache version', Boolean(version), `v${version}`);
} else {
  assert('dist/sw.js exists in the production bundle', false);
}

console.log('\n' + '='.repeat(72));
console.log('E2E SUMMARY');
console.log('='.repeat(72));
for (const item of results) {
  console.log(`${item.pass ? '✅ PASS' : '❌ FAIL'}: ${item.name}${item.detail ? ` — ${item.detail}` : ''}`);
}
console.log('='.repeat(72));

if (allPassed) {
  console.log('✅ All production mobile E2E checks passed!');
  process.exit(0);
}

console.log('❌ Some production mobile E2E checks failed.');
process.exit(1);
