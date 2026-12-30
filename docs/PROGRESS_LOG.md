# Al-Basar AI (v6.4) — Live Implementation Progress Log

**Target Project Path:** `C:\Users\a\Documents\Default Project\ai eye\CODE5`
**Protocol Baseline:** Harmonized Protocol v6.4 (`12` primary schools, `N = 540`, `5` nursing students `1+2+2`, `> 0.30 LogMAR` WHO 6/12 cutoff, Option A-RLS RAM-only eye photos)
**Current Active Phase:** Phase 6 — **COMPLETE ✅** (Gate 2 automated release verification passed on 2026-12-29; see `docs/GATE2_VERIFICATION_REPORT_v6.4.md`)
**Last Updated:** 2026-12-29

| Phase | Scope | Status | Files Changed | Verification (`lint` / `build` / `test:unit` / `verify`) | Open Notes |
|---|---|---|---|---|---|
| **Phase 1** | Repo cleanup, `public/` Offline PWA, Option A-RLS (`RAM-Only`), PIN hash, AES-GCM QR, `v6.4` tags | `DONE ✅` | See Session 1 below | All 4 gates **PASS** (2026-12-28) | `.env.local` kept local/ignored; secrets documented for GitHub Actions |
| **Phase 2** | `protocolV64.ts` frozen SSOT, strict `>0.30` math, station-separated LogMAR maps, `Blur_Card_Tier 0–3`, official 79-column SPSS engine, `BAB-001..540` + permuted blocks, v6.4 Visit-2 enums | `DONE ✅` | See Session 2 below | All 4 gates **PASS** (2026-12-28) | Official 79-column schema table recorded in master plan §6 |
| **Phase 3** | Supabase schema v6.4 (`eye_photo_url` NULL-locked, `screening-photos` dropped, `pre_*`/`ext_*` columns, domain CHECKs), `sus_evaluations` + `specialist_qa_duplicates` + RLS, blinded `phcc_verifier` SECURITY DEFINER RPCs, IndexedDB sync outbox (30s→16min backoff) | `DONE ✅` | See Session 3 below | All 4 gates **PASS** (2026-12-28) | RPC pair is the ONLY `phcc_verifier` pathway; outbox never touches `localStorage` |
| **Phase 4** | Blinded `PHCCVerificationPage` (RPC-based), `biostatisticsMath.ts` + `biostatisticsEngine.ts` (4-domain `2×2`, exact Clopper-Pearson, LR±, ROC AUC, `κ`, McNemar exact/Edwards, `ICC(A,1)`, Bland–Altman), 4 CSV exports, QA + Visit-2 skip + AAPOS controls | `DONE ✅` | See Session 4 below | All 4 gates **PASS** (2026-12-28) | Law-9 budgets verified (≤350 lines/module); PHCC never writes records directly |
| **Phase 5** | Step 3 camera fallback ladder + `useOcularCamera` + Arabic errors + RAM disposal, Station A registry/block/consent controls, 120s washout card, Training Guide v6.4 sync, `App.tsx` hooks decomposition (4 hooks), capture review bar | `DONE ✅` | See Session 5 below | All 4 gates **PASS** (2026-12-29) | 4 hooks wired (records/session/draft/cloud); guide rebuilt clean; CP CI tightened to ±0.0005 |
| **Phase 6** | Gate 2 Automated Release Verification (`npm run verify:v64` + Playwright offline/privacy/blinding/overflow E2E) & Release Report | `COMPLETE ✅` | See Session 6 below | All gates **PASS** (2026-12-29): `lint`, `build`, `test:unit`, `verify`, `verify:v64`, `test:e2e` | `docs/GATE2_VERIFICATION_REPORT_v6.4.md`; E2E **148/148 PASS**; `v6.4` Git tag freeze still pending final commit |

---

## Session 0 — Prompt 0 Audit Snapshot (Pre-Phase 1)

- Source docs were provided inside `albasar_v64_opencode_setup/` and copied to canonical root paths (`AGENTS.md`, `docs/ALBASAR_V64_MASTER_DEVELOPMENT_PLAN.md`, `docs/OPENCODE_STEP_BY_STEP_PROMPTS.md`, `docs/PROGRESS_LOG.md`).
- Repository state audited against Section 2 of the master plan; verified defects are listed in the Session 0 report. All six phases remained `PENDING`.
- No application source, schema, PWA, or test files were modified during Prompt 0.

---

## Session 1 — Phase 1 Implementation (2026-12-28)

### 1. Repository cleanup & `.gitignore`

- Deleted root bloat: `ai eye v9.zip`, `tmp-dev.log`, `tmp-dev-err.log`, `fetch_pediatric_ai_studies.py`, generated root `guide.html` (the served `public/guide.html`, `guide.template.html`, and `scripts/build-guide.mjs` were preserved because the UI links to `guide.html`), plus the duplicated `albasar_v64_opencode_setup/` folder and `.zip`.
- Deleted `83` tracked temporary artifacts total, including `scripts/.*` hidden probe files/screenshots, `scripts/.ui-preview/`, `scripts/debug-*.mjs`, `scripts/make_audit.mjs`, `scripts/Release-v52-Report.md`, and `scripts/verify-v52-release.mjs`; retained `.unit-probe.ts`, `verify-v52-release.ts`, `verify-v53-mobile-e2e.mjs`, and build/assets generators.
- `.gitignore` extended to ignore `*.zip`, `/guide.html`, `albasar_v64_opencode_setup/`, and transient `scripts/.*` (with `!scripts/.unit-probe.ts`); `.env.local` remains ignored and was **never tracked** in Git (`git ls-files .env.local` empty), so no `git rm --cached` was required.

### 2. Offline PWA (`public/sw.js`)

- Cache upgraded from legacy v39 to **`albasar-v64`**; old `albasar-*` caches are removed on activate; `SKIP_WAITING` message listener and `clients.claim()` retained.
- Install precaches the app shell HTML, local JS/CSS, **every Vite `manifest.json` entry (including lazy station chunks, CSS, and self-hosted `.woff2` fonts)**, `manifest.webmanifest`, SVG/PNG icons, and local assets.
- Same-origin GET asset requests are cache-first; navigations are network-first with offline cache fallback.
- **Cross-origin requests (e.g. `*.supabase.co`) are never intercepted or cached**: the fetch handler returns immediately for `url.origin !== self.location.origin` (network-only pass-through), so cloud sync stays online-only and local screening never depends on third-party responses.

