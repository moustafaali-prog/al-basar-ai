# AGENTS.md — Al-Basar AI (v6.4) Persistent Engineering & Clinical Rules

> **MANDATORY SESSION-START PROTOCOL (READ EVERY SESSION BEFORE ANY ACTION):**
> 1. Read this file (`AGENTS.md`) completely.
> 2. Read `docs/ALBASAR_V64_MASTER_DEVELOPMENT_PLAN.md` for exact architecture, clinical cutoffs, schema, and UI/UX specifications.
> 3. Read `docs/PROGRESS_LOG.md` (create it if missing) to determine the current active Phase, completed tasks, and pending verification gates.
> 4. NEVER guess, invent, or assume clinical thresholds, variable names, or database columns. Everything is frozen in Protocol v6.4 and documented in the master plan.

---

## 1. Project Identity & Clinical Mission

- **Application:** Al-Basar AI (`منظومة البصر AI`) — Offline-First Progressive Web Application (React 19 + TypeScript + Vite + Service Worker + IndexedDB + optional Supabase RLS sync).
- **Study:** *Diagnostic Accuracy and Referral Evaluation of an Offline Smartphone and Computer-Vision School Vision-Screening System (Al-Basar AI) in Hilla, Iraq: A Prospective Blinded Crossover Study* (Protocol **v6.4**).
- **Principal Investigator:** Dr. Moustafa A Al-Shammari, PhD, MSN, BSN (`م.د. مصطفى علي غازي الشمري — دكتوراه تمريض الأطفال`), Pediatric Health Nursing, College of Nursing, University of Babylon, Iraq.
- **Target Field Operation:** 12 primary schools in Hilla District (`SCH-01..12`, `N = 540`, `45` pupils/school, `648` consents) + 1 separate Pilot school (`PILOT-01`, `25` school pupils + `15` clinic cases), executed by 5 nursing students in fixed blinded stations (`1 Reception + 2 Paper 6m + 2 parallel Al-Basar AI lanes`) and verified same-day (`100%`) by 4–5 blinded PHCC vision specialists (`SPEC-01..05`).
- **Clinical Scope Boundary:** Al-Basar AI is a **non-commercial screening and triage aid**, NEVER an autonomous diagnostic medical device. Step 2 is a deterministic rule-based acuity ladder (NOT AI); Step 3 (`ocularImageAnalysis.ts`) is deterministic classical computer vision (NOT cloud/deep-learning AI).

---

## 2. Ten Non-Negotiable Engineering & IRB Laws

### Law 1 — Plan-Before-Code Gate
- Before editing or creating files (especially any task touching >2 files or schema/math/auth), present a concise **Plan-Before-Code** listing: exact files to create/modify/delete, line-budget estimates, schema/test impact, and verification commands.
- Wait for explicit user confirmation unless the user explicitly authorized the current Phase.

### Law 2 — 100% Offline-First & Zero External Dependencies (`Zero-CDN / Zero-Cloud-AI`)
- The complete 4-step clinical screening workflow (including Step 3 ocular camera capture & `ocularImageAnalysis.ts`) MUST run at **100% functionality in Airplane Mode** (zero internet, zero external CDNs, zero Google Fonts, zero WASM downloads, zero external AI APIs).
- `public/sw.js` MUST precache all lazy-loaded Vite chunks from `manifest.json` and support instant update (`SKIP_WAITING`).

### Law 3 — Strict IRB Option A-RLS Privacy (`RAM-Only` Eye Photos)
- **NEVER** store eye photographs in `localStorage`, `IndexedDB` (`albasar_eye_photos` MUST NOT be written to), `sessionStorage`, QR codes, or `Supabase Storage` (`screening-photos` bucket/policies MUST be removed).
- Step 3 camera frames exist **strictly in transient RAM** during analysis and MUST be explicitly released (`canvas.width = 0; canvas.height = 0; URL.revokeObjectURL(...)`) immediately on Step 3 exit or record commit.
- `Child_Name` is **strictly forbidden** inside QR codes, `localStorage` active drafts (`albasar_active_draft_*`), and the primary 79-variable SPSS export (`albasar_child_dataset.csv`). `Child_Name` exists ONLY in the RLS-protected clinical matching table (accessible solely to `admin` and `phcc_verifier` with school scores masked) and the supervisor-only 80-column linking export.

