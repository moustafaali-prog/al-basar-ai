#!/usr/bin/env node
/**
 * Al-Basar AI v6.4 — Gate 2 release E2E verification (Playwright).
 *
 * Runs against the production `dist/` bundle through Vite preview on
 * 127.0.0.1 (a secure context for camera APIs) and covers:
 *   1. Full 4-step exam in Airplane Mode after the service worker is active.
 *   2. Step 3 live-preview state 1 (calm 3-indicator top bar + oval guide +
 *      0.8–1.0 m hint), live camera close/release, upload path, review bar.
 *   3. IRB Option A forensics: no eye photos in IndexedDB/localStorage or on
 *      the network, no Child_Name in draft storage or the 79-column export.
 *   4. Consent_Flash_Photo = 0: camera UI completely hidden, CV measured
 *      fields export blank (SysMis), method/flags = 0 sentinel.
 *   5. PHCCVerificationPage blinding: no Station B/C scores rendered.
 *   6. Camera failure: calm Arabic message, zero raw English DOMException
 *      text, retry works, native phone-camera fallback input is wired.
 *   7. 0 px horizontal overflow at 360, 390, 412, 768 and 1440 px across key
 *      clinical screens.
 *
 * Usage: npm run build && npm run test:e2e
 */

import { chromium } from 'playwright';
import { preview } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const PROJECT_ROOT = resolve(process.cwd());
const HOTV_LETTERS = ['H', 'O', 'T', 'V'];
const WIDTHS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 412, height: 915 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];

const results = [];
let allPassed = true;

