# OpenCode Step-by-Step Execution Prompts — Al-Basar AI (v6.4)

> **How to Use This File:**
> 1. Place `AGENTS.md` in your repository root (`./AGENTS.md`).
> 2. Place `ALBASAR_V64_MASTER_DEVELOPMENT_PLAN.md` and `OPENCODE_STEP_BY_STEP_PROMPTS.md` inside `./docs/`.
> 3. Start OpenCode in the repository root and paste **Prompt 0 (Kickoff)** first, then proceed sequentially from **Phase 1** to **Phase 6**.
> 4. Wait for OpenCode's **Plan-Before-Code** summary before replying `Approved — proceed`, and verify all Gate checks pass before moving to the next Phase.

---

## Prompt 0 — Session Kickoff & Persistent Tracking Setup (Run First)

```text
Read `AGENTS.md` and `docs/ALBASAR_V64_MASTER_DEVELOPMENT_PLAN.md` completely.
Before editing any code:
1. Create `docs/PROGRESS_LOG.md` tracking Phases 1 through 6 (status: PENDING, files changed, verification results, open notes).
2. Audit the current repository state against Section 2 of `docs/ALBASAR_V64_MASTER_DEVELOPMENT_PLAN.md` and confirm every file path that exists or is missing (especially `public/`, `src/utils/acuityMath.ts`, `src/components/OcularBiometryStation.tsx`, `src/App.tsx`, `supabase/schema.sql`).
3. Present your **Plan-Before-Code** for **Phase 1 ONLY** (exact files to create/edit/delete and verification commands). Do NOT edit application code yet — pause for my approval.
```

---

## Prompt 1 — Execute Phase 1 (Repo Cleanup, Offline PWA, Option A-RLS & Security)

```text
Follow `AGENTS.md` and `docs/ALBASAR_V64_MASTER_DEVELOPMENT_PLAN.md` (Phase 1).
Present a brief Plan-Before-Code if not yet approved, then execute Phase 1 completely:
1. Clean non-production bloat (`ai eye v9.zip`, `.env.local`, `tmp-dev*.log`, `fetch_pediatric_ai_studies.py`, generated `guide.html`, temporary screenshot/probe clutter in `scripts/`) and harden `.gitignore`.
2. Restore the missing `public/` directory: create `public/sw.js` (precaching all Vite `manifest.json` lazy chunks, cache name `albasar-v64`, `SKIP_WAITING` listener, 100% offline capable), `public/manifest.webmanifest` (RTL Arabic), and PWA SVG/PNG icons referenced by `index.html`.
3. Enforce strict IRB Option A-RLS (`RAM-Only` eye photos):
   - Remove all `saveEyePhoto` / `getEyePhoto` persistence calls from `src/App.tsx` and neutralize `eyePhotoStore.ts` (actively deleting any legacy `albasar_eye_photos` IndexedDB on boot).
   - Remove `childName` from `src/utils/screeningDraft.ts` (`localStorage` active draft must never store PII names).
4. Fix security & versioning defects:
   - Replace hardcoded `SUPERVISOR_PIN = '2026'` in `src/components/CalibrationModule.tsx` with a salted SHA-256 hash verification flow.
   - Upgrade `src/utils/handoffToken.ts` to `AES-GCM` encrypted + authenticated QR tokens with local-date tolerance (`today` ± 1 day for offline clock safety) and strict rejection of PII/acuity/red-flag keys.
   - Fix the stray Chinese character (`但` → `لكن`) in `src/App.tsx` and update `APP_BUILD_VERSION = 'v6.4'` and `CV_ENGINE_VERSION = 'ocularImageAnalysis-v6.4-classical'`.
5. Run `npm run lint` (`tsc --noEmit`), `npm run build`, and unit tests. Update `docs/PROGRESS_LOG.md` with Phase 1 results, then STOP and present the Plan-Before-Code for Phase 2.
```

---

## Prompt 2 — Execute Phase 2 (Protocol v6.4 Clinical Math, 79-Var SPSS & Randomization)

