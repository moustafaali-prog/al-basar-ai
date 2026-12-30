# Al-Basar AI v6.4 — Gate 2 Release Verification Report

**Report path:** `docs/GATE2_VERIFICATION_REPORT_v6.4.md`
**Phase:** Phase 6 — Gate 2 final release verification
**Date executed:** 2026-12-29
**Repository HEAD at verification:** `576cc0c23729369aacd476b5b077fef765c172f8`
**Application version constants:** `APP_BUILD_VERSION = 'v6.4'`, `CV_ENGINE_VERSION = 'ocularImageAnalysis-v6.4-classical'`

---

## 1. Final verdict

| Gate | Command | Actual result |
|---|---|---|
| TypeScript static check | `npm run lint` | **PASS** — exit 0, no TypeScript errors |
| Production build | `npm run build` | **PASS** — exit 0, clean `dist/` bundle with `sw.js`, `manifest.json`, `manifest.webmanifest` |
| Unit proposition suite | `npm run test:unit` | **PASS** — exit 0, `✅ All unit tests passed!` |
| Legacy release verification | `npm run verify` | **PASS** — exit 0, `✅ All verification checks passed!` |
| v6.4 static + fixtures verification | `npm run verify:v64` | **PASS** — exit 0, `ALL 40 v6.4 STATIC RELEASE CHECKS PASSED` |
| Real Playwright E2E | `npm run test:e2e` | **PASS** — exit 0, `TOTAL: 148 checks · PASS 148 · FAIL 0` |

**Gate 2 status:** **COMPLETE ✅** — all required automated release checks were actually executed on this machine against the production `dist/` build. No assumed or simulated success was recorded.

---

## 2. Verification environment

Literal command:

```powershell
node --version; npm --version; npx playwright --version; git rev-parse HEAD; git tag --list
```

Literal output:

```text
v24.20.0
11.19.0
Version 1.65.1
576cc0c23729369aacd476b5b077fef765c172f8
```

The final `git tag --list` produced no tag names.

Playwright E2E was executed with the installed Playwright `1.65.1` package and launched Chromium in headless mode with fake media-stream flags:

```text
--use-fake-device-for-media-stream
--use-fake-ui-for-media-stream
```

The E2E harness started a real Vite preview server on `http://127.0.0.1:4188/` and served the production `dist/` bundle.

---

## 3. Literal command outputs

### 3.1 `npm run lint`

```text
> react-example@0.0.0 lint
> tsc --noEmit
```

The command completed with exit code 0 and emitted no TypeScript diagnostics.

### 3.2 `npm run build`

```text
> react-example@0.0.0 build
> vite build

vite v8.3.6 building client environment for production...
transforming...
✓ 1651 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                            2.28 kB │ gzip:  0.90 kB
dist/assets/jetbrains-mono-latin-ext-DIC32ArD.woff2       11.62 kB
dist/manifest.json                                        11.91 kB │ gzip:  1.51 kB
dist/assets/cairo-latin-ext-at8nfxId.woff2                30.89 kB
dist/assets/jetbrains-mono-latin-6fWv1k7M.woff2           31.43 kB
dist/assets/cairo-arabic-CJWMIGCx.woff2                   30.89 kB
dist/assets/cairo-latin-PfPtmrPZ.woff2                    32.82 kB
dist/assets/index-DCcLtIng.css                           167.26 kB │ gzip: 30.27 kB
dist/assets/rolldown-runtime-XKyaHtl9.js                   0.72 kB │ gzip:  0.42 kB
dist/assets/imageCompress-XDd2upF1.js                      0.89 kB │ gzip:  0.48 kB
dist/assets/supabaseAuth-RYpxjHo_.js                       2.64 kB │ gzip:  1.19 kB
dist/assets/WashoutTimer-DmNhcUVv.js                       3.53 kB │ gzip:  1.48 kB
dist/assets/CloudSettingsPanel-b3GYxcSH.js                 3.94 kB │ gzip:  1.62 kB
dist/assets/handoffToken-BA8lACeY.js                       4.29 kB │ gzip:  2.14 kB
dist/assets/ExaminerRecordsPanel-BgKPurZs.js               6.82 kB │ gzip:  2.38 kB
dist/assets/StudentHandoffQrModal-BfWp2oaK.js              8.72 kB │ gzip:  3.46 kB
dist/assets/MethodologyAndGoldStandardModal-C5RTnHYQ.js    8.72 kB │ gzip:  3.45 kB
dist/assets/CDSSAndEmpathySimulator-Dhogz4mK.js            8.15 kB │ gzip:  3.44 kB
dist/assets/CalibrationModule-DoNJBXSq.js                  10.07 kB │ gzip:  4.09 kB
dist/assets/QRScannerModal-D3zKr1v5.js                     10.15 kB │ gzip:  4.15 kB
dist/assets/NurseSUSScale-DBXLh_wF.js                      13.24 kB │ gzip:  4.91 kB
dist/assets/AdaptiveAcuityStation-C6n9BbNw.js              14.27 kB │ gzip:  4.77 kB
dist/assets/CloudAuthModal-CmZ5dtlg.js                     16.05 kB │ gzip:  4.96 kB
dist/assets/ocularImageAnalysis-yttSq4xy.js                18.89 kB │ gzip:  7.91 kB
dist/assets/RegistrationAndPaperStation-B2xvsmNg.js        20.59 kB │ gzip:  5.54 kB
dist/assets/acuityMath-8k6cYydv.js                         20.77 kB │ gzip:  7.03 kB
dist/assets/supabaseClient-CiLHm6Q_.js                     21.89 kB │ gzip:  7.25 kB
dist/assets/icons-SwpilDSp.js                              27.98 kB │ gzip:  9.84 kB
dist/assets/AdminDashboard-CzQ3-e6_.js                     38.87 kB │ gzip: 12.37 kB
dist/assets/PHCCVerificationPage-BieeH_j1.js               39.21 kB │ gzip:  9.58 kB
dist/assets/OcularBiometryStation-BGR6gqwT.js              44.76 kB │ gzip: 13.71 kB
dist/assets/MasterDatabaseAndStatistics-CXPJkDBA.js        63.75 kB │ gzip: 15.93 kB
dist/assets/InteractiveStudentTrainingModal-BOzOcL0r.js    77.88 kB │ gzip: 19.72 kB
dist/assets/index-DHghgNag.js                              89.57 kB │ gzip: 28.71 kB
dist/assets/qr-vendor-CDyTT7Ur.js                         129.97 kB │ gzip: 34.44 kB
dist/assets/react-vendor-nMd71LVz.js                      210.90 kB │ gzip: 65.85 kB
dist/assets/supabase-DxFOITRO.js                          216.00 kB │ gzip: 55.68 kB

✓ built in 739ms
```