### Law 4 — Strict Blinding & Station Independence
- Station B (6m matte wall Snellen) scores MUST **NEVER** alter Station C (`AlBasar_Composite_Refer_6_12`) or Step 4 triage decisions.
- `PHCCVerificationPage` (`phcc_verifier` role) MUST **NEVER** display Station B (`Snellen6m_*`) or Station C (`Smart_*`, `CV_*`, `AlBasar_Composite_*`) screening results while the specialist enters Visit 1 reference exams (`Ref_Target_*`).
- Station A → Station B/C QR handoff tokens MUST be encrypted (`AES-GCM`) + authenticated and carry **ONLY**: `childId`, `schoolId`, `ageMonths`, `gender`, `chartMode`, `wearsGlasses` (zero `Child_Name`, zero acuity scores, zero red flags).

### Law 5 — Frozen Protocol v6.4 Clinical Thresholds (Single Source of Truth)
All clinical thresholds MUST be imported from `src/constants/protocolV64.ts` — NEVER duplicated or hardcoded across components:
- **WHO (2025) Primary 6/12 Failure Cutoff:** Strictly **`LogMAR > 0.30`** (passing `6/12` = `0.30` is **PASS = 0**; failing `6/12`, i.e., `≤ 6/18`, is **REFER = 1**). **NEVER use `>= 0.30`!**
- **Exploratory Thresholds:** App `6/9.5` failure = **`LogMAR > 0.20`** (`≤ 6/12`); Wall Snellen `6/9` failure = **`LogMAR > 0.18`** (exact logarithmic mapping: `6/36 = 0.78`, `6/18 = 0.48`, `6/9 = 0.18`).
- **Inter-Ocular Difference (IOD):** `|OD − OS| >= 0.20 LogMAR` (logged as amblyopia-risk indicator only; pure acuity `> 0.30` compared symmetrically with Station B in `κ` / McNemar).
- **Untestable Child (WHO Code `88`):** Mandatory referral (`Refer = 1`), `Untestable_Flag = 1`, and **`null` (exported as blank `SysMis`)** in EVERY continuous `LogMAR` and `IOD` column. NEVER average, subtract, or export numeric `88` in continuous columns.
- **Blur / Referral Card Tier (`Blur_Card_Tier` `0–3`):**
  - `0` = None (Pass all checks)
  - `1` = Mild (`6/18`, `IOD >= 0.20`, or non-urgent review flag)
  - `2` = Moderate (`6/24`)
  - `3` = Severe / Urgent Red Flag (`<= 6/36` [`>= 0.80 LogMAR`], corneal haziness, diabetes, acute eye pain/severe itching, or abnormal red reflex).
  - **NEVER** hardcode "48 hours" as a guaranteed promise on parent-facing cards before Gate 4 Babylon Health Directorate approval.
- **Classical CV Triage Cutoffs:** Strabismus flag at signed nasal-positive Hirschberg asymmetry `>= 1.0 mm` (`>= 15 Δ`, `HVID = 11.7 mm`); Blepharoptosis flag at `MRD1 < 2.5 mm`. Auto-CV (`CV_Capture_Method = 1/2`) MUST be tracked separately from Human-Assisted Tap Caliper (`3`).
- **External Eye (WHO 2025 Sec 3.4):** Exactly 4 binary flags (`Ext_Eyelid_Crust_Pus`, `Ext_Watery_Discharge`, `Ext_Conjunctival_Redness`, `Ext_Corneal_Haziness`).
- **Local Asthenopia Checklist:** 5 binary items (`Local_Asthenopia_Score`, `0–5`, exploratory review flag `>= 3/5`), strictly excluded from Domain 1 primary visual-acuity accuracy (`Smart_Acuity_Refer_6_12`).