```text
Read `AGENTS.md`, `docs/ALBASAR_V64_MASTER_DEVELOPMENT_PLAN.md` (Phase 2), and `docs/PROGRESS_LOG.md`.
Present Plan-Before-Code for Phase 2, then upon approval implement:
1. Create `src/constants/protocolV64.ts` as the Single Source of Truth for all clinical cutoffs, 12 schools (`SCH-01..12` + `PILOT-01`), Visit 2 code enums, and Reference Target codes.
2. Fix `src/utils/acuityMath.ts`:
   - Change WHO 6/12 referral rule from `>= 0.30` to strictly `> 0.30` (`6/12 = 0.30` is PASS `0`; `≤ 6/18` is REFER `1`). Include `IOD >= 0.20` and untestable (`88`) in `Smart_Acuity_Refer_6_12`, and add a symmetric pure-acuity helper (`> 0.30` or untestable, excluding IOD) for κ/McNemar comparison with Station B.
   - Fix exploratory cutoffs: app `6/9.5` strictly `> 0.20`; paper `6/9` strictly `> 0.18` (with exact paper LogMAR mapping `6/36=0.78`, `6/18=0.48`, `6/9=0.18`).
   - Fix `Blur_Card_Tier` (`0=None`, `1=Mild [6/18, IOD>=0.20, non-urgent flag]`, `2=Moderate [6/24]`, `3=Severe/Red Flag [<=6/36, corneal haziness, diabetes, acute pain]`).
   - Separate `Local_Asthenopia_Score` (`0–5`, exploratory `>= 3`) from Domain 1 primary acuity accuracy; map the 4 WHO Sec 3.4 external-eye binary flags (`Ext_Eyelid_Crust_Pus`, `Ext_Watery_Discharge`, `Ext_Conjunctival_Redness`, `Ext_Corneal_Haziness`).
   - Align `SPSS_VARIABLES` 1-to-1 with all 79 Protocol v6.4 Table 8 names (zero `Child_Name`, blank `SysMis` for untestable `88`), keep supervisor-only 80-column linking export guarded, and add `generateSpecialistQA_CSV()`.
3. Update `src/utils/recordIdentity.ts` to `BAB-001..540` (`N = 540`) + `PILOT-001..040` and implement deterministic permuted-block randomization (block sizes `4` and `6`, stratified by school & age group `6–8` vs `9–12`).
4. Align `src/utils/supervisorProtocol.ts` and `src/types.ts` with Protocol v6.4 enums (`Attendance: 0..5`, `Transfer_Dropout: 0..2`, `Dispensed_Source: 0..3`, `Phone_Attempts: 0..3`, `Academic_Status_Note: 0..2`).
5. Add comprehensive unit tests proving every cutoff (`6/12 -> 0`, `6/18 -> 1`, `Tier 0–3`, `88 -> SysMis`, 79 exact CSV headers, permuted blocks). Run `npm run lint`, `npm run build`, and `npm run test:unit`. Update `docs/PROGRESS_LOG.md`, then STOP and present Plan-Before-Code for Phase 3.
```

---

## Prompt 3 — Execute Phase 3 (Supabase v6.4 Schema, Roles, RLS Blinding & Offline Outbox)

```text
Read `AGENTS.md`, `docs/ALBASAR_V64_MASTER_DEVELOPMENT_PLAN.md` (Phase 3), and `docs/PROGRESS_LOG.md`.
Present Plan-Before-Code for Phase 3, then upon approval implement:
1. Update `supabase/schema.sql` and `supabase/quick-migration.sql`:
   - Remove `screening-photos` storage bucket & policies (strict Option A-RLS).
   - Add all missing Protocol v6.4 columns to `student_screening_records`, keep all `*_time_sec` columns as `numeric`, and update `CHECK` constraints (`0..5`, `0..2`, `0..3`).
   - Create `public.sus_evaluations` and `public.specialist_qa_duplicates` tables with strict RLS policies.
   - Add server-trusted `phcc_verifier` role support (JWT `app_metadata.role` only) and an RLS-protected `phcc_blinded_roster` view/RPC that returns identity/demographics + Visit 1/2 reference columns while strictly masking Station B/C school screening scores.
2. Update `src/utils/supabaseClient.ts` and `src/utils/supabaseAuth.ts`:
   - Map all 79 columns + `SUS` + `10% QA` with safe finite numeric coercion (zero `22P02` errors) and guaranteed `eye_photo_url = null`.
   - Implement resilient offline sync outbox with exponential backoff and deduplication so offline records never drop.
3. Refine `src/components/CloudAuthModal.tsx` and `CloudSettingsPanel.tsx`:
   - Clean, minimal Arabic login supporting `examiner`, `phcc_verifier`, and `admin` roles + WebAuthn biometric quick-unlock (zero stored passwords) + calm live sync status indicator.
4. Run `npm run lint`, `npm run build`, and unit tests covering sync mapping, role checks, and numeric coercion. Update `docs/PROGRESS_LOG.md`, then STOP and present Plan-Before-Code for Phase 4.
```