### 3.3 `npm run test:unit`

The command executed the full legacy + Phase 1–6 + Gate 2 fixture proposition suite. Its literal final output was:

```text
=== Gate 2 fixtures: fixed-value biostatistics ===
✓ 2x2 sensitivity = 44/50 = 0.88
✓ 2x2 specificity = 41/50 = 0.82
✓ 2x2 PPV = 44/53
✓ 2x2 NPV = 41/47
✓ 2x2 accuracy = 85/100 = 0.85
✓ 2x2 LR+ = 0.88 / 0.18
✓ 2x2 LR- = 0.12 / 0.82
✓ Clopper-Pearson 95% CI for 88/100 matches [0.7998, 0.9364] ±0.0005
✓ Clopper-Pearson 95% CI for 0/20 = [0, 0.1684]
✓ Clopper-Pearson 95% CI for 20/20 = [0.8316, 1]
✓ Cohen's kappa fixture = 0.70 (po 0.85, pe 0.50)
✓ McNemar exact p for (b=10, c=2) = 158/4096
✓ McNemar Edwards p for (b=30, c=20) = 0.203092
✓ ICC(3,1) fixture = 1.000 for identical pairs
✓ ICC(3,1) fixture = 40/43 for a +1 shift
✓ ICC excludes SysMis (null) rows
✓ Bland-Altman fixture diff 0.1/0.2/0.3 => bias 0.2, LoA [0.004, 0.396]
✓ ROC AUC fixture = 1.000 for perfect separation
✓ ROC AUC fixture = 5/6 for overlapping scores
✓ ROC AUC fixture = 0.5 for a tied pair

✅ All unit tests passed!
```

### 3.4 `npm run verify`

The command re-ran TypeScript, production build, and the full unit proposition suite, then checked release artifacts. Its literal final summary was:

```text
============================================================
VERIFICATION SUMMARY
============================================================
✅ PASS: TypeScript lint (tsc --noEmit)
✅ PASS: Production build (vite build)
✅ PASS: dist/index.html exists
✅ PASS: dist/manifest.json exists
✅ PASS: dist/manifest.webmanifest exists
✅ PASS: dist/sw.js exists
✅ PASS: dist/screenshots has 22 files
✅ PASS: SW cache albasar-v64
✅ PASS: SW cross-origin pass-through
✅ PASS: SW has SKIP_WAITING listener
✅ PASS: Unit proposition tests
✅ PASS: .gitignore has tmp-*
✅ PASS: .gitignore has .env.local
✅ PASS: public/screenshots directory exists
✅ PASS: root screenshots/ was deleted

============================================================
✅ All verification checks passed!
```

### 3.5 `npm run verify:v64`