### 3. IRB Option A-RLS (`RAM-Only` eye photos + PII-free drafts)

- `src/utils/eyePhotoStore.ts` replaced with a purge-only guard: no `saveEyePhoto`/`getEyePhoto`/`deleteEyePhoto` and no write/read API; `purgeLegacyEyePhotoStore()` deletes the legacy `albasar_eye_photos` IndexedDB (`deleteDatabase`) and is invoked on app boot in `src/App.tsx`.
- Removed all eye-photo persistence calls from `src/App.tsx` (draft autosave, commit, PWA update reload, sign-out/clear session); eye frames remain strictly in transient RAM.
- `src/utils/screeningDraft.ts` upgraded to draft `v2` (`albasar_active_draft_v2`) with an explicit persistence allowlist: `childName` and `hasDraftPhoto` are no longer part of the draft type/state and are stripped on save/load. Legacy `albasar_active_draft_v1` and stray `albasar_active_draft_*` keys are purged on load/save/clear. `Child_Name` remains in React session RAM only and is written only when committing a record.

### 4. Security hardening

- **Supervisor PIN (Law 8):** added `src/utils/supervisorPin.ts` (salted SHA-256 verification, constant-time hex comparison, fail-closed on missing/malformed config) and `scripts/hash-supervisor-pin.mjs` (generates random salt + hash, or accepts a supplied PIN). `CalibrationModule.tsx` no longer contains `const SUPERVISOR_PIN = '2026'`; it verifies via `verifySupervisorPin()` with Arabic error states (unconfigured / network/browser error / wrong PIN). An authenticated Supabase `admin` session (server-trusted `app_metadata.role`) unlocks calibration via the `isAdmin` prop passed from `App.tsx` (`isAdminSession = cloudUser?.role === 'admin'`).
  - Hash env format: **`sha256:<salt>:<64 lowercase hex>`** = `SHA-256("<salt>:<pin>")`. Colons are used instead of `$` because Vite's dotenv expands `$name` sequences in env values (confirmed in production bundle).
  - Generated a new random local PIN hash and 32-byte base64 handoff secret into `.env.local` (local only) and documented generation + GitHub Actions secrets in `README.md` and `.env.example`.
- **Handoff QR (`src/utils/handoffToken.ts`):** always **AES-GCM-256** authenticated encryption (`ALB64.v1.<base64url iv>.<base64url ciphertext>`), key derived via HKDF-SHA256 from `VITE_HANDOFF_TOKEN_SECRET` + **local calendar date** `YYYY-MM-DD`; verification accepts `today ± 1 day` (local noon date arithmetic to avoid DST/UTC midnight issues). Strict 6-key allowlist (`childId`, `schoolId`, `ageMonths`, `gender`, `chartMode`, `wearsGlasses`) validated on both build and parse. When `VITE_HANDOFF_TOKEN_SECRET` is absent, a deterministic offline fallback key keeps QR generation working with a development-only `console.warn`. `QRScannerModal.tsx` handles `ALB64.` envelopes, shows a clear Arabic error for invalid/expired/tampered tokens, and rejects unencrypted JSON handoff tokens containing `sig`/`Child_Name`/`childName`. `RegistrationAndPaperStation.tsx` catches async token failures safely.
- Fixed stray Chinese character in `App.tsx` (`但` → `لكن`).

### 5. Version tags

- `src/utils/deviceEnvironment.ts`: `APP_BUILD_VERSION = 'v6.4'`.
- `src/utils/ocularImageAnalysis.ts`: `CV_ENGINE_VERSION = 'ocularImageAnalysis-v6.4-classical'`.
- `src/App.tsx` dynamic-import fallback updated to `'ocularImageAnalysis-v6.4-classical'`.

### 6. Tests & verification tooling

- Added `scripts/phase1-v64-tests.ts` and wired it into `scripts/.unit-probe.ts`; covers SW cache/precache/pass-through, manifest RTL/icons, `.gitignore`/cleanup, AES-GCM round-trip/tamper/wrong-key/date-window/plaintext-rejection/fallback, draft sanitization & legacy purge, eye-photo store purge-only API, salted PIN verification/fail-closed/admin bypass, version tags, typo fix, and zero photo persistence calls in `App.tsx`.
- Updated `scripts/verify-v52-release.ts`: expects `albasar-v64`, verifies `dist/manifest.webmanifest` and SW cross-origin pass-through, and now properly fails the run when unit tests fail.

### 7. Verification gates (all passed on 2026-12-28)

| Gate | Command | Result |
|---|---|---|
| TypeScript | `npm run lint` (`tsc --noEmit`) | **PASS** — 0 errors |
| Production build | `npm run build` (`vite build`) | **PASS** — includes `dist/sw.js`, `dist/manifest.json`, `dist/manifest.webmanifest`, `dist/index.html`, 5 local `.woff2` assets |
| Unit tests | `npm run test:unit` (`tsx scripts/.unit-probe.ts`) | **PASS** — all legacy clinical/sync groups + all Phase 1 v6.4 groups |
| Release verification | `npm run verify` (`tsx scripts/verify-v52-release.ts`) | **PASS** — all checks green (incl. SW cache `albasar-v64`, cross-origin pass-through, `dist/manifest.webmanifest`) |

### 8. Notes / handoff to Phase 2

- No Phase 2+ scope was modified: thresholds (`>= 0.30`), `Blur_Card_Tier`, 79-column mapping, `BAB-001..540`, Supabase schema/RLS, PHCC blinding, camera redesign, and `App.tsx` decomposition remain untouched for their phases.
- Pre-existing uncommitted work in the workspace (e.g., self-hosted fonts, `PHCCVerificationPage.tsx`, `supervisorProtocol.ts`, other modified components) was preserved and not reverted.
- Local `.env.local` (ignored) contains `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPERVISOR_PIN_HASH`, and `VITE_HANDOFF_TOKEN_SECRET`. For CI/GitHub builds, add the latter two as repository **Actions secrets** and expose them to the build step as `VITE_SUPERVISOR_PIN_HASH` / `VITE_HANDOFF_TOKEN_SECRET` env vars (documented in `README.md`).
- Ready to present **Phase 2 Plan-Before-Code** and wait for explicit user approval before any Phase 2 edits.

