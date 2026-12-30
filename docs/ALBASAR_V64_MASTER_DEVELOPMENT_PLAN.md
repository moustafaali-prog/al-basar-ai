# Al-Basar AI (v6.4) — Master Forensic Audit & 6-Phase Development Plan

**Version:** 6.4 (Harmonized with Protocol v6.4, Appendix S1 v6.3, and `AlBasar_AI_12Schools_Distribution_and_Tracking_Plan_v6.4.xlsx`)  
**Repository Target:** `Al-Basar AI` Offline-First PWA (`React 19 + TypeScript + Vite + IndexedDB + Supabase RLS`)  
**Principal Investigator:** Dr. Moustafa A Al-Shammari, PhD, MSN, BSN (`م.د. مصطفى علي غازي الشمري — دكتوراه تمريض الأطفال`), College of Nursing, University of Babylon, Iraq.

---

## 1. Executive Purpose & Real-World Field Flow

The field workflow in Hilla District, Babylon Governorate, Iraq is fixed and non-negotiable:
1. **Preparation (3 Days Prior):** 54 plain-language Arabic consent forms distributed per school (`648` total across `12` schools + `32` for separate Pilot school). Phones calibrated with an `85.60 mm` ID-1 card (PIN-locked) and tested offline.
2. **Visit 1 (At School — 5 Nursing Students in Fixed `1 + 2 + 2` Blinded Stations):**
   - **Station A (1 Student):** Verifies dual consents (`Vision` + optional `Flash_Photo`) and child verbal assent (logs declined assent on STARD flow register), records direct PII strictly on the locked paper Master Linking Key, logs `Ambient_Lux` (`300–500`), runs permuted-block randomization (blocks `4` & `6`), and generates an encrypted purified QR token.
   - **Station B (2 Students — 6m Matte Forex Snellen Tumbling E Board):** Performs routine 6-meter visual acuity screening, records exact duration, masks result (`***`) immediately.
   - **Mandatory 120s Rest (`WashoutTimer`):** Supervised 2-minute visual rest between Stations B and C.
   - **Station C (2 Students — 2 Parallel Al-Basar AI Phones `DEV-01`, `DEV-02`):** Scans QR, executes Step 2 (8-line ascending acuity ladder, HOTV `6–8y` / Tumbling E `9–12y`), Step 3 (RAM-only classical CV camera biometry if `Consent_Flash_Photo = 1` + 4 WHO external eye signs + exploratory 5-item asthenopia checklist), and Step 4 (independent composite triage + 3-tier referral card recommendation).
   - **Station D (4–5 Blinded PHCC Specialists — Same Day, 100% Verification):** Evaluates all enrolled children (positives AND negatives) across all 4 clinical domains (`Ref_Target_Acuity_Refractive`, `Strabismus`, `Ptosis`, `External_Eye`) with zero visibility of Station B/C scores, plus `10%` blinded duplicate QA exams (`albasar_specialist_qa.csv`).
3. **Visit 2 (+30–45 Days Rolling Audit):** Cross-matches PHCC & Government Eyewear Workshop registries, records up to 3 phone attempts, collects 5 examiner SUS forms (`albasar_sus_examiner.csv`), and syncs/exports the locked pseudonymized dataset (`albasar_child_dataset.csv`, 79 variables) for comparison against PHCC actual clinical findings.

---

## 2. Forensic Audit of Current Codebase (`eye ai v1.zip`) — Verified Bugs & Hidden Traps

Every finding below was verified directly in the audited source files (zero assumptions):

### A. Critical Scientific & Statistical Defects
1. **`>= 0.30` Instead of `> 0.30` WHO Cutoff Bug (`src/utils/acuityMath.ts`, L23, L199, L235, L332, L645, L699):**
   - Currently flags every child who **passes** `6/12` (`0.30 LogMAR`) as `Refer = 1`. Destroys specificity and contradicts WHO (2025) & Protocol v6.4.
   - Also flags `6/9.5` at `>= 0.20` instead of `> 0.20`, and maps paper `6/9` to `0.20` instead of its exact logarithmic value `0.18` (`> 0.18` failure).
2. **Broken `Blur_Card_Tier` Formula (`src/App.tsx`):**
   - Current code: `blurCardTier = worseSmart === null ? 1 : worseSmart >= 0.30 ? 3 : worseSmart >= 0.20 ? 2 : 1;`
   - Marks healthy `6/6` children as `Tier 1 (Mild)` and passing `6/12` children as `Tier 3 (Severe)`!
   - Must be fixed to exact Protocol v6.4 tiers `0–3` (Section 4.2).
3. **23 Mismatched / Missing SPSS Columns (`src/utils/acuityMath.ts`):**
   - `SPSS_VARIABLES` has 79 entries, but 23 column names diverge from Protocol v6.4 Table 8 (missing `Examiner_ID_Paper`, `Examiner_ID_AI`, `Pre_Has_Diabetes`, `Pre_Eye_Pain_Itching`, `Pre_Parent_Teacher_Concern`, the 4 separate `Ext_*` WHO Sec 3.4 columns, `Academic_Status_Note`, etc.).