```text
> react-example@0.0.0 verify:v64
> npx tsx scripts/verify-v64-release.ts


== 1. Static source invariants ==
  [PASS] WHO 6/12 cutoff is strictly > 0.30
  [PASS] Urgent tier is >= 0.80 LogMAR
  [PASS] IOD flag is >= 0.20 LogMAR
  [PASS] Strabismus cutoff is 1.0 mm
  [PASS] Ptosis cutoff is MRD1 < 2.5 mm
  [PASS] Asthenopia review flag is >= 3/5
  [PASS] WHO untestable code is 88
  [PASS] Sample frame is BAB-001..540
  [PASS] Permuted-block sizes are [4, 6]
  [PASS] public/sw.js caches under albasar-v64
  [PASS] public/sw.js supports SKIP_WAITING updates
  [PASS] public/sw.js passes cross-origin requests through
  [PASS] public/sw.js precaches Vite lazy chunks via manifest.json
  [PASS] public/guide.html free of legacy/48h/mixed-language text
  [PASS] guide.template.html free of legacy/48h/mixed-language text
  [PASS] public/guide.html is the rebuilt v6.4 guide
  [PASS] Supabase schema removes the screening-photos bucket and photo policies
  [PASS] Supabase schema NULL-locks eye_photo_url
  [PASS] PHCC page carries the always-on blinding banner
  [PASS] PHCC page never reads/displays Station B/C score fields
  [PASS] No hardcoded supervisor PIN literal 2026
  [PASS] App wires the four Phase-5 hooks
  [PASS] App renders the 120 s washout transition card

== 2. TypeScript (tsc --noEmit) ==
  [PASS] tsc --noEmit exits with 0 errors — exit=0

== 3. Production build (vite build) ==
  [PASS] vite build succeeds — exit=0

== 4. Built dist/ artifacts ==
  [PASS] dist/index.html exists
  [PASS] dist/sw.js exists
  [PASS] dist/manifest.json exists
  [PASS] dist/manifest.webmanifest exists
  [PASS] dist/guide.html exists
  [PASS] dist/sw.js uses the albasar-v64 cache
  [PASS] dist/sw.js has SKIP_WAITING listener
  [PASS] dist/sw.js passes cross-origin requests through
  [PASS] dist/sw.js deletes stale caches on activate
  [PASS] dist/manifest.json lists built lazy chunks — 34 entries
  [PASS] every dist/manifest.json chunk exists on disk
  [PASS] dist/manifest.webmanifest is Arabic RTL
  [PASS] dist/manifest.webmanifest icons exist in dist

== 5. Gate 2 fixed-value fixtures (unit-v64-fixtures.ts) ==
  [PASS] scripts/unit-v64-fixtures.ts passes — V6.4 fixtures summary: 61/61 passed

== 6. Full unit proposition suite (test:unit) ==
  [PASS] scripts/.unit-probe.ts passes (legacy + Phases 1–6) — exit=0

================================================================
GATE 2 STATIC VERIFICATION SUMMARY
================================================================
PASS: WHO 6/12 cutoff is strictly > 0.30
PASS: Urgent tier is >= 0.80 LogMAR
PASS: IOD flag is >= 0.20 LogMAR
PASS: Strabismus cutoff is 1.0 mm
PASS: Ptosis cutoff is MRD1 < 2.5 mm
PASS: Asthenopia review flag is >= 3/5
PASS: WHO untestable code is 88
PASS: Sample frame is BAB-001..540
PASS: Permuted-block sizes are [4, 6]
PASS: public/sw.js caches under albasar-v64
PASS: public/sw.js supports SKIP_WAITING updates
PASS: public/sw.js passes cross-origin requests through
PASS: public/sw.js precaches Vite lazy chunks via manifest.json
PASS: public/guide.html free of legacy/48h/mixed-language text
PASS: guide.template.html free of legacy/48h/mixed-language text
PASS: public/guide.html is the rebuilt v6.4 guide
PASS: Supabase schema removes the screening-photos bucket and photo policies
PASS: Supabase schema NULL-locks eye_photo_url
PASS: PHCC page carries the always-on blinding banner
PASS: PHCC page never reads/displays Station B/C score fields
PASS: No hardcoded supervisor PIN literal 2026
PASS: App wires the four Phase-5 hooks
PASS: App renders the 120 s washout transition card
PASS: tsc --noEmit exits with 0 errors — exit=0
PASS: vite build succeeds — exit=0
PASS: dist/index.html exists
PASS: dist/sw.js exists
PASS: dist/manifest.json exists
PASS: dist/manifest.webmanifest exists
PASS: dist/guide.html exists
PASS: dist/sw.js uses the albasar-v64 cache
PASS: dist/sw.js has SKIP_WAITING listener
PASS: dist/sw.js passes cross-origin requests through
PASS: dist/sw.js deletes stale caches on activate
PASS: dist/manifest.json lists built lazy chunks — 34 entries
PASS: every dist/manifest.json chunk exists on disk
PASS: dist/manifest.webmanifest is Arabic RTL
PASS: dist/manifest.webmanifest icons exist in dist
PASS: scripts/unit-v64-fixtures.ts passes — V6.4 fixtures summary: 61/61 passed
PASS: scripts/.unit-probe.ts passes (legacy + Phases 1–6) — exit=0
================================================================
ALL 40 v6.4 STATIC RELEASE CHECKS PASSED
```

### 3.6 `npm run test:e2e`

The real Playwright run executed two scenarios:

1. **Airplane-mode full workflow**: service worker activation, offline reload, offline local examiner identity, two complete 4-step exams (`Consent_Flash_Photo = 1` and `Consent_Flash_Photo = 0`), Step 3 live preview, upload path, PHCC blinding, 79-column CSV export, storage/network forensics, and offline reload persistence.
2. **Camera failure workflow**: forced `getUserMedia` rejection with `DOMException('Could not start video source', 'NotReadableError')`, 4-tier constraint ladder retry, calm Arabic error UI, zero raw English DOMException text, retry, and native phone-camera fallback file chooser.

Literal final summary:

```text
========================================================================
E2E SUMMARY
========================================================================
✅ PASS: dist/index.html exists (production build present)
✅ PASS: SW · service worker active and controlling the page
✅ PASS: SW · albasar-v64 cache is pre-populated with the full app shell — keys=albasar-v64 entries=42
✅ PASS: Airplane Mode · offline shell reload works with navigator.onLine=false — navigator.onLine=false
✅ PASS: Airplane Mode · no unhandled crash while loading offline shell
✅ PASS: Offline local session · examiner profile + device ID stored locally
✅ PASS: Step 1 · no Child_Name input is rendered — fields=0
✅ PASS: Step 1 · session bar + both consent controls are present
✅ PASS: Consent toggle reflects consent=1
✅ PASS: Step 1 · generated participant code follows BAB-xxx-NNN — BAB-ZNA-001
✅ PASS: Step 1 registration · active draft carries no Child_Name and no photo — albasar_active_draft_v2
✅ PASS: Step 1 registration · 0 px horizontal overflow @ 360px — overflow=0px (scrollWidth=360, client=360)
✅ PASS: Step 1 registration · 0 px horizontal overflow @ 390px — overflow=0px (scrollWidth=390, client=390)
✅ PASS: Step 1 registration · 0 px horizontal overflow @ 412px — overflow=0px (scrollWidth=412, client=412)
✅ PASS: Step 1 registration · 0 px horizontal overflow @ 768px — overflow=0px (scrollWidth=768, client=768)
✅ PASS: Step 1 registration · 0 px horizontal overflow @ 1440px — overflow=0px (scrollWidth=1440, client=1440)
✅ PASS: Step 1 · session panel collapses cleanly
✅ PASS: Step 1 · paper 6m timer advances and records 6/6 both eyes — 0.5s
✅ PASS: Step 2 acuity cockpit · 0 px horizontal overflow @ 360px — overflow=0px (scrollWidth=360, client=360)
✅ PASS: Step 2 acuity cockpit · 0 px horizontal overflow @ 390px — overflow=0px (scrollWidth=390, client=390)
✅ PASS: Step 2 acuity cockpit · 0 px horizontal overflow @ 412px — overflow=0px (scrollWidth=412, client=412)
✅ PASS: Step 2 acuity cockpit · 0 px horizontal overflow @ 768px — overflow=0px (scrollWidth=768, client=768)
✅ PASS: Step 2 acuity cockpit · 0 px horizontal overflow @ 1440px — overflow=0px (scrollWidth=1440, client=1440)
✅ PASS: Step 2 acuity · active draft carries no Child_Name and no photo — albasar_active_draft_v2
✅ PASS: Step 2 HOTV · mandatory OD→OS cover switch is shown — ODمغطاةOSمفتوحةانتقل إلى العين اليسرى (OS)غطِّ العين اليمنى (OD) واكشف العين اليسرى (OS) قبل بدء الفحص.OD: 6/6ابدأ الفحص
✅ PASS: Step 2 HOTV · digital acuity completes both eyes
✅ PASS: Step 3 consent=1 · camera card rendered (no no-photo card) — noPhoto=0 camera=1
✅ PASS: Step 3 · live start / phone fallback / upload controls exist before capture
✅ PASS: Step 3 live preview · live preview state 1 renders the calm top bar
✅ PASS: Step 3 live preview · top bar shows exactly 3 indicators (lighting/stability/flash) — إضاءة جيدة | ثبّت الكاميرا | الفلاش تلقائي
✅ PASS: Step 3 live preview · live preview renders clean oval eye-guide SVG + 0.8–1.0 م hint — ضع العينين داخل الإطار · المسافة 0.8–1.0 م
✅ PASS: Step 3 live preview · live dock exposes close / shutter / switch / native fallback — إغلاق الكاميرا | تبديل الكاميرا بين الخلفية والأمامية | التقاط الصورة | كاميرا الهاتف
✅ PASS: Step 3 live preview · live dock touch targets are ≥44px — 48×48, 48×48, 62×62, 48×48
✅ PASS: Step 3 live preview · duplicate open-camera button is hidden while live — visible=0
✅ PASS: Step 3 live preview · live camera renders a real video track
✅ PASS: Step 3 live preview · stability monitor does not auto-capture — live=true preview=false review=false
✅ PASS: Step 3 live preview · 0 px horizontal overflow @ 360px — overflow=0px (scrollWidth=360, client=360)
✅ PASS: Step 3 live preview · 0 px horizontal overflow @ 390px — overflow=0px (scrollWidth=390, client=390)
✅ PASS: Step 3 live preview · 0 px horizontal overflow @ 412px — overflow=0px (scrollWidth=412, client=412)
✅ PASS: Step 3 live preview · 0 px horizontal overflow @ 768px — overflow=0px (scrollWidth=768, client=768)
✅ PASS: Step 3 live preview · 0 px horizontal overflow @ 1440px — overflow=0px (scrollWidth=1440, client=1440)
✅ PASS: Step 3 live preview · closing camera releases the MediaStream (srcObject=null)
✅ PASS: Step 3 upload · Step 3 exposes two hidden file inputs — count=2
✅ PASS: Step 3 upload · native phone-camera input uses capture="environment" — capture=environment
✅ PASS: Step 3 upload · uploaded photo asks for the missing MRD₁ and never shows a false green — prompt=true quick=true falseGreen=false
✅ PASS: Step 3 upload · MRD₁ quick chip completes both ocular measurements — 0.64 mm | 4.0 mm
✅ PASS: Step 3 upload · post-capture review bar exposes accept / manual edit / retake — اعتماد القياس التلقائي | تعديل يدوي للنقاط | إعادة الالتقاط
✅ PASS: Step 3 after photo analysis · active draft carries no Child_Name and no photo — albasar_active_draft_v2
✅ PASS: Step 3 mid-exam · no eye photo database/store exists (RAM-only photos) — dbs=albasar_master_db,albasar_sync_outbox_db stores=albasar_master_db/records,albasar_sync_outbox_db/outbox
✅ PASS: Step 3 mid-exam · zero eye-photo payloads in localStorage/sessionStorage/IndexedDB — none
✅ PASS: Step 3 mid-exam · no Child_Name inside active draft or records mirror — draft=none mirrorName=false
✅ PASS: Step 3 mid-exam · records mirror has no Eye_Photo_URL
✅ PASS: Step 3 · photo exists only in transient RAM (no photo persistence mid-exam)
✅ PASS: Step 3 photo review · 0 px horizontal overflow @ 360px — overflow=0px (scrollWidth=360, client=360)
✅ PASS: Step 3 photo review · 0 px horizontal overflow @ 390px — overflow=0px (scrollWidth=390, client=390)
✅ PASS: Step 3 photo review · 0 px horizontal overflow @ 412px — overflow=0px (scrollWidth=412, client=412)
✅ PASS: Step 3 photo review · 0 px horizontal overflow @ 768px — overflow=0px (scrollWidth=768, client=768)
✅ PASS: Step 3 photo review · 0 px horizontal overflow @ 1440px — overflow=0px (scrollWidth=1440, client=1440)
✅ PASS: Step 3 consent=1 · Step 3 Next is enabled after its required measurements — found=true disabled=false visible=1
✅ PASS: Step 4 clinical result · 0 px horizontal overflow @ 360px — overflow=0px (scrollWidth=360, client=360)
✅ PASS: Step 4 clinical result · 0 px horizontal overflow @ 390px — overflow=0px (scrollWidth=390, client=390)
✅ PASS: Step 4 clinical result · 0 px horizontal overflow @ 412px — overflow=0px (scrollWidth=412, client=412)
✅ PASS: Step 4 clinical result · 0 px horizontal overflow @ 768px — overflow=0px (scrollWidth=768, client=768)
✅ PASS: Step 4 clinical result · 0 px horizontal overflow @ 1440px — overflow=0px (scrollWidth=1440, client=1440)
✅ PASS: Step 4 · consent=1 record persists in IndexedDB — Child_ID=BAB-ZNA-001
✅ PASS: Record consent=1 · Child_Name and photo URL are absent — name=undefined photoUrl=undefined
✅ PASS: Record consent=1 · measured classical-CV fields are numeric — Hirschberg=0.64 Prism=10 Delta=10 MRD1=4
✅ PASS: Record consent=1 · CV capture method/flag columns carry measured values — Consent=1 method=3 strab=0 ptosis=0
✅ PASS: Record consent=1 · Station B/C results are persisted independently — paperOD=6/6 smartOD=6/6 smartOS=6/6
✅ PASS: Step 4 commit · active draft is cleared — 0 draft keys
✅ PASS: PHCC consent=1 · PHCC banner states clinical blinding is always enforced
✅ PASS: PHCC consent=1 · PHCC detail renders the blinded PVA/UVA marker
✅ PASS: PHCC consent=1 · PHCC never renders Station B/C field names or raw scores — 0 forbidden tokens
✅ PASS: PHCC consent=1 · PHCC does not display stored Station B/C Snellen values — checked=6/6
✅ PASS: PHCC consent=1 · PHCC inputs are not prefilled with Station C LogMAR — Smart_LogMAR_OD=0
✅ PASS: PHCC consent=1 · PHCC detail · 0 px horizontal overflow @ 360px — overflow=0px (scrollWidth=360, client=360)
✅ PASS: PHCC consent=1 · PHCC detail · 0 px horizontal overflow @ 390px — overflow=0px (scrollWidth=390, client=390)
✅ PASS: PHCC consent=1 · PHCC detail · 0 px horizontal overflow @ 412px — overflow=0px (scrollWidth=412, client=412)
✅ PASS: PHCC consent=1 · PHCC detail · 0 px horizontal overflow @ 768px — overflow=0px (scrollWidth=768, client=768)
✅ PASS: PHCC consent=1 · PHCC detail · 0 px horizontal overflow @ 1440px — overflow=0px (scrollWidth=1440, client=1440)
✅ PASS: Consent toggle reflects consent=0
✅ PASS: Step 1 (second child) · new participant code generated
✅ PASS: Step 1 consent=0 · active draft carries no Child_Name and no photo — albasar_active_draft_v2
✅ PASS: Step 2 HOTV consent=0 · mandatory OD→OS cover switch is shown — ODمغطاةOSمفتوحةانتقل إلى العين اليسرى (OS)غطِّ العين اليمنى (OD) واكشف العين اليسرى (OS) قبل بدء الفحص.OD: 6/6ابدأ الفحص
✅ PASS: Step 2 HOTV consent=0 · DIGITAL_FIRST returns to Step 1 after smart completion
✅ PASS: Step 2 HOTV consent=0 · digital acuity completes both eyes
✅ PASS: Step 3 consent=0 · renders only the no-photo card — noPhoto=1 camera=0
✅ PASS: Step 3 consent=0 · camera UI is completely hidden — videos=0 actions=0 fileInputs=0 phoneBtns=0
✅ PASS: Step 3 consent=0 · no ocular reading boxes rendered — boxes=0
✅ PASS: Step 3 consent=0 · external eye gate available — gates=1
✅ PASS: Step 3 consent=0 · 0 px horizontal overflow @ 360px — overflow=0px (scrollWidth=360, client=360)
✅ PASS: Step 3 consent=0 · 0 px horizontal overflow @ 390px — overflow=0px (scrollWidth=390, client=390)
✅ PASS: Step 3 consent=0 · 0 px horizontal overflow @ 412px — overflow=0px (scrollWidth=412, client=412)
✅ PASS: Step 3 consent=0 · 0 px horizontal overflow @ 768px — overflow=0px (scrollWidth=768, client=768)
✅ PASS: Step 3 consent=0 · 0 px horizontal overflow @ 1440px — overflow=0px (scrollWidth=1440, client=1440)
✅ PASS: Step 3 consent=0 · Step 3 Next is enabled after its required measurements — found=true disabled=false visible=1
✅ PASS: Step 4 · consent=0 record persists in IndexedDB — Child_ID=BAB-ZNA-002
✅ PASS: Record consent=0 · all measured CV fields are null — Hirschberg_Asym_mm=null Hirschberg_Prism_Diopters=null Hirschberg_Nasal_Asym_mm=null Hirschberg_Prism_Delta=null MRD1_Min_mm=null
✅ PASS: Record consent=0 · CV method/flags/triage carry 0 sentinel — consent=0 method=0 strab=0 ptosis=0 triage=0 quality=0
✅ PASS: Record consent=0 · external-eye screening still persisted — ext=0,0,0,0
✅ PASS: Record consent=0 · Child_Name and photo URL are absent
✅ PASS: Step 4 commit (consent=0) · active draft is cleared
✅ PASS: CSV export · filename follows AlBasar_MyRecords_<date>.csv — AlBasar_MyRecords_2026-12-29.csv
✅ PASS: CSV export · UTF-8 BOM present
✅ PASS: CSV export · raw analytical export never contains Child_Name
✅ PASS: CSV export · raw analytical export contains no photo payload
✅ PASS: CSV export · header has exactly 79 Protocol v6.4 columns — columns=79
✅ PASS: CSV export · header excludes Child_Name and Eye_Photo_URL
✅ PASS: CSV export · contains exactly the two saved records — rows=2
✅ PASS: CSV export · all rows have 79 cells — 79,79
✅ PASS: CSV export · both Child_IDs present as rows — BAB-ZNA-001=true BAB-ZNA-002=true
✅ PASS: CSV consent=1 · measured ocular columns exported as numeric values — Hirschberg_Nasal_Asym_mm=0.64 Hirschberg_Prism_Delta=10 MRD1_Min_mm=4
✅ PASS: CSV consent=1 · Consent_Flash_Photo=1 and CV_Capture_Method measured (1–3) — consent=1 method=3
✅ PASS: CSV consent=0 · Consent_Flash_Photo=0 — 0
✅ PASS: CSV consent=0 · measured ocular columns are blank SysMis — Hirschberg_Nasal_Asym_mm="" Hirschberg_Prism_Delta="" MRD1_Min_mm=""
✅ PASS: CSV consent=0 · CV_Capture_Method=0 and CV flags/triage/capture 0 sentinel — method=0 strab=0 ptosis=0 retries=0 tier=0
✅ PASS: CSV export · external-eye WHO flags remain 0 (screened healthy) — Ext_Eyelid_Crust_Pus=0 Ext_Watery_Discharge=0 Ext_Conjunctival_Redness=0 Ext_Corneal_Haziness=0
✅ PASS: CSV export · 79-column headers align with frozen schema count
✅ PASS: Final forensics · no eye photo database/store exists (RAM-only photos) — dbs=albasar_master_db,albasar_sync_outbox_db stores=albasar_master_db/records,albasar_sync_outbox_db/outbox
✅ PASS: Final forensics · zero eye-photo payloads in localStorage/sessionStorage/IndexedDB — none
✅ PASS: Final forensics · no Child_Name inside active draft or records mirror — draft=none mirrorName=false
✅ PASS: Final forensics · records mirror has no Eye_Photo_URL
✅ PASS: Final forensics · IndexedDB holds exactly the two saved records — BAB-ZNA-001,BAB-ZNA-002
✅ PASS: Final forensics · sessionStorage holds no photo payload
✅ PASS: Network forensics · zero external requests during Airplane Mode workflow — 0 external of 25 requests
✅ PASS: Network forensics · zero non-GET or photo-upload requests — nonGET=0 photo=0
✅ PASS: Offline reload · profile restores session without auth gate
✅ PASS: Offline reload · both records remain in IndexedDB — BAB-ZNA-001,BAB-ZNA-002
✅ PASS: Offline reload · draft stays cleared
✅ PASS: Scenario 1 · zero page errors during workflow
✅ PASS: Scenario 1 · zero console errors during workflow
✅ PASS: Consent toggle reflects consent=1
✅ PASS: Camera-failure Step 2 · mandatory OD→OS cover switch is shown — ODمغطاةOSمفتوحةانتقل إلى العين اليسرى (OS)غطِّ العين اليمنى (OD) واكشف العين اليسرى (OS) قبل بدء الفحص.OD: 6/6ابدأ الفحص
✅ PASS: Camera-failure Step 2 · digital acuity completes both eyes
✅ PASS: Camera failure · native phone-camera input exists with capture="environment" — {"count":2,"captures":["environment",""],"accepts":["image/*","image/*"]}
✅ PASS: Camera failure · retries all 4 constraint tiers through the fallback ladder — getUserMedia calls=4
✅ PASS: Camera failure · renders a calm Arabic message — الكاميرا مشغولة بتطبيق آخر. أغلق أي تطبيق يستخدم الكاميرا ثم أعد المحاولة.
✅ PASS: Camera failure · zero raw English DOMException strings in UI — الكاميرا مشغولة بتطبيق آخر. أغلق أي تطبيق يستخدم الكاميرا ثم أعد المحاولة.
✅ PASS: Camera failure · error card offers retry + native phone-camera fallback — إعادة المحاولة | كاميرا الهاتف
✅ PASS: Step 3 camera error · 0 px horizontal overflow @ 360px — overflow=0px (scrollWidth=360, client=360)
✅ PASS: Step 3 camera error · 0 px horizontal overflow @ 390px — overflow=0px (scrollWidth=390, client=390)
✅ PASS: Step 3 camera error · 0 px horizontal overflow @ 412px — overflow=0px (scrollWidth=412, client=412)
✅ PASS: Step 3 camera error · 0 px horizontal overflow @ 768px — overflow=0px (scrollWidth=768, client=768)
✅ PASS: Step 3 camera error · 0 px horizontal overflow @ 1440px — overflow=0px (scrollWidth=1440, client=1440)
✅ PASS: Camera failure · retry button re-runs the ladder and shows calm Arabic again — calls=8 text=الكاميرا مشغولة بتطبيق آخر. أغلق أي تطبيق يستخدم الكاميرا ثم أعد المحاولة.
✅ PASS: Camera failure · native phone-camera fallback processes the captured photo
✅ PASS: Camera failure · zero page errors
✅ PASS: Camera failure · zero console errors
========================================================================
TOTAL: 148 checks · PASS 148 · FAIL 0
✅ All Gate 2 v6.4 E2E checks passed!
```