---

## Prompt 4 — Execute Phase 4 (Blinded PHCC Hub & Full App-vs-PHCC Biostatistics Engine)

```text
Read `AGENTS.md`, `docs/ALBASAR_V64_MASTER_DEVELOPMENT_PLAN.md` (Phase 4), and `docs/PROGRESS_LOG.md`.
Present Plan-Before-Code for Phase 4, then upon approval implement:
1. Upgrade `src/components/PHCCVerificationPage.tsx`:
   - Pure Arabic labels (fix `الفحص masked؟` and any mixed text).
   - Enforce strict blinding: completely hide Station B & C scores for `phcc_verifier`.
   - Provide structured clinical measurement inputs (`OD/OS Sph, Cyl, Axis, SE, BCVA`, `Cover-Uncover Δ`, `Clinical MRD1 mm`, `Anterior/Red Reflex`) with AAPOS (2022) threshold helper, plus a toggle to log a **10% Blinded Duplicate QA Exam** (`albasar_specialist_qa.csv` / `specialist_qa_duplicates`).
   - Complete Visit 2 audit controls (`Attendance 0..5`, `Provider 0..3`, `Transfer/Dropout 0..2`, `Phone Attempts 0..3`, `Tier 2 Cycloplegic`, `Prescribed`, `Dispensed Source 0..3`, `Days_to_Dispensing`, `Academic Note 0..2`).
2. Create `src/utils/biostatisticsEngine.ts` (pure, tested, zero external libs) computing:
   - 4-domain `2×2` accuracy (`Ref_Target_Acuity_Refractive`, `Strabismus`, `Ptosis`, `External_Eye`) with exact **Clopper-Pearson 95% CIs**, `PPV/NPV`, `LR+/LR−`, sensitivity analyses (pure acuity `>0.30` excluding IOD; excluding untestable), and `Auto-CV vs. Tap Caliper` stratification.
   - Continuous non-parametric **ROC AUC** (95% CI) on `Smart_LogMAR_Worse`.
   - App vs. 6m Wall Snellen agreement: symmetric pure-acuity `Cohen's κ` & `McNemar`, continuous **`ICC(3,1)`** absolute agreement, and **`Bland–Altman` (`Mean Bias ± 1.96 SD`)** noting the structural `+0.02 LogMAR` step-rounding offset, plus paired acuity-only time savings (`ΔT_acuity`).
   - WHO referral pathway metrics (attendance, Government Eyewear Workshop dispensing rate, median `Days_to_Dispensing`, True Loss vs Transfer/Dropout) and descriptive Examiner `SUS` summary.
3. Integrate `biostatisticsEngine.ts` into `MasterDatabaseAndStatistics.tsx` and `AdminDashboard.tsx` with clean, uncluttered tabs and 4 distinct export buttons (`79-var SPSS`, `12-var SUS`, `10% QA`, and Supervisor-Only `80-var Linking`).
4. Add fixture-based statistical unit tests proving 100% mathematical accuracy. Run `npm run lint`, `npm run build`, `npm run test:unit`. Update `docs/PROGRESS_LOG.md`, then STOP and present Plan-Before-Code for Phase 5.
```

---

## Prompt 5 — Execute Phase 5 (Step 3 Camera Redesign, Modular Refactor, Responsive UI & Guide v6.4)

```text
Read `AGENTS.md`, `docs/ALBASAR_V64_MASTER_DEVELOPMENT_PLAN.md` (Section 3 & Phase 5), and `docs/PROGRESS_LOG.md`.
Present Plan-Before-Code for Phase 5, then upon approval implement:
1. Completely fix and redesign Step 3 Camera & Biometry (`OcularBiometryStation.tsx`, decomposed into clean subcomponents ≤400 lines each):
   - Pre-check `window.isSecureContext`, enforce a **350 ms Camera2 HAL release cooldown** between `track.stop()` and `startCamera()`, implement the **3-tier constraint fallback** (`1280×960@30` → `1280×720` → `{ facingMode }` → `video: true`), dispose all burst canvases (`width=0; height=0`) immediately after analysis, and translate every browser `DOMException` into calm, actionable Arabic guidance (zero raw English errors like `Could not start video source` or `Server could not run`).
   - Build the calm, professional 3-state viewfinder UI: SVG oval dual-eye alignment guide, top 3-pill live status bar (light, stability, flash), thumb-friendly bottom dock (`≥48px` targets), clean post-capture review with 3 balanced buttons (`اعتماد القياس`, `تعديل يدوي`, `إعادة الالتقاط`), and complete camera hide when `Consent_Flash_Photo === 0`.