4. **External Eye & Asthenopia Contamination (`OcularBiometryStation.tsx`, `acuityMath.ts`):**
   - `EYE_FINDINGS` uses 5 custom codes (`LEUKOCORIA`, `CORNEAL_HAZINESS`, `SCLERAL_REDNESS`, `ANISOCORIA`, `EYE_MISALIGNMENT`) instead of the 4 standardized WHO Sec 3.4 binary flags (`Ext_Eyelid_Crust_Pus`, `Ext_Watery_Discharge`, `Ext_Conjunctival_Redness`, `Ext_Corneal_Haziness`, plus optional red-reflex/urgent flag).
   - `ASTHENOPIA_SIGNS` (`≥ 3/5`) currently triggers standard clinical referral instead of being tracked purely as an exploratory indicator excluded from Domain 1 accuracy.
5. **Legacy Sample Frame & Parity Randomization (`src/utils/recordIdentity.ts`, L8–9):**
   - Hardcodes `PARTICIPANT_ID_FIRST = 101`, `PARTICIPANT_ID_LAST = 460` (`N = 360`) instead of `BAB-001..540` (`N = 540`) across `SCH-01..12` + `PILOT-01`.
   - Uses odd/even ID parity for crossover sequence instead of true stratified permuted-block randomization (block sizes `4` and `6`, reproducible seed).
6. **Incomplete PHCC Comparison Engine (`acuityMath.ts`, `MasterDatabaseAndStatistics.tsx`):**
   - `calculateDiagnosticMetrics()` compares only 1 legacy boolean (`Gold_Standard_Confirmed`) at `>= 0.30`.
   - Lacks 4-domain `2×2` accuracy (`Ref_Target_Acuity_Refractive`, `Strabismus`, `Ptosis`, `External_Eye`), `Auto-CV vs. Tap Caliper` stratification, `Clopper-Pearson 95% CI`, continuous `ROC AUC`, `McNemar`, `ICC(3,1)`, and `Bland–Altman` (`Mean Bias ± 1.96 SD` + `+0.02 LogMAR` ladder-rounding annotation).
7. **Broken Visit 2 Code Validation (`src/utils/supervisorProtocol.ts`, `src/types.ts`, `supabase/schema.sql`):**
   - `FOLLOW_UP_ATTENDANCE_CODES = [0, 1, 8, 9]` rejects Protocol v6.4 values `2=Refused`, `3=Unable to Contact`, `4=Pending`, `5=True Loss`.
   - `FollowUp_Transfer_Dropout_Flag` is forced binary (`0/1`) instead of `0=Enrolled, 1=Transferred, 2=Dropped out`.
   - `Spectacles_Dispensed_Source` comments say `1=PHCC, 2=private, 3=school` instead of `0=No, 1=Gov Workshop, 2=Workshop In-Production, 3=Private`.

### B. Root-Cause Diagnosis of Camera Capture Failures ("Server could not run" / Repeated Capture Failure)
Verified directly across `OcularBiometryStation.tsx`, `tmp-dev.log`, `App.tsx`, and `eyePhotoStore.ts`:
1. **Unencrypted HTTP (`!window.isSecureContext`):** `tmp-dev.log` shows local phone testing over `http://192.168.0.155:3002/`. Mobile Chrome/Safari block `navigator.mediaDevices.getUserMedia` outside HTTPS/`localhost`.
2. **Android Camera2 HAL Race Condition on Repeated Captures (`OcularBiometryStation.tsx`, L1275–1372 & L1476):**
   - Calling `stopCamera()` after a burst and immediately re-invoking `startCamera()` on retake hits Android's Camera2 daemon before hardware release completes, throwing `NotReadableError` / `"Could not start video source"` / WebView `"Camera server could not run"` or timeout (`12 s`).
   - Requesting rigid `{ width: { ideal: 1280 }, height: { ideal: 960 }, frameRate: { ideal: 30 } }` without progressive downgrade fallback fails on mid-range Android handsets used in schools.
3. **Raw English Browser Exception Leaked to UI (`OcularBiometryStation.tsx`, L1364–1366):**
   - `error.message` is shown verbatim to the student instead of mapping `NotAllowedError`, `NotReadableError`, `OverconstrainedError`, `NotFoundError`, `AbortError`, and `!isSecureContext` to clear Arabic troubleshooting guidance + 1-tap fallback.
4. **IndexedDB Photo Persistence Failure & IRB Violation (`App.tsx` + `eyePhotoStore.ts`):**
   - `App.tsx` calls `saveEyePhoto('__active_draft__', eyePhoto.blob)` after every capture. On private/restricted mobile browsers or full storage, IndexedDB failure emits error toasts AND violates IRB Option A (`RAM-Only`).
5. **Android OS Tab-Kill on Native Camera Fallback:**
   - Opening the native OS camera (`<input type="file" capture="environment">`) under RAM pressure can evict the browser tab; when returning, `screeningDraft.ts` reloads from `localStorage` without the frame, while storing `childName` unencrypted in `localStorage`.