---

## 4. Mandatory Gate 2 E2E coverage

### 4.1 Airplane Mode / offline-first

- Service worker became active and controlled the page.
- Cache `albasar-v64` contained 42 precached entries.
- `context.setOffline(true)` + reload produced `navigator.onLine = false`.
- The full 4-step exam completed offline for both consent states.
- Offline reload restored the local examiner profile without an auth gate.
- Network forensics recorded 25 requests, all same-origin GETs, zero external requests, zero non-GET requests, and zero photo uploads.

### 4.2 Step 3 live preview state 1

The live preview rendered:

- Exactly 3 calm indicators: `إضاءة جيدة`, `ثبّت الكاميرا`, `الفلاش تلقائي`.
- Oval eye-guide SVG with label: `ضع العينين داخل الإطار · المسافة 0.8–1.0 م`.
- Dock controls: `إغلاق الكاميرا`, `التقاط الصورة`, `تبديل الكاميرا بين الخلفية والأمامية`, `كاميرا الهاتف`.
- Dock touch targets: `48×48`, `48×48`, `62×62`, `48×48` (all ≥44px).
- A real live video track.
- No auto-capture from the stability monitor.
- Closing the camera released the MediaStream (`srcObject = null`).

### 4.3 IRB Option A forensics

- No `albasar_eye_photos` or `screening-photos` database/store existed.
- IndexedDB stores present: `albasar_master_db/records`, `albasar_sync_outbox_db/outbox`.
- Zero eye-photo payloads in localStorage, sessionStorage, or IndexedDB.
- Active draft `albasar_active_draft_v2` contained no `Child_Name` and no photo payload.
- Record mirror contained no `Child_Name` and no `Eye_Photo_URL`.
- The 79-column analytical CSV contained no `Child_Name` and no photo payload.