---

## Session 2 — Phase 2 Implementation (2026-12-28)

### 1. Frozen single source of truth — `src/constants/protocolV64.ts` (NEW)

- All Law-5 thresholds frozen: `WHO_6_12_FAIL_GT=0.30`, `APP_6_95_FAIL_GT=0.20`, `PAPER_6_9_FAIL_GT=0.18`, `URGENT_LOGMAR_GTE=0.80`, `IOD_GTE=0.20`, `STRABISMUS_MM_GTE=1.0`, `PTOSIS_MRD1_LT=2.5`, `ASTHENOPIA_GTE=3`; WHO sentinel `WHO_UNTESTABLE_CODE=88`; approved urgent wording `URGENT_REVIEW_WORDING_AR` (no 48-hour promise).
- Station-separated maps: `PAPER_LOGMAR_MAP` (`6/36=0.78, 6/18=0.48, 6/9=0.18`, strict `>` rules) vs `SMART_LOGMAR_MAP`/`SMART_ACUITY_LADDER` (`6/18=0.50, 6/9.5=0.20, 6/7.5=0.10`).
- WHO Sec 3.4 external-eye model: exactly 4 official flags (`EXT_EYELID_CRUST_PUS`, `EXT_WATERY_DISCHARGE`, `EXT_CONJUNCTIVAL_REDNESS`, `EXT_CORNEAL_HAZINESS`) + legacy alias mapping.
- Visit-2 enums: Attendance `0..5`, Transfer/Dropout `0..2`, Dispensed Source `0..3`, Phone attempts `0..3`, Academic `0..2`, Ref-Target `0/1/2/8/9` (with Arabic labels + legacy text mapping).
- School registry (Table 10): `SCH-01..12` + `PILOT-01` with `resolveSchoolId()` (Arabic-normalized, provisional SCH-08..12 flagged for Gate 4); participant frames `BAB-001..540` / `PILOT-001..040`; randomization seed `20261227`, block sizes `[4,6]`, age strata `6–8`/`9–12`; deterministic FNV-1a + mulberry32 PRNG primitives.

### 2. Clinical decision engine — `src/utils/clinicalDecision.ts` (NEW)

- `classifyClinicalDecision()` keeps its legacy signature; standard referral now uses **strict** `worst > 0.30`; `Local_Asthenopia_Score` is fully decoupled from the referral verdict (exploratory only); external flags resolve through the official v6.4 ids with legacy fallbacks.
- Urgent copy replaced with «أولوية مراجعة عاجلة بأقرب وقت ممكن وفق مسار دائرة صحة بابل» — zero "48 ساعة" strings in `clinicalDecision.ts`, `CDSSAndEmpathySimulator.tsx`, `trainingContent.ts`, `InteractiveStudentTrainingModal.tsx`, `AdminDashboard.tsx`.
- `computeBlurCardTier()` implements `Blur_Card_Tier 0–3` exactly per Law 5 (tier 3 includes corneal haziness, diabetes, eye pain/itch, strabismus ≥ 1.0 mm, ptosis MRD1 < 2.5 mm, and untestable 88).

### 3. Official SPSS engine — `src/utils/spssExport.ts` (NEW)

- Exact 79 Table-8 columns in order (`OFFICIAL_SPSS_COLUMNS`, `SPSS_VARIABLE_COUNT=79`), UTF-8 BOM, `null`/`NaN`/`88` → blank SysMis in every continuous LogMAR/IOD column; zero `Child_Name`/`Eye_Photo_URL`.
- Legacy→official adapters (`Examiner_ID_Paper`, `Exam_Date_Time`, `Consent_Vision`, `Biological_Sex`, `Baseline_Spectacle_Use`, `Snellen6m_*`, `Hirschberg_Nasal_Asym_mm`, `Hirschberg_Prism_Delta`, `Local_Asthenopia_Score`, `Pre_*`, `Ext_*` derivation from Step-3 findings).
- `generateSPSS_CSV(records, { includeChildName: true })` = supervisor-only 80-column linking mode; `generateLinkingMatchingCSV()` kept as deprecated alias; `generateSpecialistQA_CSV()` emits the frozen 9-column `albasar_specialist_qa.csv` header.
- `academicStatusToCode()` / `attendanceStatusToCode()` map legacy sentinels (8/9) and Arabic free-text to the v6.4 domains (unknown → SysMis).

### 4. Acuity math & identity — `src/utils/acuityMath.ts`, `src/utils/recordIdentity.ts`

- `acuityMath.ts` re-exports the frozen constants under legacy names (no duplicated thresholds), resolves paper labels through `PAPER_LOGMAR_MAP` and smart labels through `SMART_LOGMAR_MAP`, and adds `paperSnellenToLogmar()`.
- Strict rules: `smartAcuityRefer6_12(od, os, iod?)` (IOD ≥ 0.20 included), `smartPureAcuityRefer6_12()` (symmetric κ/McNemar endpoint), `smartAcuityRefer6_9_5` (`> 0.20`), `snellen6mRefer6_9_5` (`> 0.18`), `paperReferral6_12` (`> 0.30`); `calculateDiagnosticMetrics()` now compares the symmetric pure-acuity endpoints with strict cutoffs.
- `recordIdentity.ts`: frame `BAB-001..540` (zero-padded generation) + `PILOT-001..040`; legacy parity helper kept `@deprecated`; new deterministic `permutedBlockSequence()` / `crossoverAssignmentForParticipant()` / `randomBlockSeqLabel()` / `ageGroupForYears()` (stratified by `School_ID` × age group, seed 20261227).

### 5. Record schema & integration