const record = (name, pass, detail = '') => {
  results.push({ name, pass: Boolean(pass), detail });
  if (pass) {
    console.log(`✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    console.error(`❌ FAIL: ${name}${detail ? ` — ${detail}` : ''}`);
    allPassed = false;
  }
};
const assert = (name, condition, detail = '') => record(name, condition, detail);

/* ------------------------------------------------------------------ *
 * Synthetic eye photo (same 2:1 band used previously)                 *
 * ------------------------------------------------------------------ */
function makeEyePhoto(path) {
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
}

const photoPath = join(tmpdir(), 'albasar-e2e-v64-eye.bmp');
makeEyePhoto(photoPath);

/* ------------------------------------------------------------------ *
 * Generic browser helpers                                             *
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

const escapeLocalGate = async (page) => {
  const escapeHatch = page.getByRole('button', { name: 'المتابعة محلياً بدون حساب' });
  await escapeHatch.waitFor({ state: 'visible', timeout: 8_000 });
  await escapeHatch.click();
  await page.waitForTimeout(400);
};

const waitForServiceWorker = async (page) => {
  await page.waitForFunction(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const registration = await navigator.serviceWorker.ready;
    return registration.active?.state === 'activated';
  }, undefined, { timeout: 30_000 });
  try {
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 12_000 });
  } catch {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 });
    await escapeLocalGate(page);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 12_000 });
  }
};

const parseCsv = (text) => {
  let source = text;
  if (source.charCodeAt(0) === 0xfeff) source = source.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
};

/* ------------------------------------------------------------------ *
 * Overflow measurement                                                *
 * ------------------------------------------------------------------ */
const measureOverflow = async (page) => page.evaluate(() => {
  const doc = document.documentElement;
  const body = document.body;
  const vw = window.innerWidth;
  const docOverflow = Math.max(0, Math.max(doc.scrollWidth, body.scrollWidth) - doc.clientWidth);
  const extra = {};
  for (const selector of ['.phcc-overlay__inner', '.phcc-page', '.admin-drawer']) {
    const el = document.querySelector(selector);
    if (el) {
      const overflow = Math.max(0, el.scrollWidth - el.clientWidth);
      if (overflow > 0) extra[selector] = overflow;
    }
  }
  const extraMax = Object.values(extra).reduce((max, value) => Math.max(max, value), 0);
  const total = Math.max(docOverflow, extraMax);
  const offenders = [];
  if (total > 0.5) {
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.position === 'fixed') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (rect.right > vw + 0.5 || rect.left < -0.5) {
        offenders.push({
          tag: el.tagName.toLowerCase(),
          cls: typeof el.className === 'string' ? el.className.slice(0, 90) : '',
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          w: Math.round(rect.width),
        });
        if (offenders.length >= 8) break;
      }
    }
  }
  return {
    vw,
    clientWidth: doc.clientWidth,
    scrollWidth: Math.max(doc.scrollWidth, body.scrollWidth),
    docOverflow,
    extra,
    overflow: Number(total.toFixed(1)),
    offenders,
  };
});

const checkOverflowAtWidths = async (page, tag) => {
  for (const size of WIDTHS) {
    await page.setViewportSize(size);
    await page.waitForTimeout(140);
    const m = await measureOverflow(page);
    assert(
      `${tag} · 0 px horizontal overflow @ ${size.width}px`,
      m.overflow <= 0.5,
      `overflow=${m.overflow}px (scrollWidth=${m.scrollWidth}, client=${m.clientWidth}${Object.keys(m.extra).length ? `, extra=${JSON.stringify(m.extra)}` : ''})${m.offenders.length ? ` offenders=${JSON.stringify(m.offenders)}` : ''}`,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(160);
};

/* ------------------------------------------------------------------ *
 * Registration / paper / acuity helpers (Protocol v6.4 UI)            *
 * ------------------------------------------------------------------ */
const ensureSessionPanelOpen = async (page) => {
  const summary = page.locator('.session-bar__summary');
  if ((await summary.getAttribute('aria-expanded')) !== 'true') {
    await summary.click();
    await page.waitForTimeout(160);
  }
};

const fillDemographics = async (page, consentPhoto) => {
  const card = page.locator('.registration-card');
  await card.locator('button[aria-label="الصف 1"]').click();
  await card.getByRole('button', { name: 'ذكر', exact: true }).click();
  await card.locator('.reg-field', { hasText: 'النظارة' })
    .getByRole('button', { name: 'بدون', exact: true })
    .click();

  const consent = card.locator('button[aria-label="موافقة الفحص"]');
  if ((await consent.getAttribute('aria-checked')) !== 'true') {
    await consent.click();
  }
  await page.waitForFunction(() => {
    const button = document.querySelector('.registration-card button[aria-label="موافقة التصوير"]');
    return Boolean(button) && button.disabled === false;
  }, undefined, { timeout: 4000 });
  const photoToggle = card.locator('button[aria-label="موافقة التصوير"]');
  const photoOn = (await photoToggle.getAttribute('aria-checked')) === 'true';
  if (photoOn !== (consentPhoto === 1)) {
    await photoToggle.click();
    await page.waitForTimeout(100);
  }
  assert(
    `Consent toggle reflects ${consentPhoto === 1 ? 'consent=1' : 'consent=0'}`,
    ((await photoToggle.getAttribute('aria-checked')) === 'true') === (consentPhoto === 1),
  );

  const preScreenClicked = await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll('.prescreen-gate button'))
      .find((item) => (item.textContent || '').trim() === 'لا');
    if (!button) return false;
    button.scrollIntoView({ block: 'center', inline: 'center' });
    button.click();
    return true;
  });
  if (!preScreenClicked) throw new Error('healthy WHO pre-screen control not found');
  await page.waitForTimeout(200);
};

const registerFirstChild = async (page, { consentPhoto }) => {
  await page.locator('.session-bar').waitFor({ state: 'visible', timeout: 20_000 });
  await ensureSessionPanelOpen(page);
  const selects = page.locator('.session-bar__panel select');
  await selects.nth(0).selectOption({ index: 1 }); // SCH-01 · الأقصى للبنات
  await selects.nth(1).selectOption({ label: 'حكومي حضوري' }).catch(async () => {
    await selects.nth(1).selectOption({ label: 'حكومي حضري' });
  });
  await page.locator('.session-bar__panel input[placeholder="NURSE-01"]').fill('NURSE-01');
  const paperExaminerInput = page
    .locator('.session-bar__panel .field', { hasText: 'فاحص 6م' })
    .locator('input');
  await paperExaminerInput.waitFor({ state: 'visible', timeout: 5000 });
  await page.waitForFunction(
    () => {
      const field = Array.from(document.querySelectorAll('.session-bar__panel .field'))
        .find((item) => (item.querySelector('label')?.textContent || '').trim() === 'فاحص 6م');
      const value = (field?.querySelector('input')?.value || '').trim();
      return value.length > 0;
    },
    undefined,
    { timeout: 5000 },
  );
  const paperExaminerId = (await paperExaminerInput.inputValue()).trim();
  if (!paperExaminerId) throw new Error('paper station examiner id was not filled');
  // The sticky school panel overlays the registration card while open; close
  // it exactly as a field examiner would before touching participant controls.
  await collapseSessionPanel(page);
  await fillDemographics(page, consentPhoto);
  await page.locator('button[aria-label="توليد كود تلقائي"]').click();
  await page.waitForFunction(
    () => /^BAB-.+-\d{3}$/.test(document.querySelector('#child-id')?.value || ''),
    undefined,
    { timeout: 5000 },
  );
  const childId = await page.locator('#child-id').inputValue();
  return { childId, paperExaminerId };
};

const registerNextChild = async (page, { consentPhoto, previousChildId }) => {
  await page.locator('.session-bar').waitFor({ state: 'visible', timeout: 20_000 });
  await page.waitForFunction((previous) => {
    const value = document.querySelector('#child-id')?.value || '';
    return /^BAB-.+-\d{3}$/.test(value) && value !== previous;
  }, previousChildId, { timeout: 8000 });
  const childId = await page.locator('#child-id').inputValue();
  await fillDemographics(page, consentPhoto);
  return { childId };
};

const collapseSessionPanel = async (page) => {
  const summary = page.locator('.session-bar__summary');
  if ((await summary.getAttribute('aria-expanded')) === 'true') {
    await summary.click();
    await page.waitForTimeout(160);
  }
  await page.waitForFunction(() => !document.querySelector('.session-bar__panel'), undefined, { timeout: 3000 });
};

const completePaperStation = async (page) => {
  const paperCard = page.locator('.paper-card');
  if (!(await paperCard.evaluate((el) => el.open))) {
    await paperCard.locator('.paper-card__summary').click();
    await page.waitForTimeout(120);
  }
  await page.locator('button[aria-label="بدء مؤقت فحص 6م"]').click();
  const paperEyes = page.locator('.paper-eye');
  await paperEyes.nth(0).getByRole('button', { name: '6/6', exact: true }).click();
  await paperEyes.nth(1).getByRole('button', { name: '6/6', exact: true }).click();
  await page.waitForTimeout(500);
  const timer = Number(((await page.locator('.paper-timer strong').textContent()) || '').trim());
  if (!(timer > 0)) throw new Error(`paper timer did not advance (${timer})`);
  return timer;
};

const readDraft = async (page) => page.evaluate(() => {
  const rows = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key && key.startsWith('albasar_active_draft_')) {
      rows.push({ key, raw: localStorage.getItem(key) || '' });
    }
  }
  return rows;
});

const assertDraftClean = async (page, tag) => {
  const drafts = await readDraft(page);
  if (drafts.length === 0) {
    assert(`${tag} · active draft exists in localStorage`, false, 'no albasar_active_draft_* key');
    return;
  }
  let clean = true;
  let detail = '';
  for (const draft of drafts) {
    let parsed = null;
    try {
      parsed = JSON.parse(draft.raw);
    } catch {
      clean = false;
      detail = 'draft JSON unreadable';
      continue;
    }
    const raw = draft.raw;
    const hasNameKey = Object.keys(parsed).some((key) => /child_?name/i.test(key))
      || /child_?name/i.test(raw);
    // `consentFlashPhoto` is an allowlisted 0/1 workflow flag, not photo data.
    // Only flag actual photo/image keys or embedded media payloads.
    const hasPhotoKey = Object.keys(parsed).some((key) => /photo|image/i.test(key) && key !== 'consentFlashPhoto');
    const hasPhoto = /data:image\/|blob:|base64|iVBORw0KGgo|\/9j\/4AAQ/i.test(raw) || hasPhotoKey;
    if (hasNameKey || hasPhoto) {
      clean = false;
      detail = `key=${draft.key} nameKey=${hasNameKey} photo=${hasPhoto}`;
    }
  }
  assert(
    `${tag} · active draft carries no Child_Name and no photo`,
    clean,
    clean ? drafts.map((d) => d.key).join(', ') : detail,
  );
};

const completeHotvUntilSwitch = async (page) => {
  for (let answer = 0; answer < 40; answer += 1) {
    if ((await page.locator('.acuity-switch-card').count()) > 0) return;
    const target = ((await page.locator('.hotv-letter').textContent()) || '').trim()[0];
    if (!HOTV_LETTERS.includes(target)) throw new Error(`invalid HOTV target: ${target}`);
    await page.locator(`button[aria-label="تسجيل الحرف ${target}"]`).click();
    await page.waitForTimeout(115);
  }
  throw new Error('HOTV OD eye did not complete within 40 answers');
};

const completeHotvSecondEye = async (page) => {
  for (let answer = 0; answer < 40; answer += 1) {
    const state = await page.evaluate(() => {
      if (document.querySelector('.registration-card') && !document.querySelector('.who-eyes-step2')) {
        return 'protocol';
      }
      const step2 = document.querySelector('.who-eyes-step2');
      if (step2 && (step2.innerText || '').includes('اكتمل فحص العينين')) return 'completed';
      return 'testing';
    });
    if (state !== 'testing') return state;
    const target = ((await page.locator('.hotv-letter').textContent()) || '').trim()[0];
    if (!HOTV_LETTERS.includes(target)) throw new Error(`invalid HOTV target: ${target}`);
    await page.locator(`button[aria-label="تسجيل الحرف ${target}"]`).click();
    await page.waitForTimeout(115);
  }
  throw new Error('HOTV OS eye did not complete within 40 answers');
};

const completeAcuityStation = async (page, tag, { onCockpitReady } = {}) => {
  await clickVisibleButton(page, 'ابدأ الفحص', 'exact');
  await page.locator('.who-eyes-step2.is-clinical-fullscreen').waitFor({ state: 'visible', timeout: 10_000 });
  if (onCockpitReady) await onCockpitReady();

  await completeHotvUntilSwitch(page);
  await page.locator('.acuity-switch-card').waitFor({ state: 'visible', timeout: 8000 });
  const switchText = (await page.locator('.acuity-switch-card').textContent()) || '';
  assert(`${tag} · mandatory OD→OS cover switch is shown`, switchText.includes('OS'), switchText.replace(/\s+/g, ' ').trim());

  await clickVisibleButton(page, 'ابدأ الفحص', 'exact');
  await page.locator('.who-eyes-step2.is-clinical-fullscreen').waitFor({ state: 'visible', timeout: 8000 });
  let outcome = await completeHotvSecondEye(page);
  if (outcome === 'protocol') {
    // DIGITAL_FIRST: completing Station C returns to Step 1 to honour the
    // randomised crossover order before advancing to Step 3.
    assert(`${tag} · DIGITAL_FIRST returns to Step 1 after smart completion`, true);
    await clickVisibleButton(page, 'متابعة إلى فحص البصر', 'startsWith');
    await page.locator('.who-eyes-step2').waitFor({ state: 'visible', timeout: 8000 });
    await page.locator('.who-eyes-step2').getByText('اكتمل فحص العينين').waitFor({ state: 'visible', timeout: 8000 });
    outcome = 'completed';
  }
  if (outcome === 'completed') {
    await page.locator('.who-eyes-step2').getByText('اكتمل فحص العينين').waitFor({ state: 'visible', timeout: 8000 });
  }
  const completedText = (await page.locator('.who-eyes-step2').textContent()) || '';
  assert(`${tag} · digital acuity completes both eyes`, completedText.includes('اكتمل فحص العينين'));
};

const waitForBiometryStep = async (page) => {
  await clickVisibleButton(page, 'متابعة إلى فحص العين', 'startsWith');
  await page.locator('.ocular-layout').waitFor({ state: 'visible', timeout: 25_000 });
  await page.waitForTimeout(400);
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
    const buttons = Array.from(document.querySelectorAll('button')).filter((item) => {
      const rect = item.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && (item.textContent || '').includes('عرض النتيجة');
    });
    return {
      found: buttons.length > 0,
      disabled: buttons.length ? buttons.some((b) => b.disabled) : null,
      count: buttons.length,
    };
  });
  assert(
    `${tag} · Step 3 Next is enabled after its required measurements`,
    state.found && state.disabled === false,
    `found=${state.found} disabled=${state.disabled} visible=${state.count}`,
  );
};

const readStoredRecords = async (page) => page.evaluate(async () => {
  const db = await new Promise((resolve) => {
    const request = indexedDB.open('albasar_master_db');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
  if (!db) return [];
  const rows = await new Promise((resolve) => {
    const request = db.transaction('records', 'readonly').objectStore('records').getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => resolve([]);
  });
  db.close();
  return rows;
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

/* ------------------------------------------------------------------ *
 * Step 3 camera / photo helpers                                       *
 * ------------------------------------------------------------------ */
const assertLivePreview = async (page, tag) => {
  await page.locator('.capture-live-topbar').waitFor({ state: 'visible', timeout: 20_000 });
  await page.waitForFunction(() => {
    const video = document.querySelector('.capture-stage video');
    return Boolean(video && video.srcObject && video.readyState >= 2 && video.videoWidth > 0);
  }, undefined, { timeout: 10_000 }).catch(() => {});

  const live = await page.evaluate(() => {
    const topbar = document.querySelector('.capture-live-topbar');
    const chips = Array.from(document.querySelectorAll('.capture-live-topbar .capture-live-chip'))
      .map((node) => (node.textContent || '').replace(/\s+/g, ' ').trim());
    const guide = document.querySelector('.capture-eye-guide');
    const labelNode = document.querySelector('.capture-eye-guide__label');
    const dock = document.querySelector('.capture-live-dock');
    const dockButtons = dock
      ? Array.from(dock.querySelectorAll('button')).map((button) => {
        const rect = button.getBoundingClientRect();
        return {
          label: button.getAttribute('aria-label') || '',
          visible: rect.width > 0 && rect.height > 0,
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        };
      })
      : [];
    const video = document.querySelector('.capture-stage video');
    const track = video?.srcObject?.getVideoTracks?.()[0] || null;
    const openCameraButtons = Array.from(document.querySelectorAll('.capture-actions button[aria-label="فتح الكاميرا"]'))
      .filter((button) => {
        const rect = button.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      }).length;
    return {
      topbarPresent: Boolean(topbar),
      chipCount: chips.length,
      chips,
      guidePresent: Boolean(guide),
      guideSvg: Boolean(guide?.querySelector('svg')),
      guideEllipseCount: guide?.querySelectorAll('ellipse').length || 0,
      guideLabel: (labelNode?.textContent || '').replace(/\s+/g, ' ').trim(),
      dockPresent: Boolean(dock),
      dockButtons,
      videoReadyState: video?.readyState ?? -1,
      videoWidth: video?.videoWidth ?? 0,
      trackState: track?.readyState || 'none',
      openCameraButtons,
    };
  });

  assert(`${tag} · live preview state 1 renders the calm top bar`, live.topbarPresent === true);
  assert(
    `${tag} · top bar shows exactly 3 indicators (lighting/stability/flash)`,
    live.chipCount === 3
      && live.chips.some((text) => text.includes('إضاءة'))
      && live.chips.some((text) => /ثابت|ثبّت الكاميرا|جاري التثبيت|جارٍ الالتقاط/.test(text))
      && live.chips.some((text) => text.includes('الفلاش')),
    live.chips.join(' | '),
  );
  assert(
    `${tag} · live preview renders clean oval eye-guide SVG + 0.8–1.0 m hint`,
    live.guidePresent && live.guideSvg && live.guideEllipseCount >= 1
      && live.guideLabel.includes('ضع العينين داخل الإطار')
      && live.guideLabel.includes('0.8–1.0 م'),
    live.guideLabel,
  );
  const requiredLabels = ['إغلاق الكاميرا', 'التقاط الصورة', 'تبديل الكاميرا بين الخلفية والأمامية', 'كاميرا الهاتف'];
  assert(
    `${tag} · live dock exposes close / shutter / switch / native fallback`,
    live.dockPresent && requiredLabels.every((label) => live.dockButtons.some((b) => b.visible && b.label === label)),
    live.dockButtons.filter((b) => b.visible).map((b) => b.label).join(' | '),
  );
  const visibleDock = live.dockButtons.filter((b) => b.visible);
  assert(
    `${tag} · live dock touch targets are ≥44px`,
    visibleDock.length > 0 && visibleDock.every((b) => b.width >= 44 && b.height >= 44),
    visibleDock.map((b) => `${b.width}×${b.height}`).join(', '),
  );
  assert(
    `${tag} · duplicate open-camera button is hidden while live`,
    live.openCameraButtons === 0,
    `visible=${live.openCameraButtons}`,
  );
  await page.waitForFunction(() => {
    const video = document.querySelector('.capture-stage video');
    const track = video?.srcObject?.getVideoTracks?.()[0];
    return Boolean(video && video.videoWidth > 0 && track && track.readyState === 'live');
  }, undefined, { timeout: 5000 }).then(() => {
    assert(`${tag} · live camera renders a real video track`, true);
  }).catch(() => {
    assert(`${tag} · live camera renders a real video track`, false, `state=${live.videoReadyState} width=${live.videoWidth} track=${live.trackState}`);
  });

  // Stability monitor must never auto-capture behind the examiner's back.
  await page.waitForTimeout(1300);
  const autoCapture = await page.evaluate(() => ({
    liveStillVisible: Boolean(document.querySelector('.capture-live-topbar')),
    previewPresent: Boolean(document.querySelector('.precision-frame')),
    reviewBar: Boolean(document.querySelector('.capture-review-bar')),
  }));
  assert(
    `${tag} · stability monitor does not auto-capture`,
    autoCapture.liveStillVisible && !autoCapture.previewPresent && !autoCapture.reviewBar,
    `live=${autoCapture.liveStillVisible} preview=${autoCapture.previewPresent} review=${autoCapture.reviewBar}`,
  );
};

const uploadSyntheticEyePhoto = async (page, tag) => {
  const fileInputs = page.locator('.capture-actions input[type="file"]');
  const count = await fileInputs.count();
  assert(`${tag} · Step 3 exposes two hidden file inputs`, count === 2, `count=${count}`);
  const captureAttr = await fileInputs.nth(0).getAttribute('capture');
  assert(`${tag} · native phone-camera input uses capture="environment"`, captureAttr === 'environment', `capture=${captureAttr}`);
  await fileInputs.nth(1).setInputFiles(photoPath);
  await page.waitForFunction(() => document.body.innerText.includes('أكمل MRD₁'), undefined, { timeout: 25_000 });
  const missingMrd = await page.evaluate(() => ({
    prompt: document.body.innerText.includes('أكمل MRD₁'),
    quickBar: Boolean(document.querySelector('.mrd-quick-bar')),
    falseGreen: document.body.innerText.includes('تم الرصد'),
  }));
  assert(
    `${tag} · uploaded photo asks for the missing MRD₁ and never shows a false green`,
    missingMrd.prompt && missingMrd.quickBar && !missingMrd.falseGreen,
    `prompt=${missingMrd.prompt} quick=${missingMrd.quickBar} falseGreen=${missingMrd.falseGreen}`,
  );
  await page.locator('.mrd-quick-chip').first().click();
  await page.waitForFunction(() => document.body.innerText.includes('تم الرصد'), undefined, { timeout: 8000 });
  await page.waitForTimeout(180);
  const readings = await page.evaluate(() => ({
    boxes: Array.from(document.querySelectorAll('.reading-box')).map((box) =>
      (box.querySelector('strong')?.textContent || '').trim()),
    reviewBar: Boolean(document.querySelector('.capture-review-bar')),
    reviewButtons: Array.from(document.querySelectorAll('.capture-review-bar button'))
      .map((b) => (b.getAttribute('aria-label') || (b.textContent || '').trim())),
  }));
  assert(
    `${tag} · MRD₁ quick chip completes both ocular measurements`,
    readings.boxes.length === 2 && readings.boxes.every((value) => value && value !== '—' && value.includes('mm')),
    readings.boxes.join(' | '),
  );
  assert(
    `${tag} · post-capture review bar exposes accept / manual edit / retake`,
    readings.reviewBar && readings.reviewButtons.length === 3,
    readings.reviewButtons.join(' | '),
  );
};

/* ------------------------------------------------------------------ *
 * Storage forensics                                                   *
 * ------------------------------------------------------------------ */
const scanStorageForensics = async (page) => page.evaluate(async () => {
  const result = {
    localKeys: [],
    sessionKeys: [],
    draftFindings: [],
    photoMatches: [],
    dbNames: [],
    storeNames: [],
    recordRows: [],
    recordMirrorHasChildName: false,
    recordMirrorHasPhotoUrl: false,
  };
  const photoPattern = /data:image\/|data:application\/octet-stream|iVBORw0KGgo|\/9j\/4AAQ|blob:http/i;
  const longBase64 = /[A-Za-z0-9+/=]{800,}/;
  const scan = (label, value) => {
    if (typeof value !== 'string') return;
    if (photoPattern.test(value) || longBase64.test(value)) result.photoMatches.push(label);
  };

  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key) continue;
    result.localKeys.push(key);
    const value = localStorage.getItem(key) || '';
    scan(`localStorage:${key}`, value);
    if (key.startsWith('albasar_active_draft_')) {
      if (/child_?name/i.test(value)) result.draftFindings.push(`${key}:Child_Name`);
      if (photoPattern.test(value)) result.draftFindings.push(`${key}:photo`);
    }
    if (key === 'albasar_master_records_v3') {
      if (/child_?name/i.test(value)) result.recordMirrorHasChildName = true;
      if (/eye_photo_url/i.test(value)) result.recordMirrorHasPhotoUrl = true;
      try {
        const rows = JSON.parse(value);
        if (Array.isArray(rows)) {
          for (const row of rows) {
            if (row && typeof row === 'object' && 'Child_Name' in row && row.Child_Name) {
              result.recordMirrorHasChildName = true;
            }
          }
        }
      } catch {
        result.recordMirrorHasChildName = true;
      }
    }
  }
  for (let i = 0; i < sessionStorage.length; i += 1) {
    const key = sessionStorage.key(i);
    if (!key) continue;
    result.sessionKeys.push(key);
    scan(`sessionStorage:${key}`, sessionStorage.getItem(key) || '');
  }

  let dbs = [];
  if (typeof indexedDB.databases === 'function') {
    dbs = await indexedDB.databases();
  }
  result.dbNames = dbs.map((db) => db.name).filter(Boolean);
  for (const dbName of result.dbNames) {
    if (/eye.?photo|screening-photos/i.test(dbName)) result.photoMatches.push(`db:${dbName}`);
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    for (const storeName of Array.from(db.objectStoreNames)) {
      result.storeNames.push(`${dbName}/${storeName}`);
      if (/eye.?photo|photo|screening-photos/i.test(storeName)) result.photoMatches.push(`store:${storeName}`);
      const rows = await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const request = tx.objectStore(storeName).getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      });
      if (dbName === 'albasar_master_db' && storeName === 'records') result.recordRows = rows;
      const serialized = JSON.stringify(rows);
      if (photoPattern.test(serialized) || longBase64.test(serialized)) {
        result.photoMatches.push(`idb:${dbName}/${storeName}`);
      }
    }
    db.close();
  }
  return result;
});

const assertStorageForensics = async (page, tag) => {
  const scan = await scanStorageForensics(page);
  assert(
    `${tag} · no eye photo database/store exists (RAM-only photos)`,
    scan.photoMatches.filter((item) => item.startsWith('db:') || item.startsWith('store:')).length === 0,
    `dbs=${scan.dbNames.join(',')} stores=${scan.storeNames.join(',')}`,
  );
  assert(
    `${tag} · zero eye-photo payloads in localStorage/sessionStorage/IndexedDB`,
    scan.photoMatches.length === 0,
    scan.photoMatches.join(', ') || 'none',
  );
  assert(
    `${tag} · no Child_Name inside active draft or records mirror`,
    scan.draftFindings.length === 0 && scan.recordMirrorHasChildName === false,
    `draft=${scan.draftFindings.join(',') || 'none'} mirrorName=${scan.recordMirrorHasChildName}`,
  );
  assert(
    `${tag} · records mirror has no Eye_Photo_URL`,
    scan.recordMirrorHasPhotoUrl === false,
  );
  return scan;
};

/* ------------------------------------------------------------------ *
 * PHCC blinding check                                                 *
 * ------------------------------------------------------------------ */
const openPhcc = async (page) => {
  await page.locator('.icon-action--menu').click();
  await page.getByRole('menuitem', { name: /إدخال بيانات المركز الصحي/ }).click();
  await page.locator('.phcc-overlay').waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator('.phcc-page').waitFor({ state: 'visible', timeout: 15_000 });
  await page.waitForTimeout(300);
};

const assertPhccBlinding = async (page, childId, storedRecord, tag) => {
  const bannerText = (await page.locator('.phcc-page').innerText()).replace(/\s+/g, ' ');
  assert(
    `${tag} · PHCC banner states clinical blinding is always enforced`,
    bannerText.includes('التعمية السريرية مفعّلة دائماً لكل الأدوار'),
  );
  const row = page.locator('.phcc-page button').filter({ hasText: childId }).first();
  await row.waitFor({ state: 'visible', timeout: 8000 });
  await row.click();
  await page.getByText('معمّى عن نتائج المدرسة').first().waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForTimeout(250);

  const snap = await page.evaluate(() => {
    const root = document.querySelector('.phcc-page');
    const inputValues = Array.from(root.querySelectorAll('input, textarea, select'))
      .map((el) => (el.value || '').trim())
      .filter(Boolean);
    const ariaLabels = Array.from(root.querySelectorAll('[aria-label]'))
      .map((el) => el.getAttribute('aria-label') || '');
    const placeholders = Array.from(root.querySelectorAll('[placeholder]'))
      .map((el) => el.getAttribute('placeholder') || '');
    const buttonTexts = Array.from(root.querySelectorAll('button'))
      .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim());
    return {
      text: root.innerText,
      html: root.innerHTML,
      inputValues,
      ariaLabels,
      placeholders,
      buttonTexts,
    };
  });

  assert(`${tag} · PHCC detail renders the blinded PVA/UVA marker`, snap.text.includes('معمّى عن نتائج المدرسة'));
  const forbiddenTokens = [
    'Snellen6m_', 'Snellen6m', 'Smart_Snellen', 'Smart_LogMAR', 'Smart_IOD',
    'AlBasar_Composite', 'Paper_Snellen', 'Paper_LogMAR', 'Paper_Referral',
    'Hirschberg_Asym', 'Hirschberg_Nasal', 'Hirschberg_Prism',
    'CV_Capture_Method', 'CV_Strabismus', 'CV_Ptosis', 'CV_Failure',
    'Smart_Acuity_Refer', 'Final_Triage_Referral', 'Actual_Referral_Issued',
  ];
  const textPlusLabels = [snap.text, ...snap.inputValues, ...snap.ariaLabels, ...snap.buttonTexts].join('\n');
  const shownTokens = forbiddenTokens.filter((token) => textPlusLabels.includes(token) || snap.html.includes(token));
  assert(
    `${tag} · PHCC never renders Station B/C field names or raw scores`,
    shownTokens.length === 0,
    shownTokens.length ? `shown=${shownTokens.join(',')}` : '0 forbidden tokens',
  );

  const screeningValues = [
    storedRecord.Smart_Snellen_OD,
    storedRecord.Smart_Snellen_OS,
    storedRecord.Paper_Snellen_OD,
    storedRecord.Paper_Snellen_OS,
    storedRecord.Snailen6m_LogMAR_OD,
  ].filter((value) => typeof value === 'string' && value.trim().length > 0);
  const leakedValues = screeningValues.filter((value) => snap.text.includes(value));
  assert(
    `${tag} · PHCC does not display stored Station B/C Snellen values`,
    leakedValues.length === 0,
    leakedValues.length ? `leaked=${leakedValues.join(',')}` : `checked=${[...new Set(screeningValues)].join(',') || 'none'}`,
  );
  const storedSm = storedRecord.Smart_LogMAR_OD;
  const inputEqualsSm = typeof storedSm === 'number'
    && snap.inputValues.some((value) => value === String(storedSm));
  assert(
    `${tag} · PHCC inputs are not prefilled with Station C LogMAR`,
    !inputEqualsSm,
    `Smart_LogMAR_OD=${storedSm}`,
  );

  await checkOverflowAtWidths(page, `${tag} · PHCC detail`);
  await page.locator('button[aria-label="إغلاق صفحة المركز الصحي"]').click();
  await page.locator('.phcc-overlay').waitFor({ state: 'hidden', timeout: 5000 });
};

/* ------------------------------------------------------------------ *
 * Records drawer + CSV export                                         *
 * ------------------------------------------------------------------ */
const openRecordsPanel = async (page) => {
  await page.locator('.icon-action--menu').click();
  await page.getByRole('menuitem', { name: /أدوات الفاحص/ }).click();
  await page.locator('.admin-drawer').waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator('.admin-drawer__tabs button').filter({ hasText: 'سجلاتي وتنزيلها' }).click();
  await page.locator('.admin-drawer').getByRole('button', { name: /تنزيل SPSS/ }).waitFor({ state: 'visible', timeout: 15_000 });
};

const downloadSpssCsv = async (page) => {
  const spssButton = page.locator('.admin-drawer').getByRole('button', { name: /تنزيل SPSS/ });
  await page.waitForFunction(() => {
    const button = Array.from(document.querySelectorAll('.admin-drawer button'))
      .find((item) => (item.textContent || '').includes('تنزيل SPSS'));
    return Boolean(button) && button.disabled === false;
  }, undefined, { timeout: 8000 });
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 12_000 }),
    spssButton.click(),
  ]);
  const fileName = download.suggestedFilename();
  const filePath = await download.path();
  const buffer = readFileSync(filePath);
  const hasBom = buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf;
  const text = buffer.toString('utf8');
  return { fileName, text, hasBom };
};

/* ------------------------------------------------------------------ *
 * Scenario 1: Full offline 4-step workflow (consent=1 then consent=0) *
 * ------------------------------------------------------------------ */
async function runOfflineMainScenario(browser, baseUrl) {
  console.log('\n──── Scenario 1: Airplane-mode 4-step exam + forensics + PHCC + CSV ────');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'ar-IQ',
    permissions: ['camera'],
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const requests = [];
  let offlinePhase = false;

  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (/DevTools|favicon/i.test(text)) return;
    consoleErrors.push(text);
  });
  page.on('request', (request) => {
    if (!offlinePhase) return;
    requests.push({
      url: request.url(),
      method: request.method(),
      resourceType: request.resourceType(),
      postData: request.postData() ? request.postData().slice(0, 200) : null,
    });
  });

  try {
    /* ---- 1. Online shell installs SW, then Airplane Mode ---- */
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await escapeLocalGate(page);
    await waitForServiceWorker(page);
    const swState = await page.evaluate(async () => {
      const keys = await caches.keys();
      const cache = await caches.open('albasar-v64');
      const entries = await cache.keys();
      return { keys, count: entries.length, controller: Boolean(navigator.serviceWorker.controller) };
    });
    assert('SW · service worker active and controlling the page', swState.controller === true);
    assert('SW · albasar-v64 cache is pre-populated with the full app shell', swState.keys.includes('albasar-v64') && swState.count >= 10, `keys=${swState.keys.join(',')} entries=${swState.count}`);

    await context.setOffline(true);
    offlinePhase = true;
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.locator('.auth-dialog').waitFor({ state: 'visible', timeout: 10_000 });
    const offlineFlag = await page.evaluate(() => navigator.onLine);
    assert('Airplane Mode · offline shell reload works with navigator.onLine=false', offlineFlag === false, `navigator.onLine=${offlineFlag}`);
    assert('Airplane Mode · no unhandled crash while loading offline shell', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));

    // Offline local sign-in (no cloud): stores examiner profile + deviceId.
    await page.getByRole('tab', { name: 'إنشاء حساب جديد' }).click();
    await page.locator('.auth-dialog input[name="name"]').fill('ممرض الاختبار المحلي');
    await page.locator('.auth-dialog input[name="email"]').fill('nurse.e2e@example.org');
    await page.locator('.auth-dialog input[name="password"]').fill('Test1234');
    await page.locator('.auth-dialog input[name="confirm_password"]').fill('Test1234');
    await page.locator('.auth-dialog button[type="submit"]').click();
    await page.getByText('تم تسجيل الدخول').first().waitFor({ state: 'visible', timeout: 6000 });
    await page.getByRole('button', { name: 'متابعة إلى الفحص', exact: true }).click();
    await page.locator('.session-bar').waitFor({ state: 'visible', timeout: 12_000 });
    const profileSaved = await page.evaluate(() => {
      try {
        const raw = localStorage.getItem('albasar_examiner_profile_v3');
        const parsed = raw ? JSON.parse(raw) : null;
        return Boolean(parsed && parsed.deviceId && parsed.fullName);
      } catch {
        return false;
      }
    });
    assert('Offline local session · examiner profile + device ID stored locally', profileSaved === true);

    /* ---- 2. Step 1: registration (Child_Name absent) ---- */
    const step1Fields = await page.evaluate(() => ({
      childNameInputs: document.querySelectorAll('#child-name, input[placeholder="ادخل اسم الطالب"]').length,
      sessionBar: Boolean(document.querySelector('.session-bar')),
      consentLabels: document.body.innerText.includes('موافقة الفحص') && document.body.innerText.includes('موافقة التصوير'),
    }));
    assert('Step 1 · no Child_Name input is rendered', step1Fields.childNameInputs === 0, `fields=${step1Fields.childNameInputs}`);
    assert('Step 1 · session bar + both consent controls are present',
      step1Fields.sessionBar && step1Fields.consentLabels);

    const firstReg = await registerFirstChild(page, { consentPhoto: 1 });
    const child1 = firstReg.childId;
    console.log(`   child #1 = ${child1} · paper examiner = ${firstReg.paperExaminerId}`);
    assert('Step 1 · generated participant code follows BAB-xxx-NNN', /^BAB-.+-\d{3}$/.test(child1), child1);
    await assertDraftClean(page, 'Step 1 registration');
    await checkOverflowAtWidths(page, 'Step 1 registration');
    await collapseSessionPanel(page);
    const collapsed = await page.evaluate(() => !document.querySelector('.session-bar__panel'));
    assert('Step 1 · session panel collapses cleanly', collapsed === true);

    const paperTimer = await completePaperStation(page);
    assert('Step 1 · paper 6m timer advances and records 6/6 both eyes', paperTimer > 0, `${paperTimer}s`);

    /* ---- 3. Step 2: digital acuity (HOTV both eyes) ---- */
    await clickVisibleButton(page, 'متابعة إلى فحص البصر', 'startsWith');
    await page.locator('.who-eyes-step2').waitFor({ state: 'visible', timeout: 20_000 });
    await completeAcuityStation(page, 'Step 2 HOTV', {
      onCockpitReady: async () => {
        await checkOverflowAtWidths(page, 'Step 2 acuity cockpit');
        await assertDraftClean(page, 'Step 2 acuity');
      },
    });

    /* ---- 4. Step 3: live preview state 1 + upload path (consent=1) ---- */
    await waitForBiometryStep(page);
    const step3Start = await page.evaluate(() => ({
      noPhotoCards: document.querySelectorAll('.ocular-no-photo-card').length,
      cameraCards: document.querySelectorAll('.ocular-capture-card:not(.ocular-no-photo-card)').length,
      openCamera: Boolean(document.querySelector('.capture-actions button[aria-label="فتح الكاميرا"]')),
      phoneCamera: Boolean(document.querySelector('.capture-actions button[aria-label="كاميرا الهاتف"]')),
      upload: Boolean(document.querySelector('.capture-actions button[aria-label="رفع صورة"]')),
      liveTopbarBeforeStart: Boolean(document.querySelector('.capture-live-topbar')),
    }));
    assert('Step 3 consent=1 · camera card rendered (no no-photo card)',
      step3Start.noPhotoCards === 0 && step3Start.cameraCards === 1,
      `noPhoto=${step3Start.noPhotoCards} camera=${step3Start.cameraCards}`);
    assert('Step 3 · live start / phone fallback / upload controls exist before capture',
      step3Start.openCamera && step3Start.phoneCamera && step3Start.upload && !step3Start.liveTopbarBeforeStart);

    await page.locator('.capture-actions button[aria-label="فتح الكاميرا"]').click();
    await assertLivePreview(page, 'Step 3 live preview');
    await checkOverflowAtWidths(page, 'Step 3 live preview');

    // Screenshot evidence is optional and kept outside the repository.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(tmpdir(), 'albasar-v64-step3-live-390.png') }).catch(() => {});

    await page.locator('button[aria-label="إغلاق الكاميرا"]').click();
    await page.waitForFunction(() => !document.querySelector('.capture-live-topbar'), undefined, { timeout: 5000 });
    const released = await page.evaluate(() => {
      const video = document.querySelector('.capture-stage video');
      return { srcObjectNull: !video || video.srcObject === null };
    });
    assert('Step 3 live preview · closing camera releases the MediaStream (srcObject=null)', released.srcObjectNull === true);

    await uploadSyntheticEyePhoto(page, 'Step 3 upload');
    await assertDraftClean(page, 'Step 3 after photo analysis');
    const midScan = await assertStorageForensics(page, 'Step 3 mid-exam');
    assert('Step 3 · photo exists only in transient RAM (no photo persistence mid-exam)', midScan.photoMatches.length === 0);
    await checkOverflowAtWidths(page, 'Step 3 photo review');

    await markExternalEyeHealthy(page);
    await assertBiometryNextEnabled(page, 'Step 3 consent=1');
    await clickVisibleButton(page, 'عرض النتيجة', 'includes');

    /* ---- 5. Step 4: result + commit ---- */
    await page.locator('.whoeyes-step4 .result-hero').waitFor({ state: 'visible', timeout: 15_000 });
    await checkOverflowAtWidths(page, 'Step 4 clinical result');
    await clickVisibleButton(page, 'حفظ والتالي', 'includes');
    const stored1 = await waitForStoredRecord(page, child1);
    assert('Step 4 · consent=1 record persists in IndexedDB', Boolean(stored1), stored1 ? `Child_ID=${stored1.Child_ID}` : `Child_ID=${child1} missing`);

    if (stored1) {
      const noName = stored1.Child_Name === undefined || stored1.Child_Name === null || stored1.Child_Name === '';
      const noPhoto = !('Eye_Photo_URL' in stored1) || !stored1.Eye_Photo_URL;
      const measured = ['Hirschberg_Asym_mm', 'Hirschberg_Prism_Diopters', 'Hirschberg_Nasal_Asym_mm', 'Hirschberg_Prism_Delta', 'MRD1_Min_mm']
        .every((field) => typeof stored1[field] === 'number' && Number.isFinite(stored1[field]));
      assert('Record consent=1 · Child_Name and photo URL are absent', noName && noPhoto,
        `name=${String(stored1.Child_Name)} photoUrl=${String(stored1.Eye_Photo_URL)}`);
      assert('Record consent=1 · measured classical-CV fields are numeric',
        measured,
        `Hirschberg=${stored1.Hirschberg_Asym_mm} Prism=${stored1.Hirschberg_Prism_Diopters} Delta=${stored1.Hirschberg_Prism_Delta} MRD1=${stored1.MRD1_Min_mm}`);
      assert('Record consent=1 · CV capture method/flag columns carry measured values',
        stored1.Consent_Flash_Photo === 1
          && [1, 2, 3].includes(stored1.CV_Capture_Method)
          && [0, 1].includes(stored1.CV_Strabismus_Flag)
          && [0, 1].includes(stored1.CV_Ptosis_Flag),
        `Consent=${stored1.Consent_Flash_Photo} method=${stored1.CV_Capture_Method} strab=${stored1.CV_Strabismus_Flag} ptosis=${stored1.CV_Ptosis_Flag}`);
      assert('Record consent=1 · Station B/C results are persisted independently',
        typeof stored1.Snellen6m_LogMAR_OD === 'number'
          && typeof stored1.Smart_LogMAR_OD === 'number'
          && typeof stored1.Smart_IOD_LogMAR === 'number',
        `paperOD=${stored1.Paper_Snellen_OD} smartOD=${stored1.Smart_Snellen_OD} smartOS=${stored1.Smart_Snellen_OS}`);
    }

    await page.waitForFunction((previous) => {
      const value = document.querySelector('#child-id')?.value || '';
      return value && value !== previous;
    }, child1, { timeout: 8000 });
    const draftAfterCommit = await readDraft(page);
    assert('Step 4 commit · active draft is cleared', draftAfterCommit.length === 0,
      draftAfterCommit.map((d) => d.key).join(',') || '0 draft keys');

    /* ---- 6. PHCC blinded verification page ---- */
    await openPhcc(page);
    if (stored1) {
      await assertPhccBlinding(page, child1, stored1, 'PHCC consent=1');
    } else {
      assert('PHCC · record available to open', false, 'record missing');
    }

    /* ---- 7. Second child: Consent_Flash_Photo = 0 ---- */
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const secondReg = await registerNextChild(page, { consentPhoto: 0, previousChildId: child1 });
    const child2 = secondReg.childId;
    console.log(`   child #2 (consent=0) = ${child2}`);
    assert('Step 1 (second child) · new participant code generated', child2 !== child1 && /^BAB-.+-\d{3}$/.test(child2));
    await assertDraftClean(page, 'Step 1 consent=0');
    await completePaperStation(page);
    await clickVisibleButton(page, 'متابعة إلى فحص البصر', 'startsWith');
    await page.locator('.who-eyes-step2').waitFor({ state: 'visible', timeout: 20_000 });
    await completeAcuityStation(page, 'Step 2 HOTV consent=0');
    await waitForBiometryStep(page);

    const noPhotoUi = await page.evaluate(() => {
      const root = document.querySelector('.ocular-layout');
      const text = root?.innerText || '';
      return {
        noPhotoCards: root?.querySelectorAll('.ocular-no-photo-card').length || 0,
        cameraCards: root?.querySelectorAll('.ocular-capture-card:not(.ocular-no-photo-card)').length || 0,
        videos: root?.querySelectorAll('video').length || 0,
        captureActions: root?.querySelectorAll('.capture-actions').length || 0,
        liveTopbars: root?.querySelectorAll('.capture-live-topbar').length || 0,
        eyeGuides: root?.querySelectorAll('.capture-eye-guide').length || 0,
        fileInputs: root?.querySelectorAll('input[type="file"]').length || 0,
        openCameraButtons: root?.querySelectorAll('[aria-label="فتح الكاميرا"]').length || 0,
        phoneCameraButtons: root?.querySelectorAll('[aria-label="كاميرا الهاتف"]').length || 0,
        readingBoxes: root?.querySelectorAll('.reading-box').length || 0,
        textsCamera: /كاميرا مباشرة|التقاط الصورة|كاميرا الهاتف|Hirschberg|MRD₁/.test(text),
        externalGates: Array.from(root?.querySelectorAll('.ocular-gate__label') || [])
          .filter((node) => (node.textContent || '').includes('العين الخارجية')).length,
      };
    });
    assert('Step 3 consent=0 · renders only the no-photo card', noPhotoUi.noPhotoCards === 1 && noPhotoUi.cameraCards === 0,
      `noPhoto=${noPhotoUi.noPhotoCards} camera=${noPhotoUi.cameraCards}`);
    assert('Step 3 consent=0 · camera UI is completely hidden',
      noPhotoUi.videos === 0 && noPhotoUi.captureActions === 0 && noPhotoUi.liveTopbars === 0
        && noPhotoUi.eyeGuides === 0 && noPhotoUi.fileInputs === 0
        && noPhotoUi.openCameraButtons === 0 && noPhotoUi.phoneCameraButtons === 0
        && noPhotoUi.textsCamera === false,
      `videos=${noPhotoUi.videos} actions=${noPhotoUi.captureActions} fileInputs=${noPhotoUi.fileInputs} phoneBtns=${noPhotoUi.phoneCameraButtons}`);
    assert('Step 3 consent=0 · no ocular reading boxes rendered', noPhotoUi.readingBoxes === 0, `boxes=${noPhotoUi.readingBoxes}`);
    assert('Step 3 consent=0 · external eye gate available', noPhotoUi.externalGates === 1, `gates=${noPhotoUi.externalGates}`);
    await checkOverflowAtWidths(page, 'Step 3 consent=0');

    await markExternalEyeHealthy(page);
    await assertBiometryNextEnabled(page, 'Step 3 consent=0');
    await clickVisibleButton(page, 'عرض النتيجة', 'includes');
    await page.locator('.whoeyes-step4 .result-hero').waitFor({ state: 'visible', timeout: 15_000 });
    await clickVisibleButton(page, 'حفظ والتالي', 'includes');
    const stored2 = await waitForStoredRecord(page, child2);
    assert('Step 4 · consent=0 record persists in IndexedDB', Boolean(stored2), stored2 ? `Child_ID=${stored2.Child_ID}` : `Child_ID=${child2} missing`);

    if (stored2) {
      const measuredFields = ['Hirschberg_Asym_mm', 'Hirschberg_Prism_Diopters', 'Hirschberg_Nasal_Asym_mm', 'Hirschberg_Prism_Delta', 'MRD1_Min_mm'];
      const allNull = measuredFields.every((field) => stored2[field] === null || stored2[field] === undefined);
      assert('Record consent=0 · all measured CV fields are null', allNull,
        measuredFields.map((f) => `${f}=${String(stored2[f])}`).join(' '));
      assert('Record consent=0 · CV method/flags/triage carry 0 sentinel',
        stored2.Consent_Flash_Photo === 0
          && stored2.CV_Capture_Method === 0
          && stored2.CV_Strabismus_Flag === 0
          && stored2.CV_Ptosis_Flag === 0
          && stored2.Triage_Ocular_Flag === 0
          && stored2.AI_Quality_Flag === 0,
        `consent=${stored2.Consent_Flash_Photo} method=${stored2.CV_Capture_Method} strab=${stored2.CV_Strabismus_Flag} ptosis=${stored2.CV_Ptosis_Flag} triage=${stored2.Triage_Ocular_Flag} quality=${stored2.AI_Quality_Flag}`);
      assert('Record consent=0 · external-eye screening still persisted',
        stored2.Ext_Eyelid_Crust_Pus === 0 && stored2.Ext_Watery_Discharge === 0
          && stored2.Ext_Conjunctival_Redness === 0 && stored2.Ext_Corneal_Haziness === 0,
        `ext=${stored2.Ext_Eyelid_Crust_Pus},${stored2.Ext_Watery_Discharge},${stored2.Ext_Conjunctival_Redness},${stored2.Ext_Corneal_Haziness}`);
      assert('Record consent=0 · Child_Name and photo URL are absent',
        (stored2.Child_Name === undefined || stored2.Child_Name === null || stored2.Child_Name === '')
          && (!('Eye_Photo_URL' in stored2) || !stored2.Eye_Photo_URL));
    }
    await page.waitForFunction((previous) => {
      const value = document.querySelector('#child-id')?.value || '';
      return value && value !== previous;
    }, child2, { timeout: 8000 });
    const draftAfterSecond = await readDraft(page);
    assert('Step 4 commit (consent=0) · active draft is cleared', draftAfterSecond.length === 0);

    /* ---- 8. 79-column analytical CSV export ---- */
    await openRecordsPanel(page);
    const csv = await downloadSpssCsv(page);
    assert('CSV export · filename follows AlBasar_MyRecords_<date>.csv',
      /^AlBasar_MyRecords_\d{4}-\d{2}-\d{2}\.csv$/.test(csv.fileName), csv.fileName);
    assert('CSV export · UTF-8 BOM present', csv.hasBom === true);
    assert('CSV export · raw analytical export never contains Child_Name', !/child_?name/i.test(csv.text));
    assert('CSV export · raw analytical export contains no photo payload',
      !/data:image\/|eye_photo_url|base64/i.test(csv.text));

    const csvRows = parseCsv(csv.text);
    const headers = csvRows[0] || [];
    const dataRows = csvRows.slice(1);
    assert('CSV export · header has exactly 79 Protocol v6.4 columns', headers.length === 79, `columns=${headers.length}`);
    assert('CSV export · header excludes Child_Name and Eye_Photo_URL',
      !headers.includes('Child_Name') && !headers.includes('Eye_Photo_URL'));
    assert('CSV export · contains exactly the two saved records', dataRows.length === 2, `rows=${dataRows.length}`);
    assert('CSV export · all rows have 79 cells', dataRows.every((row) => row.length === 79),
      dataRows.map((row) => row.length).join(','));

    const col = (name) => headers.indexOf(name);
    const rowByChild = (id) => {
      const idIndex = col('Child_ID');
      const row = dataRows.find((cells) => cells[idIndex] === id);
      if (!row) return null;
      const obj = {};
      headers.forEach((header, index) => { obj[header] = row[index]; });
      return obj;
    };
    const csv1 = rowByChild(child1);
    const csv2 = rowByChild(child2);
    assert('CSV export · both Child_IDs present as rows', Boolean(csv1 && csv2), `${String(child1)}=${Boolean(csv1)} ${String(child2)}=${Boolean(csv2)}`);

    if (csv1 && csv2) {
      assert('CSV consent=1 · measured ocular columns exported as numeric values',
        ['Hirschberg_Nasal_Asym_mm', 'Hirschberg_Prism_Delta', 'MRD1_Min_mm']
          .every((name) => csv1[name] !== '' && Number.isFinite(Number(csv1[name]))),
        ['Hirschberg_Nasal_Asym_mm', 'Hirschberg_Prism_Delta', 'MRD1_Min_mm'].map((n) => `${n}=${csv1[n]}`).join(' '));
      assert('CSV consent=1 · Consent_Flash_Photo=1 and CV_Capture_Method measured (1–3)',
        csv1.Consent_Flash_Photo === '1' && ['1', '2', '3'].includes(csv1.CV_Capture_Method),
        `consent=${csv1.Consent_Flash_Photo} method=${csv1.CV_Capture_Method}`);

      assert('CSV consent=0 · Consent_Flash_Photo=0', csv2.Consent_Flash_Photo === '0', csv2.Consent_Flash_Photo);
      assert('CSV consent=0 · measured ocular columns are blank SysMis',
        ['Hirschberg_Nasal_Asym_mm', 'Hirschberg_Prism_Delta', 'MRD1_Min_mm']
          .every((name) => csv2[name] === ''),
        ['Hirschberg_Nasal_Asym_mm', 'Hirschberg_Prism_Delta', 'MRD1_Min_mm'].map((n) => `${n}="${csv2[n]}"`).join(' '));
      assert('CSV consent=0 · CV_Capture_Method=0 and CV flags/triage/capture 0 sentinel',
        csv2.CV_Capture_Method === '0' && csv2.CV_Strabismus_Flag === '0'
          && csv2.CV_Ptosis_Flag === '0' && csv2.CV_Failure_Retry_Count === '0'
          && csv2.Blur_Card_Tier !== '',
        `method=${csv2.CV_Capture_Method} strab=${csv2.CV_Strabismus_Flag} ptosis=${csv2.CV_Ptosis_Flag} retries=${csv2.CV_Failure_Retry_Count} tier=${csv2.Blur_Card_Tier}`);
      assert('CSV export · external-eye WHO flags remain 0 (screened healthy)',
        ['Ext_Eyelid_Crust_Pus', 'Ext_Watery_Discharge', 'Ext_Conjunctival_Redness', 'Ext_Corneal_Haziness']
          .every((name) => csv2[name] === '0'),
        ['Ext_Eyelid_Crust_Pus', 'Ext_Watery_Discharge', 'Ext_Conjunctival_Redness', 'Ext_Corneal_Haziness'].map((n) => `${n}=${csv2[n]}`).join(' '));
      assert('CSV export · 79-column headers align with frozen schema count',
        ['School_ID', 'Child_ID', 'Consent_Flash_Photo', 'Snellen6m_LogMAR_OD', 'Smart_LogMAR_OD',
          'Hirschberg_Nasal_Asym_mm', 'Hirschberg_Prism_Delta', 'CV_Capture_Method', 'MRD1_Min_mm',
          'CV_Strabismus_Flag', 'CV_Ptosis_Flag', 'Blur_Card_Tier', 'Local_Asthenopia_Score',
          'FollowUp_Attendance_Status', 'Academic_Status_Note'].every((h) => headers.includes(h)));
    }
    await page.locator('.admin-drawer__header button[aria-label="إغلاق"]').click();
    await page.locator('.admin-drawer').waitFor({ state: 'hidden', timeout: 5000 });

    /* ---- 9. Final forensics + offline reload persistence ---- */
    const finalScan = await assertStorageForensics(page, 'Final forensics');
    const persistedIds = finalScan.recordRows.map((row) => row.Child_ID);
    assert('Final forensics · IndexedDB holds exactly the two saved records',
      finalScan.recordRows.length === 2 && persistedIds.includes(child1) && persistedIds.includes(child2),
      persistedIds.join(','));
    assert('Final forensics · sessionStorage holds no photo payload',
      finalScan.photoMatches.filter((item) => item.startsWith('sessionStorage:')).length === 0);

    const externalRequests = requests.filter((item) => /^https?:/i.test(item.url) && !item.url.startsWith(baseUrl));
    const nonGetRequests = requests.filter((item) => item.method !== 'GET');
    const photoRequests = requests.filter((item) =>
      /screening-photos|\.bmp($|\?)|eye[-_]?photo/i.test(item.url)
      || (item.postData && /data:image|base64/i.test(item.postData)));
    assert('Network forensics · zero external requests during Airplane Mode workflow',
      externalRequests.length === 0,
      externalRequests.slice(0, 3).map((r) => `${r.method} ${r.url}`).join(' | ') || `0 external of ${requests.length} requests`);
    assert('Network forensics · zero non-GET or photo-upload requests',
      nonGetRequests.length === 0 && photoRequests.length === 0,
      `nonGET=${nonGetRequests.length} photo=${photoRequests.length}`);

    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.locator('.session-bar').waitFor({ state: 'visible', timeout: 15_000 });
    await page.waitForTimeout(500);
    const reloadState = await page.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const request = indexedDB.open('albasar_master_db');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      });
      let rows = [];
      if (db) {
        rows = await new Promise((resolve) => {
          const request = db.transaction('records', 'readonly').objectStore('records').getAll();
          request.onsuccess = () => resolve(request.result || []);
          request.onerror = () => resolve([]);
        });
        db.close();
      }
      const draftKeys = Object.keys(localStorage).filter((key) => key.startsWith('albasar_active_draft_'));
      return {
        offline: navigator.onLine === false,
        authGateVisible: Boolean(document.querySelector('.auth-dialog')),
        recordIds: rows.map((row) => row.Child_ID),
        draftKeys,
      };
    });
    assert('Offline reload · profile restores session without auth gate',
      reloadState.offline && reloadState.authGateVisible === false);
    assert('Offline reload · both records remain in IndexedDB',
      reloadState.recordIds.includes(child1) && reloadState.recordIds.includes(child2),
      reloadState.recordIds.join(','));
    assert('Offline reload · draft stays cleared', reloadState.draftKeys.length === 0);

    assert('Scenario 1 · zero page errors during workflow', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
    assert('Scenario 1 · zero console errors during workflow', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  } catch (error) {
    record('Scenario 1 · completes without an unexpected crash', false, String(error && error.stack ? error.stack : error));
  } finally {
    await context.close();
  }
}