### 4.4 `Consent_Flash_Photo = 0`

- Only `.ocular-no-photo-card` rendered.
- Zero camera cards, videos, capture actions, live top bars, eye guides, file inputs, open-camera buttons, or phone-camera buttons.
- Zero ocular reading boxes.
- External-eye gate remained available.
- Stored record had all measured CV fields `null`.
- `CV_Capture_Method`, `CV_Strabismus_Flag`, `CV_Ptosis_Flag`, `Triage_Ocular_Flag`, and `AI_Quality_Flag` carried the `0` sentinel.
- CSV exported `Consent_Flash_Photo=0`, blank SysMis measured ocular columns, and `CV_Capture_Method=0`.

### 4.5 PHCC blinding

- Banner: `التعمية السريرية مفعّلة دائماً لكل الأدوار`.
- Detail marker: `معمّى عن نتائج المدرسة`.
- Zero forbidden Station B/C field names or raw scores in rendered text, input values, ARIA labels, or buttons.
- Stored Station B/C Snellen values were not displayed.
- PHCC inputs were not prefilled with Station C LogMAR.

### 4.6 Camera failure fallback

Forced `getUserMedia` rejection used:

```text
DOMException('Could not start video source', 'NotReadableError')
```

Observed UI:

```text
الكاميرا مشغولة بتطبيق آخر. أغلق أي تطبيق يستخدم الكاميرا ثم أعد المحاولة.
```