2. Modularize `src/App.tsx` (extract hooks & step containers so no new/refactored module exceeds ~400 lines), prune dead styles in `src/index.css`, and ensure balanced typography, calm low-fatigue medical colors, and smooth RTL responsiveness across `360px`, `390px`, `412px`, `768px`, and `1440px`.
3. Polish workflow continuity:
   - Add 12-school selector (`SCH-01..12` + `PILOT-01`) + permuted-block randomization card + declined child-assent STARD counter in Station A.
   - Make `WashoutTimer` (`120 s`) a clear transition card between Station B and Station C.
   - Update `CDSSAndEmpathySimulator.tsx` to display accurate `Blur_Card_Tier 0–3` without premature 48-hour promises.
4. Synchronize `trainingContent.ts`, `InteractiveStudentTrainingModal.tsx`, and `guide.template.html` verbatim with Protocol v6.4 (`12` schools, `N=540`, `5` students `1+2+2`, `>0.30` cutoff, RAM-only privacy, classical CV wording).
5. Run `npm run lint`, `npm run build`, and `npm run test:unit`. Update `docs/PROGRESS_LOG.md`, then STOP and present Plan-Before-Code for Phase 6.
```

---

## Prompt 6 — Execute Phase 6 (Gate 2 Full Automated Release Verification)

```text
Read `AGENTS.md`, `docs/ALBASAR_V64_MASTER_DEVELOPMENT_PLAN.md` (Phase 6), and `docs/PROGRESS_LOG.md`.
Build and execute `npm run verify:v64` covering:
1. `tsc --noEmit` (0 errors) and `vite build` (verifying `dist/sw.js`, `dist/manifest.json`, `dist/manifest.webmanifest`).
2. Complete unit test suite: `> 0.30` WHO cutoff, `Blur_Card_Tier 0–3`, WHO `88` → blank `SysMis`, exact 79 SPSS column headers, zero `Child_Name` in analytical export, `AES-GCM` QR encryption/tamper rejection, and exact statistical validation (`2×2`, `Clopper-Pearson`, `κ`, `McNemar`, `ICC(3,1)`, `Bland–Altman`, `ROC AUC`).
3. Playwright mobile & desktop E2E suite:
   - Complete 4-step exam in **Offline / Airplane Mode**.
   - Forensic storage check confirming **0 eye photos** in IndexedDB, localStorage, and network requests, and **0 `Child_Name`** in localStorage drafts or analytical CSV.
   - `PHCCVerificationPage` blinding check confirming Station B/C scores are hidden from `phcc_verifier`.
   - Step 3 camera error-state fallback & `Consent_Flash_Photo = 0` skip verification.
   - `0 px` horizontal overflow check at `360px`, `390px`, `412px`, `768px`, and `1440px`.
4. Generate a concise `docs/GATE2_VERIFICATION_REPORT_v6.4.md` with exact pass/fail evidence and update `docs/PROGRESS_LOG.md` to `COMPLETE`.
```

---

## Quick Continuation Prompt (Use Between Sessions)

```text
Read `AGENTS.md`, `docs/ALBASAR_V64_MASTER_DEVELOPMENT_PLAN.md`, and `docs/PROGRESS_LOG.md`.
Resume from the next incomplete Phase in `docs/PROGRESS_LOG.md`. Present your Plan-Before-Code first and pause for my approval before modifying files.
```