- `src/types.ts`: official v6.4 mirror fields (`Examiner_ID_Paper/AI`, `Exam_Date_Time`, `Consent_Vision`, `Biological_Sex`, `Baseline_Spectacle_Use`, `Pre_*`, `Snellen6m_*`, `Hirschberg_Nasal_Asym_mm/Prism_Delta`, `Ext_*`, `Local_Asthenopia_Score`), `Academic_Status_Note: number | string`, `SpecialistQADuplicateRecord`, v6.4 Visit-2 doc comments.
- `src/App.tsx` commit: writes the official mirrors + Pre/Ext flags, `smartAcuityRefer6_12(..., iod)`, `computeBlurCardTier`, permuted-block `Random_Block_Seq`, Arabic `Crossover_Sequence` labels, `Examination_Date === Exam_Date_Time`; no longer seeds `FollowUp_Attendance_Status: 9` (Visit-2 codes stay system-missing until the supervisor enters them); `generateNextId`/`handleChildIdChange` assign the crossover via the stratified permuted-block engine.
- `OcularBiometryStation.tsx`: Step-3 external-eye chips are exactly the 4 WHO Sec 3.4 flags; strabismus/ptosis thresholds imported from the frozen constants.
- `RegistrationAndPaperStation.tsx`: paper chips aligned to the Station-B ladder (`6/9` replaces smart-only `6/9.5`/`6/7.5`).
- `AdminDashboard.tsx` / `MasterDatabaseAndStatistics.tsx` / `PHCCVerificationPage.tsx`: Visit-2 selectors rebuilt on the v6.4 domains (attendance 0–5, transfer/dropout 0–2, dispensing 0–3 official labels, phone 0–3, academic 0–2 numeric); legacy 8/9 sentinels coerce to unset; PHCC label→NaN bug fixed by value/label pairs.
- `supervisorProtocol.ts`: validators enforce the v6.4 domains while tolerating legacy Arabic academic notes; `clinicalRecordInvariants.ts` nulls the official mirror columns under the same 88/consent-0 rules; `recordMerge.ts` accepts the official mirror columns; `deviceEnvironment.ts` resolves `School_ID` through the registry (hash fallback preserved). `supabase/schema.sql` and `mapRecordToSupabaseRow` keys untouched (Test 14 green).

### 6. Tests & docs

- Added `scripts/phase2-v64-tests.ts` (wired into `scripts/.unit-probe.ts`): frozen thresholds, station-separated maps, strict referral rules (incl. 6/12=PASS, IOD, pure-acuity helper), blur tiers 0–3, CDSS wording/asthenopia decoupling, exact 79-column header contract, legacy adapters, 88→SysMis, linking 80/QA 9 exports, Visit-2 validator domains, participant frames, permuted-block determinism/balance/stratification, registry resolution, and source-level wording invariants. `.unit-probe` Test 12 updated to `Hirschberg_Nasal_Asym_mm`.
- `docs/ALBASAR_V64_MASTER_DEVELOPMENT_PLAN.md`: new **Section 6 — Protocol v6.4 Frozen Schema (Phase 2 Baseline)** recording the thresholds, the official 79-column table, auxiliary exports, the school registry, Visit-2 domains and blur tiers for Phases 3–6.

### 7. Verification gates (all passed on 2026-12-28)

| Gate | Command | Result |
|---|---|---|
| TypeScript | `npm run lint` (`tsc --noEmit`) | **PASS** — 0 errors |
| Production build | `npm run build` (`vite build`) | **PASS** — clean bundle incl. `dist/sw.js`, `dist/manifest.json`, `dist/manifest.webmanifest` |
| Unit tests | `npm run test:unit` (`tsx scripts/.unit-probe.ts`) | **PASS** — legacy clinical/sync groups + Phase 1 groups + all Phase 2 v6.4 groups |
| Release verification | `npm run verify` (`tsx scripts/verify-v52-release.ts`) | **PASS** — all checks green (SW `albasar-v64`, cross-origin pass-through, dist artifacts) |

### 8. Notes / handoff to Phase 3

- `supabase/schema.sql` remains untouched by design; Phase 3 must add the v6.4 columns (`examiner_id_paper`, `examiner_id_ai`, `pre_*`, `ext_*`, `local_asthenopia_score`, numeric duration guards, `0..5`/`0..2`/`0..3` CHECK constraints), drop `screening-photos`, add `sus_evaluations` + `specialist_qa_duplicates`, the `phcc_verifier` role/RLS masking, and the offline outbox — consuming the frozen definitions in `src/constants/protocolV64.ts` and master-plan §6 verbatim.
- `standaloneHtml.ts` (offline PHCC fallback page) still embeds its legacy v5.2 copy of the metrics/export code; it is intentionally out of Phase 2 scope and must be revisited in Phase 4 (biostatistics) / Phase 5 (guide sync).
- `guide.template.html` still contains legacy 48-hour wording — scheduled for the Phase 5 Training Guide sync.
- Phase 3+ must not start before the user approves the Phase 3 Plan-Before-Code.

---

## Session 3 — Phase 3 Implementation (2026-12-28)

### 1. Supabase schema v6.4 — `supabase/schema.sql` (Phase 3 section)