- The 4-tier constraint ladder made 4 `getUserMedia` attempts.
- Retry made 4 more attempts.
- Zero raw English DOMException strings appeared in the UI.
- Error card offered `إعادة المحاولة` and `كاميرا الهاتف`.
- Native phone-camera fallback opened a file chooser and processed the captured photo.

### 4.7 Horizontal overflow

Zero horizontal overflow was measured at:

```text
360px, 390px, 412px, 768px, 1440px
```

across Step 1 registration, Step 2 acuity cockpit, Step 3 live preview, Step 3 photo review, Step 4 result, PHCC detail, Step 3 consent=0, and Step 3 camera error.

---

## 5. Phase 6 implementation notes

Files created or modified for Gate 2:

- `scripts/verify-v64-release.ts` — static v6.4 invariants, build, dist artifacts, fixtures, and full unit suite.
- `scripts/unit-v64-fixtures.ts` — 61 fixed-value clinical/math/export fixtures.
- `scripts/e2e-v64-release.mjs` — real Playwright Gate 2 E2E harness.
- `package.json` — split `verify:v64` (fast static CI) and `test:e2e` (real browser E2E).
- `src/components/OcularBiometryStation.tsx` — Step 3 live preview oval eye guide, 3-indicator calm top bar, capture dock, Arabic error actions, consent=0 no-photo path.
- `src/index.css` — appended live-guide/capture styles only; no unrelated pruning.
- `src/App.tsx` — draft clear wiring and PHCC overlay stacking fix (`z-[1000]` / `z-[1001]`) so the full-screen blinded PHCC page is not covered by the app top bar.
- `scripts/.unit-probe.ts` — wired Gate 2 fixtures into the unit suite.