6. **Memory Pressure During 3-Frame Full-Resolution Burst:**
   - Creating 3 full-resolution `HTMLCanvasElement` buffers + `enhanceLowLightFrame` canvas + `preview` image without explicitly zeroing canvas dimensions (`canvas.width = 0; canvas.height = 0`) after extraction causes cumulative GPU/RAM exhaustion after multiple consecutive captures on a classroom phone!

### C. Security, PWA & Repository Hygiene Defects
1. **Missing `public/` Directory:** `public/sw.js`, `public/manifest.webmanifest`, and PWA icons are absent from `eye ai v1.zip` despite being referenced in `src/main.tsx` and `index.html`. Offline installation fails on fresh builds.
2. **Repository Bloat & Leaked Local Config:** `.env.local` (live Supabase URL/key), `ai eye v9.zip` (`17 MB`), `guide.html` (`4.7 MB`), `tmp-dev*.log`, and ~45 temporary probe scripts/screenshots clutter the repo.
3. **Hardcoded Supervisor PIN (`CalibrationModule.tsx`):** `const SUPERVISOR_PIN = '2026'` in plain client source.
4. **Unencrypted QR Payload & UTC Clock-Drift Fragility (`handoffToken.ts`):** Payload is readable JSON signed with HMAC using `new Date().toISOString().slice(0, 10)` (UTC date). Near 03:00 AM Iraq time (UTC midnight) or on an offline phone with wrong clock, QR verification fails silently. Needs `AES-GCM` encryption + school-local date tolerance (`today` ± 1 day window or explicit session key).
5. **Missing Supabase Tables & Role Separation (`supabase/schema.sql`):**
   - Retains `screening-photos` storage bucket & policies (must be dropped for Option A-RLS).
   - Missing `sus_evaluations` table (for syncing the 5 examiners' SUS scores to the supervisor).
   - Missing `specialist_qa_duplicates` table (for syncing the `10%` blinded duplicate specialist QA exams).
   - Missing dedicated `phcc_verifier` role policy with masked view (hiding school screening columns).
6. **UI Text & Monolith Defects:**
   - Stray Chinese character in `src/App.tsx`: `حُفظ التعديل محلياً،但 تعذر إرساله إلى Supabase`.
   - English-mixed label in `PHCCVerificationPage.tsx`: `الفحص masked؟`.
   - Monolithic files: `App.tsx` (`3,000` lines), `OcularBiometryStation.tsx` (`2,527` lines), `index.css` (`154 KB`).
   - Outdated provenance tags (`APP_BUILD_VERSION = 'v5.2'`, `CV_ENGINE_VERSION = 'ocularImageAnalysis-v5.2-classical'`) and outdated `trainingContent.ts` copy (`48` hours, `6/12` cutoff wording).

---

## 3. Step 3 Camera & Biometry Professional UX/UI Redesign Specification

To eliminate examiner confusion, visual fatigue, and capture failures on every handset (`360px`–`1440px`):
1. **Clean 3-State Layout (Zero Clutter):**
   - **State 0 (`Consent_Flash_Photo === 0`):** Camera UI is **completely hidden** with a calm green notice confirming photo skip; examiner proceeds directly to the 4 WHO external eye toggles and exploratory 5-item asthenopia toggles.
   - **State 1 (Live Viewfinder — Full-Width Responsive 4:3 / 16:9 Stage):**
     - Crisp SVG **oval face & dual-eye alignment guide** (shows subtle target zones for OD & OS at `0.8–1.0 m`, back to window).
     - **Top Compact Status Pill Bar** (3 calm indicators only): Light (`إضاءة مناسبة / خافتة`), Stability (`ثابت / حرّك ببطء`), Flash (`تلقائي / قيد التشغيل`).
     - **Bottom Ergonomic Control Dock (`≥ 48px` touch targets, thumb-reachable):**
       - Left: Flash toggle (`الفلاش`) + Camera switch (`خلفية/أمامية`).
       - Center: Large high-contrast circular **Capture Button (`التقاط`)** with subtle ready-ring when stable.
       - Right: Clean **Fallback Picker (`كاميرا الهاتف`)** for devices where live `getUserMedia` is blocked.
   - **State 2 (Post-Capture Review & 1-Tap Adjustment):**
     - Shows cropped 2:1 eye-band preview (held in RAM only!) with clean color-coded markers for OD/OS pupil, corneal reflex, and upper eyelid.
     - Displays clear structured results: `Hirschberg (mm / Δ)` + status pill, `MRD1 (mm)` + status pill, and `Capture Mode` badge (`التقاط تلقائي` vs `تعديل يدوي`).
     - Exactly 3 balanced action buttons: **`اعتماد القياس`** (Primary), **`تعديل يدوي (Tap Caliper)`** (Secondary), **`إعادة الالتقاط`** (Ghost).
2. **Engine-Level Capture Reliability:**
   - Pre-check `window.isSecureContext`; if false, show clear Arabic guidance (`يلزم فتح التطبيق عبر رابط HTTPS آمن لتشغيل الكاميرا المباشرة — يمكنك استخدام كاميرا الهاتف أدناه`).
   - Enforce **`350 ms` cooldown** between stopping any active `MediaStreamTrack` and requesting a new one.
   - **3-Tier Constraint Fallback:**
     - Tier 1: `{ facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 960 }, frameRate: { ideal: 30 } }`
     - Tier 2: `{ facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }`
     - Tier 3: `{ facingMode: facing }` → final fallback `{ video: true }`
   - Explicit RAM cleanup of all burst canvases (`c.width = 0; c.height = 0`) immediately after `analyzeOcularFrame` finishes, and `URL.revokeObjectURL` on every unmount/retake/step exit.
   - Full Arabic error translator mapping every `DOMException.name` (`NotAllowedError`, `NotReadableError`, `NotFoundError`, `OverconstrainedError`, `AbortError`, `SecurityError`) to actionable, calm Arabic guidance.

---

## 4. Six-Phase Implementation Roadmap (Sequential OpenCode Execution)

### Phase 1 — Repository Cleanup, Offline PWA Restoration & Security/Privacy Hardening
- **Delete:** `ai eye v9.zip`, `.env.local`, `tmp-dev.log`, `tmp-dev-err.log`, `fetch_pediatric_ai_studies.py`, generated `guide.html`, and temporary probe artifacts in `scripts/`. Update `.gitignore`.
- **Create `public/`:** `public/sw.js` (precaches `manifest.json` chunks, cache version `albasar-v64`, `SKIP_WAITING` listener, zero external network calls), `public/manifest.webmanifest` (RTL Arabic PWA metadata), and clean SVG/PNG icons.
- **Enforce IRB Option A-RLS (`RAM-Only`):**
  - Remove all calls to `saveEyePhoto` / `getEyePhoto` from `src/App.tsx`; replace `src/utils/eyePhotoStore.ts` with a safe no-op guard (or remove dead IndexedDB photo store) and wipe any legacy `albasar_eye_photos` DB on app boot.
  - Strip `childName` from `src/utils/screeningDraft.ts` (`localStorage` draft holds `childId` only; keep `childName` strictly in React session RAM until commit/RLS sync).
- **Security Fixes:**
  - Replace plain `const SUPERVISOR_PIN = '2026'` in `CalibrationModule.tsx` with a salted SHA-256 hash helper (`VITE_SUPERVISOR_PIN_HASH` with documented setup flow).
  - Upgrade `src/utils/handoffToken.ts` to `AES-GCM` encrypted + authenticated QR payload with local-date tolerance (`today` and `yesterday` window to survive offline UTC midnight boundary) and strict forbidden-key rejection.
- **Fix stray Chinese typo** in `src/App.tsx` (`但` → `لكن`) and update version constants to `v6.4` (`APP_BUILD_VERSION = 'v6.4'`, `CV_ENGINE_VERSION = 'ocularImageAnalysis-v6.4-classical'`).

### Phase 2 — Clinical Math, Protocol v6.4 Single Source of Truth & 79-Variable SPSS Engine
- **Create `src/constants/protocolV64.ts`:** Frozen thresholds (`WHO_6_12_FAIL_GT = 0.30`, `APP_6_95_FAIL_GT = 0.20`, `PAPER_6_9_FAIL_GT = 0.18`, `URGENT_LOGMAR_GTE = 0.80`, `IOD_GTE = 0.20`, `STRABISMUS_MM_GTE = 1.0`, `PTOSIS_MRD1_LT = 2.5`, `ASTHENOPIA_GTE = 3`), exact 12-school registry (`SCH-01..12` + `PILOT-01`), Visit 2 code enums (`0..5`, `0..2`, `0..3`), and Reference Target codes (`0, 1, 2, 8, 9`).
- **Fix `src/utils/acuityMath.ts`:**
  - Fix `smartAcuityRefer6_12` & `paperReferral6_12` to strictly **`worst > 0.30`** (`6/12 = 0.30` → PASS `0`; `6/18` → REFER `1`), with `IOD >= 0.20` included in `Smart_Acuity_Refer_6_12` and pure-acuity helper `smartPureAcuityRefer6_12` for symmetric κ/McNemar comparison.
  - Fix `smartAcuityRefer6_9_5` (`> 0.20`) and `snellen6mRefer6_9_5` (`> 0.18`, mapping paper `6/36=0.78`, `6/18=0.48`, `6/9=0.18`).
  - Fix `computeBlurCardTier()` (`0=None, 1=Mild, 2=Moderate, 3=Severe/Red Flag`).
  - Decouple `Local_Asthenopia_Score` from primary visual-acuity accuracy; map the 4 WHO Sec 3.4 external eye booleans cleanly (`Ext_Eyelid_Crust_Pus`, `Ext_Watery_Discharge`, `Ext_Conjunctival_Redness`, `Ext_Corneal_Haziness`).
  - Align `SPSS_VARIABLES` 1-to-1 with the exact **79 Protocol v6.4 Table 8 names**, keep `generateSPSS_CSV(records, { includeChildName: true })` (80 cols) restricted to supervisor matching only, and add `generateSpecialistQA_CSV()` for the `10%` duplicate QA file.
- **Fix `src/utils/recordIdentity.ts` & `src/utils/supervisorProtocol.ts`:**
  - Update sample frame to `BAB-001..540` (`N = 540`) + `PILOT-001..040`.
  - Implement deterministic **permuted-block randomization** (block sizes `4` and `6`, stratified by `School_ID` and age group `6–8` vs `9–12`, reproducible seed).
  - Align all `supervisorProtocol.ts` validators to Protocol v6.4 ranges (`Attendance: 0..5`, `Transfer_Dropout: 0..2`, `Dispensed_Source: 0..3`, `Phone_Attempts: 0..3`, `Academic_Status_Note: 0..2`).

### Phase 3 — Supabase Schema v6.4, Auth Roles, RLS Blinding & Offline Sync Outbox
- **Update `supabase/schema.sql` & `supabase/quick-migration.sql`:**
  - Drop `screening-photos` bucket/policies; enforce `eye_photo_url` always `NULL` (or remove column cleanly with migration guard).
  - Add missing Protocol v6.4 columns to `student_screening_records` (`examiner_id_paper`, `examiner_id_ai`, `pre_has_diabetes`, `pre_eye_pain_itching`, `pre_parent_teacher_concern`, `ext_eyelid_crust_pus`, `ext_watery_discharge`, `ext_conjunctival_redness`, `ext_corneal_haziness`, `local_asthenopia_score`) and update `CHECK` constraints (`0..5`, `0..2`, `0..3`).
  - Ensure all duration columns (`paper_time_sec`, `smart_time_sec`, `smart_acuity_time_sec`, `smart_total_time_sec`) are `numeric`.
  - Add **`public.sus_evaluations`** table (with RLS: examiner inserts/reads own; admin reads all).
  - Add **`public.specialist_qa_duplicates`** table (with RLS: `phcc_verifier`/`admin` insert & read; stores `child_id`, `school_id`, `qa_specialist_id`, and 4 `ref_target_*` outcomes).
  - Add server-trusted role **`phcc_verifier`** (via JWT `app_metadata.role`) and an RLS-backed **`phcc_blinded_roster`** view/RPC returning `child_id`, `school_id`, `child_name`, `age_months`, `biological_sex`, and Visit 1/2 reference columns while **strictly masking** all Station B/C school screening scores.
- **Upgrade `src/utils/supabaseClient.ts`, `supabaseAuth.ts`, `CloudAuthModal.tsx`:**
  - Sync all 79 fields + `SUS` evaluations + `10%` QA duplicates through an idempotent offline outbox with exponential backoff, safe numeric coercion (preventing `22P02`), and a calm live sync indicator (`متصل / دون إنترنت / X سجل قيد الانتظار`).
  - Clean, minimal login modal supporting `examiner`, `phcc_verifier`, and `admin` roles + WebAuthn biometric quick-unlock without storing raw passwords.

### Phase 4 — Blinded PHCC Verification Hub & Full Clinical-vs-App Statistical Comparison Engine
- **Upgrade `src/components/PHCCVerificationPage.tsx`:**
  - 100% clean Arabic labels (fix `الفحص masked؟` → `هل الفحص المرجعي معمّى عن نتائج المدرسة؟`).
  - Strict blinding lock: hides Station B & Station C scores while `phcc_verifier` enters Visit 1 exam data.
  - Raw clinical entry helper fields (`OD/OS Sph, Cyl, Axis, SE, BCVA`, `Cover-Uncover Δ`, `Clinical MRD1 mm`, `Anterior/Red Reflex`) that auto-suggest AAPOS (2022) domain flags (`0/1/2/8/9`) while letting the specialist confirm final codes.
  - Toggle for **10% Blinded Duplicate QA Exam** (`SPEC-01..05` second examiner) saved to `specialist_qa_duplicates`.
  - Complete Visit 2 audit panel (`Attendance 0..5`, `Provider 0..3`, `Transfer/Dropout 0..2`, `Phone Attempts 0..3`, `Tier 2 Cycloplegic`, `Prescribed`, `Dispensed Source 0..3`, `Days_to_Dispensing`, `Academic Note 0..2`).
- **Build `src/utils/biostatisticsEngine.ts` & Upgrade `MasterDatabaseAndStatistics.tsx` / `AdminDashboard.tsx`:**
  - **App vs. PHCC Reference (4 Separate Domains):**
    - Domain 1 (Primary Acuity/Refractive): `2×2` table (`TP, FP, FN, TN` + indeterminate/untestable counts), `Sensitivity`, `Specificity`, `PPV`, `NPV`, `LR+`, `LR−` with **exact Clopper-Pearson 95% CIs**, plus parallel sensitivity analysis (pure acuity `>0.30` excluding IOD; and excluding untestable cases), plus non-parametric **continuous `ROC AUC` (DeLong / Hanley-McNeil 95% CI)** on `Smart_LogMAR_Worse`.
    - Domain 2 (Strabismus) & Domain 3 (Ptosis): Separate `2×2` accuracy **stratified by Auto-CV (`#54 = 1/2`) vs. Human-Assisted Tap Caliper (`#54 = 3`)**.
    - Domain 4 (External Eye): Separate `2×2` accuracy against `Ref_Target_External_Eye`.
  - **App vs. 6m Paper Snellen (Pragmatic Agreement & Efficiency):**
    - Symmetric pure-acuity comparison (`>0.30` or untestable): `Overall/Positive/Negative Agreement`, `Cohen's κ`, `McNemar's test` (`p`-value).
    - Continuous LogMAR agreement (SysMis excluded): **`ICC(3,1)` absolute agreement** and **`Bland–Altman` (`Mean Bias ± 1.96 SD LoA`)** with an explicit UI caption noting the structural `+0.02 LogMAR` ladder-rounding offset (`0.78/0.48/0.18` vs `0.80/0.50/0.20`).
    - Paired acuity-only duration difference (`ΔT = Snellen6m_Time_Sec − Smart_Acuity_Time_Sec`) + median & 90th percentile of `Smart_Total_Time_Sec`.
  - **Referral Pathway & SUS Dashboard:** WHO adapted M&E metrics (attendance, Government Eyewear Workshop dispensing rate, median `Days_to_Dispensing`, True Loss vs Transfer/Dropout), descriptive Examiner `SUS` summary (`Mean, SD, Median, IQR`), and 4 clearly labeled CSV download buttons (`79-var SPSS`, `12-var SUS`, `10% QA`, and Supervisor-Only `80-var PHCC Linking`).

### Phase 5 — Step 3 Camera Redesign, Modular Refactoring, Responsive UI & Training Guide v6.4
- **Step 3 Camera Capture Redesign:** Implement the full 3-state professional UI + 350ms Android Camera2 HAL cooldown + 3-tier constraint fallback + RAM canvas disposal + Arabic DOMException translator specified in Section 3.
- **Modular Refactoring:** Decompose `App.tsx` (`3,000` lines) and `OcularBiometryStation.tsx` (`2,527` lines) into focused subcomponents & hooks (`≤ 400` lines each), prune unused CSS from `index.css` (`154 KB`), and enforce zero visual fatigue (calm clinical palette, clear hierarchy, large tap targets, consistent RTL spacing).
- **Station Workflow Polish:**
  - Integrate the 12-school selector (`SCH-01..12` + `PILOT-01`) + permuted-block randomization display in Station A.
  - Surface `WashoutTimer` (`120 s`) cleanly as a visible transition card between Station B and Station C.
  - Update `CDSSAndEmpathySimulator.tsx` to match `Blur_Card_Tier 0–3` and remove premature "48 hours" guarantee on parent-facing copy.
- **Training Guide Sync (`trainingContent.ts`, `InteractiveStudentTrainingModal.tsx`, `guide.template.html`):** Update all numbers, roles (`1+2+2` across 5 students), `> 0.30` cutoff, RAM-only privacy, classical CV wording, and `N = 540` / `12` schools to match Protocol v6.4 verbatim.

### Phase 6 — Gate 2 Automated Release Verification Suite (`npm run verify:v64`)
- Build an automated end-to-end verification suite covering:
  1. `tsc --noEmit` & `vite build` (verifying `dist/sw.js` & `dist/manifest.json`).
  2. Unit tests: `6/12` (`0.30`) = PASS (`0`), `6/18` (`0.50`) = REFER (`1`), `Blur_Card_Tier` `0/1/2/3`, WHO `88` → blank `SysMis`, exact 79 SPSS header match, `0` `Child_Name` in analytical export, `AES-GCM` QR encryption/tamper rejection, and verified fixture math for `2×2`, `Clopper-Pearson`, `κ`, `McNemar`, `ICC(3,1)`, `Bland–Altman`, and `ROC AUC`.
  3. Playwright E2E tests: full 4-step exam in **Offline / Airplane Mode**, forensic check confirming **0 eye photos in IndexedDB/localStorage/network**, `PHCCVerificationPage` blinding check (school scores hidden), camera error-fallback rendering, and `0 px` horizontal overflow across `360px`, `390px`, `412px`, `768px`, and `1440px`.

---

## 5. Readiness Path for Institutional Adoption (Iraqi MoH & Babylon Health Directorate)

While v6.4 makes the system fully production-grade for the 12-school clinical study, formal post-study institutional adoption by Iraqi health directorates additionally requires:
1. **Empirical Validation Evidence:** Publishing sensitivity (`≥ 88%`), specificity (`≥ 90%`), agreement (`κ ≥ 0.80`), and failure/usability rates from this `N = 540` cohort.
2. **MoH Data Sovereignty & Hosting:** Migrating from a personal/research Supabase instance to MoH-approved hosting with official IT/cybersecurity audit and institutional backup policy.
3. **Fleet-Wide Device Validation:** Confirming capture reliability across budget Android devices actually issued to PHCC staff (not only flagship phones).
4. **Formal Registry Interoperability:** Exporting official Arabic PHCC/Workshop summary sheets matching Babylon Health Directorate reporting formats.
5. **Ministerial Regulatory Sign-Off:** Completing MoH Research Directorate clearance for non-commercial clinical screening software (Gate 4).

---

## 6. Protocol v6.4 Frozen Schema (Phase 2 Baseline — Single Source of Truth)

> This section reproduces the official Protocol v6.4 data contract implemented in Phase 2.
> The implementation lives in `src/constants/protocolV64.ts` (thresholds/enums/registry),
> `src/utils/spssExport.ts` (CSV engine) and `src/utils/clinicalDecision.ts` (tiers/CDSS).
> Phases 3–6 must consume these definitions verbatim — never re-declare them.

### 6.1 Frozen clinical thresholds (Law 5)

| Constant | Value | Rule |
|---|---|---|
| `WHO_6_12_FAIL_GT` | `0.30` | WHO 2025 primary 6/12 failure — STRICTLY `>` (6/12 = PASS `0`) |
| `APP_6_95_FAIL_GT` | `0.20` | App 6/9.5 exploratory failure — strictly `>` |
| `PAPER_6_9_FAIL_GT` | `0.18` | Wall Snellen 6/9 failure — strictly `>` |
| `URGENT_LOGMAR_GTE` | `0.80` | Urgent red flag — `>= 0.80 LogMAR` (`<= 6/36`) |
| `IOD_GTE` | `0.20` | Inter-ocular difference flag — `>=` (amblyopia-risk indicator only) |
| `STRABISMUS_MM_GTE` | `1.0 mm` | Hirschberg nasal asymmetry (`>= 15 prism Δ`, HVID 11.7 mm) |
| `PTOSIS_MRD1_LT` | `2.5 mm` | Blepharoptosis flag — MRD1 below this value |
| `ASTHENOPIA_GTE` | `3/5` | Exploratory review flag — never part of acuity accuracy |

Station maps (never mixed):
- **Station B `PAPER_LOGMAR_MAP`:** `6/60=1.00, 6/36=0.78, 6/24=0.60, 6/18=0.48, 6/12=0.30, 6/9=0.18, 6/6=0.00`.
  `Snellen6m_Refer_6_12 = worst > 0.30 || untestable`; `Snellen6m_Refer_6_9_5 = worst > 0.18 || untestable`.
- **Station C `SMART_LOGMAR_MAP` / `SNELLEN_LADDER`:** `6/60=1.00, 6/36=0.80, 6/24=0.60, 6/18=0.50, 6/12=0.30, 6/9.5=0.20, 6/7.5=0.10, 6/6=0.00`.
  `Smart_Acuity_Refer_6_12 = worst > 0.30 || (iod >= 0.20) || untestable`;
  `smartPureAcuityRefer6_12 = worst > 0.30 || untestable` (symmetric κ/McNemar endpoint);
  `Smart_Acuity_Refer_6_9_5 = worst > 0.20 || untestable`.
- WHO code `88` exports as blank (SPSS SysMis) in every continuous LogMAR/IOD column and never enters numeric calculations.

### 6.2 Official 79 variables — `albasar_child_dataset.csv` (Table 8, exact order)

| # | Variable | # | Variable | # | Variable |
|---|---|---|---|---|---|
| 01 | `School_ID` | 28 | `Exam_Period_AI` | 55 | `CV_Failure_Retry_Count` |
| 02 | `Child_ID` | 29 | `Optotype_Chart_AgeRule` | 56 | `Smart_Total_Time_Sec` |
| 03 | `Examiner_ID_Paper` | 30 | `Pre_Has_Diabetes` | 57 | `Ext_Eyelid_Crust_Pus` |
| 04 | `Examiner_ID_AI` | 31 | `Pre_Eye_Pain_Itching` | 58 | `Ext_Watery_Discharge` |
| 05 | `Device_ID` | 32 | `Pre_Parent_Teacher_Concern` | 59 | `Ext_Conjunctival_Redness` |
| 06 | `Device_Model` | 33 | `Snellen6m_LogMAR_OD` | 60 | `Ext_Corneal_Haziness` |
| 07 | `OS_Version` | 34 | `Snellen6m_LogMAR_OS` | 61 | `Local_Asthenopia_Score` |
| 08 | `Browser_Version` | 35 | `Snellen6m_LogMAR_Worse` | 62 | `AlBasar_Composite_Refer_6_12` |
| 09 | `App_Build_Version` | 36 | `Snellen6m_Untestable_Flag` | 63 | `Actual_Referral_Issued` |
| 10 | `CV_Engine_Version` | 37 | `Snellen6m_Refer_6_12` | 64 | `Blur_Card_Tier` |
| 11 | `Exam_Date_Time` | 38 | `Snellen6m_Refer_6_9_5` | 65 | `Ref_Specialist_ID` |
| 12 | `Calibration_Date_Operator` | 39 | `Snellen6m_Time_Sec` | 66 | `Ref_Target_Acuity_Refractive` |
| 13 | `Calib_Session_Valid` | 40 | `Smart_LogMAR_OD` | 67 | `Ref_Target_Strabismus` |
| 14 | `Calib_pxPerMM` | 41 | `Smart_LogMAR_OS` | 68 | `Ref_Target_Ptosis` |
| 15 | `Testing_Dist_m` | 42 | `Smart_LogMAR_Worse` | 69 | `Ref_Target_External_Eye` |
| 16 | `Ambient_Lux` | 43 | `Smart_IOD_LogMAR` | 70 | `FollowUp_Attendance_Status` |
| 17 | `Screen_Luminance_cd_m2` | 44 | `Smart_Untestable_Flag` | 71 | `FollowUp_Provider_Type` |
| 18 | `School_Sector` | 45 | `Smart_Untestable_Reason` | 72 | `FollowUp_Diagnostic_Done` |
| 19 | `School_Coverage_Mode` | 46 | `Smart_Acuity_Refer_6_12` | 73 | `FollowUp_Transfer_Dropout_Flag` |
| 20 | `Consent_Vision` | 47 | `Smart_Acuity_Refer_6_9_5` | 74 | `FollowUp_Phone_Attempts` |
| 21 | `Consent_Flash_Photo` | 48 | `Smart_Acuity_Time_Sec` | 75 | `Tier2_Cycloplegic_Done` |
| 22 | `Grade_Level` | 49 | `Hirschberg_Nasal_Asym_mm` | 76 | `Spectacles_Prescribed` |
| 23 | `Age_Months` | 50 | `Hirschberg_Prism_Delta` | 77 | `Spectacles_Dispensed_Source` |
| 24 | `Biological_Sex` | 51 | `CV_Strabismus_Flag` | 78 | `Days_to_Dispensing` |
| 25 | `Baseline_Spectacle_Use` | 52 | `MRD1_Min_mm` | 79 | `Academic_Status_Note` |
| 26 | `Baseline_Spectacle_Source` | 53 | `CV_Ptosis_Flag` | — | — |
| 27 | `Random_Block_Seq` | 54 | `CV_Capture_Method` | — | — |

Export invariants: UTF-8 BOM; zero `Child_Name`; zero `Eye_Photo_URL`; `null`/`NaN`/`88` → blank SysMis.

### 6.3 Auxiliary exports

- **Supervisor-only PHCC linking sheet (80 columns):** `Child_Name` first, then the 79 columns above, via `generateSPSS_CSV(records, { includeChildName: true })`.
- **`albasar_specialist_qa.csv` (9 columns, UTF-8 BOM, no `Child_Name`):**
  `School_ID, Child_ID, Primary_Specialist_ID, QA_Specialist_ID, QA_Exam_Date, QA_Ref_Target_Acuity_Refractive, QA_Ref_Target_Strabismus, QA_Ref_Target_Ptosis, QA_Ref_Target_External_Eye`.
- **`albasar_sus_examiner.csv` (12 variables):** SUS engine unchanged (`generateSUS_CSV`).

### 6.4 School registry (Table 10, Seed `20261227`) + randomization

| ID | School | Sector | Status |
|---|---|---|---|
| `SCH-01` | الأقصى للبنات | بنات | Frozen |
| `SCH-02` | التطبيقات للبنات | بنات | Frozen |
| `SCH-03` | طه باقر للبنات | بنات | Frozen |
| `SCH-04` | الإمام علي للبنين | بنين | Frozen |
| `SCH-05` | ثغر العراق للبنين | بنين | Frozen |
| `SCH-06` | طه باقر للبنين | بنين | Frozen |
| `SCH-07` | الرسالة المختلطة | مختلط | Frozen |
| `SCH-08` | «البهـ... للبنات» | بنات | Provisional (Gate 4) |
| `SCH-09` | «طريق ...» | غير محدد | Provisional (Gate 4) |
| `SCH-10` | «الصالحـ...» | غير محدد | Provisional (Gate 4) |
| `SCH-11` | «أل...» | غير محدد | Provisional (Gate 4) |
| `SCH-12` | مدرسة إضافية 12 | غير محدد | Provisional (Gate 4) |
| `PILOT-01` | مدرسة التجربة الاستطلاعية المنفصلة | مختلط | Separate pilot frame |

- Participant frames: `BAB-001..540` (N = 540) and `PILOT-001..040`.
- Randomization: deterministic **permuted blocks** (sizes `4` and `6`), stratified by `School_ID` × age group (`6–8` / `9–12`), reproducible seed `20261227` (ID parity is retired).

### 6.5 Visit-2 code domains & blur tiers (Law 5/Law 6)

- `FollowUp_Attendance_Status`: `0=Not Referred, 1=Attended, 2=Refused, 3=Unable to Contact, 4=Pending, 5=True Loss`.
- `FollowUp_Transfer_Dropout_Flag`: `0=Enrolled, 1=Transferred, 2=Dropped out`.
- `Spectacles_Dispensed_Source`: `0=No, 1=Gov Workshop, 2=Workshop In-Production, 3=Private`.
- `FollowUp_Phone_Attempts`: `0..3`. `Academic_Status_Note`: `0=Regular, 1=Repeating, 2=Dropout`.
- `Ref_Target_*`: `0, 1, 2, 8, 9`.
- `Blur_Card_Tier`: `0=None, 1=Mild (6/18 / IOD >= 0.20 / non-urgent review flag), 2=Moderate (6/24), 3=Severe/Urgent (<= 6/36, corneal haziness, diabetes, acute eye pain/severe itching, strabismus >= 1.0 mm, ptosis MRD1 < 2.5 mm, untestable 88)`.
- Parent-facing urgent wording (no 48-hour promise before Gate 4): **«أولوية مراجعة عاجلة بأقرب وقت ممكن وفق مسار دائرة صحة بابل»**.