- **Eye photo retirement (Decision أ):** `eye_photo_url` column kept but locked with `chk_ssr_eye_photo_url_null CHECK (eye_photo_url IS NULL)`; the `screening-photos` bucket and ALL six `storage.objects` policies are deleted (`delete from storage.objects/buckets`) — zero bucket creation, zero photo grants remain.
- **No duplicate examiner columns (Decision ج):** `paper_examiner_id` / `smart_examiner_id` reused everywhere; `examiner_id_paper`/`examiner_id_ai` are never created (asserted by test).
- **New v6.4 columns (Decision ج):** `pre_has_diabetes`, `pre_eye_pain_itching`, `pre_parent_teacher_concern`, `ext_eyelid_crust_pus`, `ext_watery_discharge`, `ext_conjunctival_redness`, `ext_corneal_haziness`, `local_asthenopia_score` (create-table + `add column if not exists`).
- **Durations:** all four `*_time_sec` columns are `numeric`; a conditional DO block converts legacy `smart_acuity_time_sec`/`smart_total_time_sec` integers.
- **`academic_status_note`:** converted text → integer (0/1/2) with a safe Arabic-text USING mapping; CHECK `in (0,1,2)`.
- **Domain CHECKs (after out-of-domain sentinel neutralisation 8/9→NULL):** attendance `0..5`, transfer/dropout `0..2`, phone attempts `0..3`, dispensing `0..3`, `blur_card_tier` `0..3`, local asthenopia `0..5`, Pre/Ext binary flags.
- **Blinding:** `is_phcc_verifier()` reads `app_metadata.role` ONLY; the records SELECT/UPDATE policies explicitly add `and not public.is_phcc_verifier()` (direct pathway closed).
- **SECURITY DEFINER RPC pair (`set search_path = public`, guard `is_phcc_verifier() OR is_albasar_admin()`):**
  - `get_phcc_blinded_roster(p_school_id text default null)` — 100% verification roster returning identity + Visit 1/2 reference fields ONLY; never exposes any Station B/C score, `actual_referral_issued` or `blur_card_tier`; `visit2_eligible` flag appears only after `gold_standard_confirmed in (0,1)`.
  - `submit_phcc_verification(...)` — updates ONLY reference/Visit-2 columns (COALESCE merge), domain-guards every code, recomputes `gold_standard_confirmed` exactly like the client, and can never touch a school screening measurement.
- **New tables + RLS:** `public.sus_evaluations` (id PK, `q1..q10` CHECK 1..5, owner/admin select-insert-update, admin-only delete, `anon` revoked, `set_updated_at` trigger) and `public.specialist_qa_duplicates` (`child_id` PK = natural idempotency key, `chk_qa_target_codes` 0/1/2/8/9, reference-officials-only policies).

### 2. `supabase/quick-migration.sql` (Phase 3 section, idempotent)

- Adds the 8 v6.4 columns; converts `academic_status_note` text→integer safely; NULLs out-of-domain Visit-2 sentinels BEFORE the CHECKs; scrubs `eye_photo_url` (`UPDATE ... SET eye_photo_url = NULL`) BEFORE adding the CHECK (order asserted by test); retires the bucket/policies; recreates the blinded record policies; creates the helper functions and both v6.4 tables (RPC bodies referenced from schema.sql).

### 3. `src/utils/supabaseClient.ts` — complete sync layer

- Mapper emits the 8 new columns plus domain-guarded Visit-2 codes (`toSafeDomainInt`) — legacy sentinel `9`/out-of-range values become SQL NULL so the CHECKs can never reject a sync (zero `22P02`); `academic_status_note` emits the integer code (legacy Arabic text maps via `academicStatusToCode`).
- Reverse mapper reads the new columns (SQL NULL preserved) and re-applies `normalizeClinicalRecordInvariants` on every cloud read.
- `sus_evaluations` sync: `mapSusEvaluationToRow` / `upsertSusEvaluation` / `fetchSusEvaluations` (answers 1..5 guarded; `owner_id` omitted so the server default `auth.uid()` fills it — RLS-safe).
- `specialist_qa_duplicates` sync: `mapSpecialistQaToRow` / `upsertSpecialistQaDuplicate` / `fetchSpecialistQaDuplicates` (target codes CHECK-safe).
- Blinded RPC wrappers: `fetchPhccBlindedRoster(schoolId?)` + `submitPhccVerification(submission)`.
- Outbox API: `enqueueRecordSync` / `enqueueSusSync` / `enqueueSpecialistQaSync` / `flushSyncOutbox` (backoff-aware, auth errors stay local, schema-mismatch errors stay queued) / `getOutboxPendingCount` / `listSyncOutbox` / `clearSyncOutbox`.

### 4. `src/utils/syncOutbox.ts` (NEW — Decision ب)

- IndexedDB store `albasar_sync_outbox_db` (store `outbox`, keyPath `id`); **never** `localStorage` (5 MB quota + `Child_Name` leak path — asserted by test); `createMemoryOutboxStore()` for Node tests and the no-IndexedDB fallback.
- Exponential backoff `30s → 60s → … → 16min cap` (`OUTBOX_BACKOFF_BASE_MS/MAX_MS`); idempotent by `kind:payloadKey` (re-enqueue refreshes the payload, preserves backoff history, never duplicates); `takeDueOutboxEntries` / `markOutboxSucceeded` / `markOutboxFailed` / `clearOutbox`; three entity kinds `record` / `sus` / `specialist_qa`.

### 5. Application wiring

- `supabaseAuth.ts`: `CloudRole` now includes `phcc_verifier`; exported `roleFromAppMetadata()` (single trusted mapping) + `isPhccVerifierUser()`; `examinerProfile.ts` and `CloudAuthModal.tsx` cache/propagate the new role (role is still never chosen client-side).
- `App.tsx`: `effectiveRole` widened; outbox pending count state + refresh; **reconnect drains the outbox**; `syncLocalRecordsToCloud` enqueues non-auth per-record failures and flushes the outbox after every sync; CloudSettingsPanel receives `outboxPending`.
- `CloudSettingsPanel.tsx`: calm status line «متصل / دون إنترنت · X سجل قيد الانتظار».
- `NurseSUSScale.tsx` (SUS save → `enqueueSusSync`), `PHCCVerificationPage.tsx` + `AdminDashboard.tsx` (failed cloud push → `enqueueRecordSync` with an Arabic queued notice) — nothing is ever lost to a transient network error.

### 6. Tests & verification

- Added `scripts/phase3-v64-tests.ts` (wired into `scripts/.unit-probe.ts`): ~110 assertions across schema columns/CHECKs/photo retirement, blinded RPC guarantees (no Station B/C leakage, SECURITY DEFINER, search_path), SUS/QA tables + RLS, quick-migration ordering (NULL before CHECK), mapper domain guards, reverse-mapper invariants, SUS/QA row mappers, server-trusted roles, and the full outbox behaviour (backoff schedule, idempotency, no `localStorage`).
- Mapper keys now include the new columns → Test 14 (mapper ↔ schema) stays green automatically.

### 7. Verification gates (all passed on 2026-12-28)