No frozen clinical logic was changed: `src/constants/protocolV64.ts`, `src/utils/spssExport.ts`, biostatistics modules, sync outbox, and Supabase schema remained untouched by Phase 6.

---

## 6. Gate 4 pending requirements

Gate 4 is an institutional/regulatory readiness gate after the v6.4 study release. It is **not** completed by Phase 6 and remains pending:

| # | Gate 4 requirement | Current status | Evidence / note |
|---|---|---|---|
| 1 | Empirical validation evidence from the `N = 540` cohort | **Pending post-study analysis** | Sensitivity ≥88%, specificity ≥90%, agreement κ ≥0.80, failure/usability rates must be published from actual field data. |
| 2 | MoH data sovereignty & hosting | **Pending** | Migration from personal/research Supabase to MoH-approved hosting with official IT/cybersecurity audit and backup policy. |
| 3 | Fleet-wide device validation | **Pending** | Capture reliability must be confirmed on the budget Android devices actually issued to PHCC staff, not only flagship phones. |
| 4 | Formal registry interoperability | **Pending** | Official Arabic PHCC/Workshop summary sheets must match Babylon Health Directorate reporting formats. |
| 5 | Ministerial regulatory sign-off | **Pending (Gate 4 itself)** | MoH Research Directorate clearance for non-commercial clinical screening software. |
| 6 | Provisional school registry names | **Pending official confirmation** | `SCH-08..SCH-12` remain provisional in the frozen registry until Gate 4/official registry confirmation. |
| 7 | Parent-facing urgent wording | **Frozen safeguard** | No guaranteed “48 hours” promise before Babylon Health Directorate approval; approved wording remains «أولوية مراجعة عاجلة بأقرب وقت ممكن وفق مسار دائرة صحة بابل». |

---

## 7. `v6.4` tag freeze status

Literal Git state observed during verification:

```text
HEAD: 576cc0c23729369aacd476b5b077fef765c172f8
git tag --list: (no tags)
```

Status:

- Application version constants are frozen at `v6.4`.
- Gate 2 automated verification is complete.
- **No immutable annotated Git tag named `v6.4` has been created yet.**
- The working tree still contains uncommitted Phase 1–6 changes, so a formal `v6.4` tag freeze should be performed only after the final release commit is created and reviewed.

---

## 8. Closure

Phase 6 — Gate 2 Automated Release Verification is **COMPLETE ✅**.

All six required commands were actually executed on 2026-12-29 with exit code 0:

```text
npm run lint
npm run build
npm run test:unit
npm run verify
npm run verify:v64
npm run test:e2e
```

Final E2E result:

```text
TOTAL: 148 checks · PASS 148 · FAIL 0
✅ All Gate 2 v6.4 E2E checks passed!
```