/* ------------------------------------------------------------------ *
 * Scenario 2: Camera failure — calm Arabic + native fallback          *
 * ------------------------------------------------------------------ */
async function runCameraFailureScenario(browser, baseUrl) {
  console.log('\n──── Scenario 2: Camera getUM failure — calm Arabic + native fallback ────');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'ar-IQ',
    permissions: ['camera'],
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  });
  await context.addInitScript(() => {
    window.__gumCalls = 0;
    const failGetUserMedia = () => {
      window.__gumCalls += 1;
      return Promise.reject(new DOMException('Could not start video source', 'NotReadableError'));
    };
    try {
      if (navigator.mediaDevices) {
        navigator.mediaDevices.getUserMedia = failGetUserMedia;
      }
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: failGetUserMedia },
      });
    } catch {
      // If mediaDevices is locked down, the hook's own isCameraAvailable path
      // still renders a calm Arabic message — assert DOM output either way.
    }
  });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (/DevTools|favicon/i.test(text)) return;
    consoleErrors.push(text);
  });

  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await escapeLocalGate(page);
    await registerFirstChild(page, { consentPhoto: 1 });
    await collapseSessionPanel(page);
    await completePaperStation(page);
    await clickVisibleButton(page, 'متابعة إلى فحص البصر', 'startsWith');
    await page.locator('.who-eyes-step2').waitFor({ state: 'visible', timeout: 20_000 });
    await completeAcuityStation(page, 'Camera-failure Step 2');
    await waitForBiometryStep(page);

    const captureInputInfo = await page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('.capture-actions input[type="file"]'));
      return {
        count: inputs.length,
        captures: inputs.map((input) => input.getAttribute('capture') || ''),
        accepts: inputs.map((input) => input.getAttribute('accept') || ''),
      };
    });
    assert('Camera failure · native phone-camera input exists with capture="environment"',
      captureInputInfo.count === 2 && captureInputInfo.captures[0] === 'environment'
        && captureInputInfo.accepts[0].startsWith('image/'),
      JSON.stringify(captureInputInfo));

    await page.locator('.capture-actions button[aria-label="فتح الكاميرا"]').click();
    await page.locator('.capture-error-text').waitFor({ state: 'visible', timeout: 10000 });
    const errorState = await page.evaluate(() => {
      const errorNode = document.querySelector('.capture-error-text');
      const actions = Array.from(document.querySelectorAll('.capture-error-actions button'))
        .map((button) => button.getAttribute('aria-label') || (button.textContent || '').trim());
      return {
        errorText: (errorNode?.innerText || '').trim(),
        layoutText: (document.querySelector('.ocular-layout')?.innerText || ''),
        actions,
        gumCalls: window.__gumCalls || 0,
      };
    });
    assert('Camera failure · retries all 4 constraint tiers through the fallback ladder',
      errorState.gumCalls >= 4, `getUserMedia calls=${errorState.gumCalls}`);
    assert('Camera failure · renders a calm Arabic message',
      /[\u0600-\u06FF]/.test(errorState.errorText) && errorState.errorText.length > 0,
      errorState.errorText);
    assert('Camera failure · zero raw English DOMException strings in UI',
      !/Could not start video source|NotReadableError|Server could not run|DOMException|getUserMedia|NotFoundError|OverconstrainedError/i
        .test(errorState.layoutText + ' ' + errorState.errorText),
      errorState.errorText);
    assert('Camera failure · error card offers retry + native phone-camera fallback',
      errorState.actions.some((label) => label.includes('إعادة المحاولة'))
        && errorState.actions.some((label) => label.includes('كاميرا الهاتف')),
      errorState.actions.join(' | '));

    await checkOverflowAtWidths(page, 'Step 3 camera error');

    const beforeRetry = errorState.gumCalls;
    await page.locator('.capture-error-actions button[aria-label="إعادة المحاولة"]').click();
    await page.waitForFunction((before) => (window.__gumCalls || 0) >= before + 4, beforeRetry, { timeout: 6000 });
    await page.locator('.capture-error-text').waitFor({ state: 'visible', timeout: 6000 });
    const retryState = await page.evaluate(() => ({
      errorText: (document.querySelector('.capture-error-text')?.innerText || '').trim(),
      gumCalls: window.__gumCalls || 0,
    }));
    assert('Camera failure · retry button re-runs the ladder and shows calm Arabic again',
      retryState.gumCalls >= beforeRetry + 4 && /[\u0600-\u06FF]/.test(retryState.errorText),
      `calls=${retryState.gumCalls} text=${retryState.errorText}`);

    // Tap "كاميرا الهاتف" in the error card → native file chooser opens.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const fileChooserPromise = page.waitForEvent('filechooser', { timeout: 6000 });
    await page.locator('.capture-error-actions button[aria-label="كاميرا الهاتف"]').click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(photoPath);
    await page.waitForFunction(() => document.body.innerText.includes('أكمل MRD₁'), undefined, { timeout: 25000 });
    assert('Camera failure · native phone-camera fallback processes the captured photo', true);

    assert('Camera failure · zero page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
    assert('Camera failure · zero console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  } catch (error) {
    record('Scenario 2 (camera failure) · completes without an unexpected crash', false, String(error && error.stack ? error.stack : error));
  } finally {
    await context.close();
  }
}