| Gate | Command | Result |
|---|---|---|
| TypeScript | `npm run lint` (`tsc --noEmit`) | **PASS** — 0 errors |
| Production build | `npm run build` (`vite build`) | **PASS** — clean bundle incl. `dist/sw.js`, `dist/manifest.json` |
| Unit tests | `npm run test:unit` | **PASS** — legacy + Phase 1 + Phase 2 + all Phase 3 groups |
| Release verification | `npm run verify` | **PASS** — all checks green |

### 8. Notes / handoff to Phase 4

- The PHCC UI still uses the direct `upsertScreeningRecord` path; Phase 4 rewires `PHCCVerificationPage` onto the blinded RPC pair (`fetchPhccBlindedRoster` / `submitPhccVerification`) with the Visit-2 audit panel and the 10% QA toggle.
- `submit_phcc_verification` recomputes `gold_standard_confirmed` server-side; the client copy stays authoritative for the local (offline) path.
- Phase 4 must not start before the user approves the Phase 4 Plan-Before-Code.

---

## Session 4 — Phase 4 Implementation (2026-12-28)

### 1. Biostatistics math — `src/utils/biostatisticsMath.ts` (NEW, 304 lines, Law 9)

- **Clopper–Pearson EXACT 95% CI** via the regularised incomplete-Beta inverse (Lanczos log-Gamma + NR continued fraction + 80-step bisection) — NOT the Wilson approximation. Verified against closed-form edges (`0/20 → [0, 1−0.025^(1/20)]`, `20/20 → [0.025^(1/20), 1]`), the `88/100 → ≈[0.798, 0.933]` reference, and a strict-width check vs Wilson.
- **LR+/LR−** zero-safe (`null`, never `NaN`, when Se=1 or Sp=1); Se/Sp/PPV/NPV/accuracy helpers.
- **McNemar**: exact two-sided binomial for `b+c < 25`; Edwards continuity-corrected χ² for `b+c ≥ 25`; both matched to hand-computed references (0.03857 / ≈0.203).
- **ICC(A,1)** — two-way mixed, single measures, absolute agreement — with null/88 pairs excluded entirely; **Bland–Altman** (bias ± 1.96 SD) with the same exclusion; the +0.02 LogMAR ladder-offset note travels with the agreement block.
- **ROC AUC** (Mann–Whitney, ties ½) + Hanley–McNeil SE; `erfc` (A&S 7.1.26, nested Horner) + χ²(1) survival; median/percentile/IQR/mean/SD helpers.

### 2. Biostatistics engine — `src/utils/biostatisticsEngine.ts` (NEW, 341 lines, Law 9)

- **Domain 1** (acuity/refractive): composite `Smart_Acuity_Refer_6_12` (incl. IOD) 2×2 vs `Ref_Target_Acuity_Refractive`, with parallel sensitivity analyses (pure acuity, no-IOD, excluding untestable) + ROC over valid worse-eye LogMAR.
- **Domains 2/3** (strabismus/ptosis): `CV_Capture_Method = 0` (refused) and `4` (failed) excluded with explicit counts; Auto-CV (1/2) and Tap-Caliper (3) stratified separately.
- **Domain 4** (external eye): positives derived from the four `Ext_*` flags; untested children stay system-missing.
- Reference buckets 0/1 evaluable · 2 indeterminate · 8 N/A · 9/absent all reported (never silently dropped).
- Paper↔smart agreement (symmetric pure acuity, station-specific maps), κ, McNemar, ICC/BA, ΔT median + Smart total-time p90; referral-pathway M&E (attendance 0..5 counts, gov dispensing rate, median days, true-loss vs transfer/dropout); SUS summary (n/Mean/SD/Median/IQR); QA agreement summary.

### 3. SUS examiner export — `src/utils/spssExport.ts`

- `generateSUS_Examiner_CSV` (UTF-8 BOM) with the **exact 12-column header** `Examiner_ID, Q1..Q10, SUS_Total_Score`; answers domain-guarded 1..5 (invalid → blank), score 0..100.

### 4. Blinded PHCC submission path — `PHCCVerificationPage.tsx` + `src/utils/phccSubmission.ts` (NEW, 283 lines)

- **Decision (أ) implemented**: the page uses `fetchPhccBlindedRoster` / `submitPhccVerification` as its ONLY cloud pathway (no `upsertScreeningRecord` anywhere in the page); offline submissions queue through the `phcc_verification` outbox kind and drain on reconnect.
- **Blinding for ALL roles**: the PVA/UVA reveal toggle is gone — Station B/C scores are never rendered; the header is a fixed «التعمية مفعّلة دائماً» marker; cloud-only roster rows are structurally masked (`cloudRowToDisplayRecord` carries no scores).
- **10% QA controls**: `QA_Specialist_ID ≠ Primary_Specialist_ID`, `SPEC-01..05` format validation, live Arabic error preview, QA upsert (cloud) or outbox queue (offline); QA count + agreement rate shown in the statistics dashboard.
- **AAPOS (2022) helper**: optional raw clinical entry (OD/OS Sph/Cyl/Axis with computed `SE = Sph + Cyl/2`, BCVA, Cover Δ, clinical MRD₁, anterior/red-reflex) producing advisory code suggestions — direct code entry is never blocked.
- **Visit-2 skip rule**: `FollowUp_Attendance_Status = 0` zeroes the dependent fields (visual + submission) and keeps `Days_to_Dispensing = null`; new diagnostic-done control added.
- Fixed the mixed-language label → «هل الفحص المرجعي معمّى عن نتائج المدرسة؟».

### 5. Statistics dashboard + exports

- `MasterDatabaseAndStatistics.tsx`: full engine panel (4 domains with 2×2 + CP CIs + LR±, capture-exclusion counts, Auto/Tap split, agreement block with the offset note, pathway, SUS, QA agreement) + two new export buttons (`albasar_sus_examiner.csv`, `albasar_specialist_qa.csv`) alongside the 79-var and 80-var linking sheets; cloud SUS/QA enrichment when a session exists (offline-first).
- `AdminDashboard.tsx`: the same two export buttons (SUS 12 / QA 9); `NurseSUSScale.tsx` exposes `loadLocalSusEvaluations()` for both dashboards.