### Law 6 — Exact Schema Alignment (79 Child + 12 SUS + Specialist QA)
- Primary analytical CSV (`albasar_child_dataset.csv`, UTF-8 BOM) MUST export the exact **79 Protocol v6.4 variables** (Table 8) with **zero `Child_Name`** and **zero `Eye_Photo_URL`**.
- Linked auxiliary files: `albasar_sus_examiner.csv` (`12` variables) and `albasar_specialist_qa.csv` (`10%` blinded duplicate specialist exams).
- Visit 2 validation domains (`supervisorProtocol.ts` + `schema.sql`):
  - `FollowUp_Attendance_Status`: `0..5` (`0=Not Ref, 1=Attended, 2=Refused, 3=Unable to Contact, 4=Pending, 5=True Loss`)
  - `FollowUp_Transfer_Dropout_Flag`: `0..2` (`0=Enrolled, 1=Transferred, 2=Dropped out`)
  - `Spectacles_Dispensed_Source`: `0..3` (`0=No, 1=Gov Workshop, 2=Workshop In-Production, 3=Private`)
  - `Academic_Status_Note`: `0..2` (`0=Regular, 1=Repeating, 2=Dropout`)
  - `Ref_Target_*`: `0, 1, 2, 8, 9`.
- Participant ID range: `BAB-001` to `BAB-540` (`N = 540`) across `SCH-01..12` + `PILOT-01`, with permuted-block randomization (block sizes `4` and `6`, reproducible seed) — NOT odd/even ID parity.

### Law 7 — Bulletproof Mobile Camera Capture & Arabic-Only Human UI
- NEVER display raw browser English exceptions (`Could not start video source`, `NotReadableError`, `Server could not run`, etc.) or corrupted non-Arabic characters (e.g., stray Chinese glyphs) to field examiners.
- Always check `window.isSecureContext` before `getUserMedia`, enforce a **350 ms hardware release cooldown** between `track.stop()` and `startCamera()` on Android Camera2 HAL, and implement a **3-tier constraint fallback** (`1280×960@30` → `{ facingMode: 'environment' }` → `video: true`) plus clean fallback to native camera file input and 1-tap `Tap Caliper`.
- All user-facing Arabic text must be clean, modern academic/clinical Arabic with **zero English jargon** in parent-facing screens and **zero visual clutter**.

### Law 8 — Security Hygiene & Zero Hardcoded Secrets
- NEVER commit `.env.local`, service keys, or hardcoded supervisor PINs (`const SUPERVISOR_PIN = '2026'` is forbidden — use SHA-256 salted hash configured via env/supervisor setup).
- Server-trusted roles (`admin`, `phcc_verifier`, `examiner`) come **exclusively** from Supabase JWT `app_metadata.role` — NEVER `user_metadata`.
- Numeric duration columns (`paper_time_sec`, `smart_time_sec`, `smart_acuity_time_sec`, `smart_total_time_sec`) MUST remain PostgreSQL `numeric` with safe finite coercion to prevent `22P02` sync errors.

### Law 9 — Modular Code Discipline & Visual-Fatigue-Free UI
- Target file size: **≤ 400 lines per new/refactored component/module**; **≤ 60 lines per function**. Break up `App.tsx` (`3,000` lines) and `OcularBiometryStation.tsx` (`2,527` lines) systematically in Phase 5.
- Responsive mobile-first layout verified at **`360px`, `390px`, `412px`, `768px`, and `1440px`** with **zero horizontal overflow**, touch targets **`≥ 44×44 px`**, calm high-contrast medical palette, and clean RTL directionality.

### Law 10 — Mandatory Verification Gate After Every Phase
No Phase may be marked complete in `docs/PROGRESS_LOG.md` until ALL of the following pass with zero errors:
1. `npm run lint` (`tsc --noEmit`) → **0 errors**.
2. `npm run build` (`vite build`) → **clean production bundle including `dist/sw.js` and `dist/manifest.json`**.
3. `npm run test:unit` → **100% green** (including new tests for the completed Phase).
4. Update `docs/PROGRESS_LOG.md` with exact files changed, tests passed, and readiness for the next Phase.

---

## 3. Canonical Documentation Map

| File Path | Purpose |
|---|---|
| `AGENTS.md` | Persistent rules & clinical invariants (auto-loaded every session) |
| `docs/ALBASAR_V64_MASTER_DEVELOPMENT_PLAN.md` | Root-cause audit, hidden pitfalls, 6-phase technical roadmap & PHCC comparison specs |
| `docs/OPENCODE_STEP_BY_STEP_PROMPTS.md` | Sequential Phase 1–6 execution prompts & continuation protocol |
| `docs/PROGRESS_LOG.md` | Live phase tracker updated by OpenCode after every completed phase |