/* ------------------------------------------------------------------ *
 * Main                                                                *
 * ------------------------------------------------------------------ */
console.log('='.repeat(72));
console.log('Al-Basar AI v6.4 — Gate 2 Release E2E Verification (Playwright)');
console.log('='.repeat(72));

const distIndex = join(PROJECT_ROOT, 'dist', 'index.html');
try {
  readFileSync(distIndex, 'utf8');
  assert('dist/index.html exists (production build present)', true);
} catch {
  assert('dist/index.html exists (production build present)', false, 'run npm run build first');
}

let server = null;
let browser = null;
try {
  if (allPassed) {
    server = await preview({
      root: PROJECT_ROOT,
      logLevel: 'silent',
      preview: { host: '127.0.0.1', port: 4188, strictPort: false, open: false },
    });
    const address = server.httpServer.address();
    const port = typeof address === 'object' && address ? address.port : 4188;
    const baseUrl = `http://127.0.0.1:${port}/`;
    console.log(`Preview server: ${baseUrl}`);
    browser = await chromium.launch({
      headless: true,
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    });
    await runOfflineMainScenario(browser, baseUrl);
    await runCameraFailureScenario(browser, baseUrl);
  }
} catch (error) {
  record('E2E harness completes without an unexpected crash', false, String(error && error.stack ? error.stack : error));
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) await Promise.resolve(server.close()).catch(() => {});
}

console.log('\n' + '='.repeat(72));
console.log('E2E SUMMARY');
console.log('='.repeat(72));
const passed = results.filter((item) => item.pass).length;
const failed = results.length - passed;
for (const item of results) {
  console.log(`${item.pass ? '✅ PASS' : '❌ FAIL'}: ${item.name}${item.detail ? ` — ${item.detail}` : ''}`);
}
console.log('='.repeat(72));
console.log(`TOTAL: ${results.length} checks · PASS ${passed} · FAIL ${failed}`);
if (allPassed) {
  console.log('✅ All Gate 2 v6.4 E2E checks passed!');
  process.exit(0);
}
console.log('❌ Some Gate 2 v6.4 E2E checks failed.');
process.exit(1);