### 6. Tests & verification

- Added `scripts/phase4-v64-tests.ts` (wired into `.unit-probe.ts`): ~90 assertions — CP closed-form/reference/wider-than-Wilson, LR zero-safe, McNemar exact/Edwards switch + reference p-values, ICC/BA exclusion semantics, ROC reference AUCs, engine stratification + 88 exclusion + pathway counts, SUS CSV exact header, QA/skip/AAPOS/SE helpers, source-level blinding & RPC controls, and the Law-9 line budgets.
- Phase 3 source assertion updated to the Phase 4 PHCC path (`enqueuePhccVerificationSync`).

### 7. Verification gates (all passed on 2026-12-28)

| Gate | Command | Result |
|---|---|---|
| TypeScript | `npm run lint` (`tsc --noEmit`) | **PASS** — 0 errors |
| Production build | `npm run build` (`vite build`) | **PASS** — clean bundle incl. `dist/sw.js`, `dist/manifest.json` |
| Unit tests | `npm run test:unit` | **PASS** — legacy + Phases 1–4 all green |
| Release verification | `npm run verify` | **PASS** — all checks green |

### 8. Notes / handoff to Phase 5

- `guide.template.html` and `trainingContent.ts` still carry legacy 48-hour wording and parity/randomization text — Phase 5 Training Guide sync must bring them to Protocol v6.4 verbatim.
- Step 3 camera redesign (350ms HAL cooldown, 3-tier constraints, RAM canvas disposal, Arabic DOMException translator) and the `App.tsx` / `OcularBiometryStation.tsx` decomposition remain Phase 5 scope.
- The school-selector + permuted-block display in Station A is a Phase 5 UI item (the engine already exists in `recordIdentity.ts`).
- Phase 5 must not start before the user approves the Phase 5 Plan-Before-Code.

---

## Session 5 — Phase 5 Implementation (2026-12-29)

### 0. Phase 4 math re-verification
- Clopper–Pearson 95% CI for `88/100` re-checked: the engine returns `[0.79976, 0.93643]` (exact Beta-inverse). The Phase 4 test expectation was tightened from `[0.798, 0.933] ±5e-3` to the exact reference `[0.7998, 0.9364] ±0.0005`. Implementation was already correct; only the test tolerance/expected values were adjusted.

### 1. Step 3 camera redesign — `src/utils/cameraFallback.ts` (NEW) + `src/hooks/useOcularCamera.ts` (NEW)
- `cameraFallback.ts`: frozen 4-tier constraint ladder (`1280×960@30 → 1280×720 → { facingMode } → { video: true }`), `CAMERA_RELEASE_COOLDOWN_MS = 350` (+ `releaseCameraCooldown` with injectable sleep), `isCameraAvailable()` secure-context gate, `describeCameraError()` calm Arabic translator (zero raw English such as "Could not start video source" / "Server could not run"), `releaseCanvas()` / `releaseObjectUrl()` RAM-disposal helpers.
- `useOcularCamera.ts`: owns the stream lifecycle (ladder loop + 350 ms HAL cooldown + 12 s per-attempt permission timeout + secure-context gate + Arabic errors), three calm states (`idle/starting/live/error`), facing toggle, torch/zoom, hard unmount cleanup. Returns a boolean from `start()`.
- `OcularBiometryStation.tsx`: rewired to the hook (`streamReadyRef` bridge runs track config + stability monitor + auto-torch); `sampleVideoLuminance` now disposes its transient canvas; capture card gained a **state-2 post-capture review bar** with exactly three ≥48px balanced buttons (اعتماد القياس / تعديل يدوي / إعادة الالتقاط) + `capture-review-bar` CSS. The consent-off (state 0) no-photo card and live preview (state 1) were already present.

### 2. Station A controls — `RegistrationAndPaperStation.tsx`
- School field replaced with a registry-driven `<select>` over `SCHOOL_REGISTRY` (SCH-01..12 + PILOT-01, provisional names flagged for Gate 4) + an out-of-register warning.
- Permuted-block label (`randomBlockSeqLabel`) displayed for the current child.
- Name-free verbal-assent decline counter (STARD flow register) added.

### 3. Washout transition card — `App.tsx`
- A clear mandatory 120 s visual-washout transition card (embedding `WashoutTimer`) rendered between Station B (paper) completion and Station C (smart) start, gated on `paperCompletedAt && !smartCompletedAt`.

### 4. `App.tsx` hooks decomposition (Law 1 — behaviour-preserving)
- Extracted and wired **four** hooks (verbatim logic moves, no station-sequence/behaviour change):
  - `useRecordsStore` — records state + IndexedDB/localStorage persistence + hydration migration.
  - `useScreeningSession` — sticky session persistence + server-trusted role derivation.
  - `useDraftAutosave` — draft refs + hydration + autosave + visibility/pagehide flush (exposes `hasLiveDraft`/`flushDraft` for the PWA-update guards).
  - `useCloudSync` — sync in-flight guard + syncing flag + outbox pending count + push/pull/outbox-drain orchestration (reads `recordsRef` to avoid stale closures).
- `App.tsx` keeps only orchestration/JSX; ~500 lines of inline logic moved out.

### 5. Training Guide v6.4 sync
- `trainingContent.ts`, `guide.template.html`: removed ID-parity crossover text, `101–460` frame, and all "48 ساعة" promises; restated `BAB-001..540` / `N = 540`, permuted-block randomization, and the approved urgent wording.
- Regenerated `public/guide.html` via `node scripts/build-guide.mjs` (4635 KB, 14 screenshots); verified clean of legacy/48h/parity/mixed-language artifacts.

### 6. Tests & verification
- Added `scripts/phase5-v64-tests.ts` (wired into `.unit-probe.ts`): camera ladder order + cooldown + Arabic error translation + RAM disposal, Station A registry/block/consent controls, washout card, and guide/training v6.4 sync (no 48h/parity/non-Arabic).
- Phase 4 CP-CI test tightened to ±0.0005 against the exact Beta-inverse reference.

### 7. Verification gates (all passed on 2026-12-29)

| Gate | Command | Result |
|---|---|---|
| TypeScript | `npm run lint` (`tsc --noEmit`) | **PASS** — 0 errors |
| Production build | `npm run build` (`vite build`) | **PASS** — clean bundle incl. `dist/sw.js`, `dist/manifest.json` |
| Unit tests | `npm run test:unit` | **PASS** — legacy + Phases 1–5 all green |
| Release verification | `npm run verify` | **PASS** — all checks green |

### 8. Notes / handoff to Phase 6
- The capture card's live preview (state 1) already exposes stability/torch/zoom/facing + shutter; the oval two-eye guide frame and the 3-indicator (lighting/stability/flash) top bar are optional polish for a later UI pass — the functional 3-state flow (consent-off card → live → review bar) is complete.
- `index.css` was extended (not pruned) in Phase 5 to avoid any risk to PHCC/Admin/mobile styles; a careful unused-class prune can ride along with Phase 6 if desired.
- Phase 6 (Gate 2 automated release verification + Playwright offline/privacy/blinding/overflow E2E + release report) must not start before the user approves the Phase 6 Plan-Before-Code.

---

## Session 6 — Phase 6 Implementation (2026-12-29)

### 1. Step 3 live-preview polish — `OcularBiometryStation.tsx` + `src/index.css`
- State 1 now renders a calm top bar with exactly three indicators (lighting / stability / flash), a clean oval two-eye guide SVG, and the distance hint `ضع العينين داخل الإطار · المسافة 0.8–1.0 م`.
- Added a balanced live dock (close / shutter / facing switch / native phone-camera fallback, plus optional torch/zoom) with ≥44px touch targets and Arabic error actions (`إعادة المحاولة` + `كاميرا الهاتف`).
- `src/index.css` was appended only (`.capture-live-topbar`, `.capture-live-chip`, `.capture-eye-guide`, `.capture-live-dock`, `.capture-dock-*`, `.capture-error-actions`); no unrelated pruning or style removal.

### 2. Gate 2 verification tooling
- `scripts/unit-v64-fixtures.ts` (NEW): 61 fixed-value fixtures for strict WHO 6/12 `>0.30`, exploratory 6/9.5, Blur tiers 0–3, WHO 88 → SysMis, exact 79-column schema, AES-GCM handoff round-trip/tamper rejection, 2×2 metrics, Clopper–Pearson, Cohen κ, McNemar exact/Edwards, ICC, Bland–Altman, and ROC AUC.
- `scripts/verify-v64-release.ts` (NEW): 40 static/build/artifact/fixture checks; wired `unit-v64-fixtures.ts` into `scripts/.unit-probe.ts`.
- `scripts/e2e-v64-release.mjs` (NEW): real Playwright E2E against the production `dist/` bundle through Vite preview on `127.0.0.1`.
- `package.json`: split `verify:v64` (fast static CI) and `test:e2e` (real browser E2E).

### 3. Real Playwright E2E coverage (148/148 PASS)
- Airplane Mode after `sw.js` activation (`albasar-v64`, 42 precached entries) + offline reload + offline local examiner identity.
- Two complete 4-step exams: `Consent_Flash_Photo=1` (live preview + upload) and `Consent_Flash_Photo=0` (camera UI completely hidden, measured CV fields blank SysMis, method/flags `0`).
- Step 3 live preview state 1: exactly 3 indicators, oval eye guide + 0.8–1.0 m hint, dock controls, real video track, no auto-capture, MediaStream release on close.
- IRB Option A forensics: zero eye-photo payloads in IndexedDB/localStorage/sessionStorage/network; zero `Child_Name` in active drafts and the 79-column analytical CSV; zero `Eye_Photo_URL`.
- PHCC blinding: always-on banner, blinded PVA/UVA marker, zero Station B/C field names/raw scores/prefilled LogMAR.
- Camera failure: forced `NotReadableError` produced calm Arabic text, zero raw English DOMException strings, 4-tier ladder retry, and native phone-camera fallback file chooser.
- Zero horizontal overflow at 360/390/412/768/1440px across key clinical screens; zero page/console errors.

### 4. Phase 6 UI fixes revealed by E2E
- `App.tsx`: PHCC overlay stacking raised to `z-[1000]` / `z-[1001]` so the full-screen blinded PHCC page is not covered by the app top bar.
- `App.tsx`: draft autosave cleanup wired (`clearDraft()` on record commit/reset).
- E2E registration helper now collapses the sticky school session panel before touching participant controls, matching real field workflow.

### 5. Verification gates (all passed on 2026-12-29)

| Gate | Command | Result |
|---|---|---|
| TypeScript | `npm run lint` (`tsc --noEmit`) | **PASS** — 0 errors |
| Production build | `npm run build` (`vite build`) | **PASS** — clean bundle incl. `dist/sw.js`, `dist/manifest.json`, `dist/manifest.webmanifest` |
| Unit tests | `npm run test:unit` | **PASS** — legacy + Phases 1–6 + Gate 2 fixtures all green |
| Release verification | `npm run verify` | **PASS** — all checks green |
| v6.4 static verification | `npm run verify:v64` | **PASS** — `ALL 40 v6.4 STATIC RELEASE CHECKS PASSED` |
| Real Playwright E2E | `npm run test:e2e` | **PASS** — `TOTAL: 148 checks · PASS 148 · FAIL 0` |

### 6. Release report & tag freeze
- Final report: `docs/GATE2_VERIFICATION_REPORT_v6.4.md` (literal command outputs, Gate 4 pending-requirements table, `v6.4` tag freeze status).
- Git state at verification: HEAD `576cc0c23729369aacd476b5b077fef765c172f8`; `git tag --list` returned no tags. Application version constants are frozen at `v6.4`, but no immutable `v6.4` Git tag has been created yet because the working tree still contains uncommitted Phase 1–6 changes.
- Gate 4 institutional/regulatory requirements remain pending post-study (empirical validation, MoH hosting/sovereignty, fleet device validation, registry interoperability, ministerial sign-off, provisional school names, and the no-48-hour-promise safeguard).
