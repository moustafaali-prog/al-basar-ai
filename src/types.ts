export interface AcuityStep {
  snellen: string;
  logmar: number;
  mm: number; // Height in mm at 2.0m distance
}

export type WHOYesNoUnknown = 'YES' | 'NO' | 'UNKNOWN';
export type WHOSpectaclesStatus = 'NONE' | 'DISTANCE' | 'NEAR' | 'UNKNOWN';
export type WHOVisionStatus = 'PASS' | 'REFER' | 'UNTESTABLE';

/** WHO handbook pre-screen responses. These are history flags, not diagnoses. */
export interface WHOPreScreenResponses {
  childAssent: 'YES' | 'NO';
  diabetes: WHOYesNoUnknown;
  eyePainOrSevereItch: WHOYesNoUnknown;
  parentVisionConcern: WHOYesNoUnknown;
  parentHearingConcern: WHOYesNoUnknown;
  teacherVisionConcern: WHOYesNoUnknown;
  learningConcern: WHOYesNoUnknown;
  spectacles: WHOSpectaclesStatus;
  hearingAids: WHOYesNoUnknown;
}

export type WHOPreScreenDraft = {
  [Key in keyof WHOPreScreenResponses]: WHOPreScreenResponses[Key] | '';
};

/** Separate WHO-style school screen record; never substituted into the 6m/2m study endpoints. */
export interface WHOScreeningAssessment {
  examinerId: string;
  startedAt: string;
  completedAt: string;
  chartMethod: 'HOTV_MATCHING_CARD' | 'TUMBLING_E_DIRECTION';
  chartDistanceM: number;
  odTopCorrect: number | null;
  odBottomCorrect: number | null;
  osTopCorrect: number | null;
  osBottomCorrect: number | null;
  odStatus: WHOVisionStatus | null;
  osStatus: WHOVisionStatus | null;
  externalEyeScreenCompleted: boolean;
  externalEyeFindings: string[];
  externalEyeOther: string;
}

export interface StudentScreeningRecord {
  Child_ID: string;
  Child_Name?: string;
  Examiner_ID: string;
  /** Full triple name of the examiner on duty (e.g. "أحمد محمد علي"). */
  Examiner_Full_Name?: string;
  /** Stable per-device identifier used to attribute every record. */
  Device_ID?: string;
  /**
   * Supabase account that owns this row (`auth.uid()`).
   * Set on upload; populated when an admin pulls the whole dataset.
   */
  Owner_ID?: string;
  /** Optional local sync metadata; not persisted to Supabase. */
  _syncStatus?: 'pending' | 'synced';

  /** Independent station identities and completion times; optional for older records. */
  Paper_Examiner_ID?: string;
  Paper_Started_At?: string;
  Paper_Completed_At?: string;
  Smart_Examiner_ID?: string;
  Smart_Started_At?: string;
  Smart_Completed_At?: string;

  /* ------------------------------------------------------------------ *
   * Protocol v6.4 — official column mirrors (Table 8). The legacy fields
   * above remain the storage contract; these mirrors carry the official
   * names used by the 79-variable SPSS export.
   * ------------------------------------------------------------------ */
  /** Official #03: Station B (paper 6 m) examiner id. */
  Examiner_ID_Paper?: string;
  /** Official #04: Station C (smart 2 m) examiner id. */
  Examiner_ID_AI?: string;
  /** Official #11: examination timestamp (mirrors Examination_Date). */
  Exam_Date_Time?: string;
  /** Official #20: vision-screening consent (mirrors Parental_Consent). */
  Consent_Vision?: number;
  /** Official #24: recorded biological sex (mirrors Gender). */
  Biological_Sex?: string;
  /** Official #25: baseline spectacle use (mirrors Wears_Glasses). */
  Baseline_Spectacle_Use?: number;
  /** Official #30: known diabetes (WHO pre-screen; 1/0, null = unknown). */
  Pre_Has_Diabetes?: number | null;
  /** Official #31: acute eye pain or severe itching (1/0, null = unknown). */
  Pre_Eye_Pain_Itching?: number | null;
  /** Official #32: parent or teacher vision concern (1/0, null = unknown). */
  Pre_Parent_Teacher_Concern?: number | null;
  /** Official #33–35: paper station LogMAR mirrors (Snellen6m_*). */
  Snellen6m_LogMAR_OD?: number | null;
  Snellen6m_LogMAR_OS?: number | null;
  Snellen6m_LogMAR_Worse?: number | null;
  /** Official #36: paper station recorded WHO code 88 for either eye. */
  Snellen6m_Untestable_Flag?: number;
  /** Official #37: paper referral at the strict 6/12 tier. */
  Snellen6m_Refer_6_12?: number;
  /** Official #39: paper station stopwatch seconds. */
  Snellen6m_Time_Sec?: number;
  /** Official #49: net inter-ocular reflex asymmetry in mm (v6.4 name). */
  Hirschberg_Nasal_Asym_mm?: number | null;
  /** Official #50: Hirschberg_Nasal_Asym_mm * 15 prism diopters (v6.4 name). */
  Hirschberg_Prism_Delta?: number | null;
  /** Official #57–60: WHO 2025 Sec 3.4 external-eye binary flags. */
  Ext_Eyelid_Crust_Pus?: number | null;
  Ext_Watery_Discharge?: number | null;
  Ext_Conjunctival_Redness?: number | null;
  Ext_Corneal_Haziness?: number | null;
  /** Official #61: local asthenopia checklist score (0–5, exploratory). */
  Local_Asthenopia_Score?: number | null;
  Parental_Consent: number; // 1 = Yes, 0 = No
  /**
   * IRB Option A: explicit consent for the local flash/eye photo. `1` only when
   * the guardian consented and the examiner opted in; `0` skips camera capture
   * in Step 3 and stores `null` for the computer-vision ocular measurements.
   */
  Consent_Flash_Photo?: 0 | 1;
  Child_Assent?: 'YES' | 'NO';
  Examination_Date: string; // ISO string
  School_Name: string;
  School_Sector: string; // "حكومي حضري" | "حكومي ريفي" | "أهلي"
  Grade_Level: number; // 1 to 6
  Age_Years: number; // 5 to 14
  Gender: string; // "ذكر" | "أنثى"
  Wears_Glasses: number; // 0 = No, 1 = Yes
  WHO_PreScreen?: WHOPreScreenResponses;
  WHO_Screening?: WHOScreeningAssessment;
  /** Separate WHO pathway result; excluded from the study's 6m-vs-2m agreement endpoint. */
  WHO_Referral_Flag?: number;
  Crossover_Sequence: string; // "ورقي (6m) ← رقمي (2m)" or "رقمي (2m) ← ورقي (6m)"

  // Station 1: Paper Wall Chart (6m)
  Paper_Snellen_OD: string;
  Paper_LogMAR_OD: number | null;
  Paper_Snellen_OS: string;
  Paper_LogMAR_OS: number | null;
  /** Worse-seeing eye = Math.max(OD, OS) for valid numeric LogMAR; primary unit of analysis (Murdoch et al.). */
  Paper_LogMAR_Worse?: number | null;
  Paper_Time_Sec: number;
  /** Binary referral at the WHO (2025) 6/12 cutoff: STRICTLY LogMAR > 0.30. Code 88 (untestable) always = 1. */
  Paper_Referral: number; // 0 = pass (at or better than 6/12), 1 = fail (worse than 6/12) or untestable
  /** Snellen 6m acuity referral at the 6/9 (LogMAR > 0.18) tier, or untestable. */
  Snellen6m_Refer_6_9_5?: number;
  /** Paper station recorded the WHO untestable code (88) for either eye. */
  Paper_Untestable_Flag?: number;
  /** Why the paper station could not be tested: 0 = not applicable, 1 = child cooperation, 2 = technical failure. */
  Paper_Untestable_Reason?: number;

  // Station 2: Smart Mobile Screening (2m)
  Smart_Snellen_OD: string;
  Smart_Acuity_OD_Below_Test_Range?: boolean;
  Smart_LogMAR_OD: number | null;
  Smart_Snellen_OS: string;
  Smart_Acuity_OS_Below_Test_Range?: boolean;
  Smart_LogMAR_OS: number | null;
  /** Worse-seeing eye = Math.max(OD, OS) for valid numeric LogMAR; primary unit of analysis (Murdoch et al.). */
  Smart_LogMAR_Worse?: number | null;
  Smart_IOD_LogMAR: number | null; // Inter-ocular difference (null when either eye is untestable/invalid)
  Smart_Time_Sec: number;
  /** Smart acuity referral at the 6/12 tier (worse eye LogMAR >= 0.30 or untestable). */
  Smart_Acuity_Refer_6_12?: number;
  /** Smart acuity referral at the 6/9.5 tier (worse eye LogMAR >= 0.20 or untestable). */
  Smart_Acuity_Refer_6_9_5?: number;
  /** Smart station recorded the WHO untestable code (88) for either eye. */
  Smart_Untestable_Flag?: number;
  /** Why the smart station could not be tested: 0 = not applicable, 1 = child cooperation, 2 = technical failure. */
  Smart_Untestable_Reason?: number;

  // Station 2-B: Ocular Biometry & Hirschberg
  /** Net inter-ocular reflex asymmetry in mm (i.e., difference between the two corneal reflex positions,
   *  documented after the fixed 0.5 mm Angle-Kappa adjustment). Not a single-eye decentration value.
   *  `null` when flash-photo consent was refused or no valid measurement exists. */
  Hirschberg_Asym_mm: number | null;
  /** Hirschberg_Asym_mm * 15 (approx. 15 prism diopters per mm); referral at >= 15Δ or MRD1_Min_mm < 2.5. */
  Hirschberg_Prism_Diopters: number | null;
  MRD1_Min_mm: number | null; // Margin reflex distance
  Triage_Ocular_Flag: number; // 0 = no coded model flag, 1 = Hirschberg flag, 2 = MRD1 flag, 3 = both
  /** Capture provenance of the AI biometry reading: 1 = Auto, 2 = Retake, 3 = Manual Tap Fallback. */
  AI_Quality_Flag?: number;
  /** 0 = camera skipped (no flash-photo consent); otherwise mirrors AI_Quality_Flag. */
  CV_Capture_Method?: number;

  // Asthenopia Checklist Score (0 to 5)
  Asthenopia_Score: number;

  // Final Clinical Decision Support
  Final_Triage_Referral: number; // 0 = no coded model referral flag, 1 = model referral flag
  /**
   * Composite model referral at the 6/12 tier, computed from the **smart**
   * acuity + ocular biometry + external-eye flags + WHO pre-screen only.
   * The paper station never enters this flag.
   */
  AlBasar_Composite_Refer_6_12?: number;
  /** Operational referral actually issued = Snellen6m_Refer_6_12 OR AlBasar_Composite_Refer_6_12. */
  Actual_Referral_Issued?: number;
  /** Model category only. Legacy time-based values remain readable for existing records. */
  Referral_Urgency: 'MODEL_NO_FLAG' | 'MODEL_REVIEW' | 'MODEL_PRIORITY' | 'ROUTINE' | 'PHCC_2WEEKS' | 'URGENT_48H';
  Referral_PHCC: string;
  /** Visit-2 audit categories (4 protocol categories):
   *  0 = غير محال (Not Referred)
   *  1 = راجع المركز الصحي الحكومي (Attended Public PHCC)
   *  2 = راجع عيادة خاصة (Attended Private Care)
   *  3 = متسرب حقيقي بعد شهر (True 1-Month Referral Loss) */
  FollowUp_Status: number;
  /** Visit-2 audit: 0 = لم يستلم نظارة, 1 = تم وصف وتجهيز النظارة من المركز الحكومي. */
  Spectacles_Prescribed_Fitted?: number;
  Gold_Standard_Confirmed?: number; // 0 = reference negative, 1 = reference positive, 99 = not entered
  /** Free-text fields must reflect the approved independent reference procedure. */
  Gold_Standard_Method?: string;
  Gold_Standard_Examiner_ID?: string;
  Gold_Standard_Date?: string;
  Gold_Standard_Criteria?: string;
  Gold_Standard_Masked?: 'YES' | 'NO' | 'UNKNOWN';
  /** Legacy field: IRB Option A no longer stores eye photos in Supabase (always null on write). */
  Eye_Photo_URL?: string;

  /* ------------------------------------------------------------------ *
   * Protocol v5.2 — provenance / environment (auto-captured)
   * ------------------------------------------------------------------ */
  /** Stable, non-identifying school code used for cluster analysis. */
  School_ID?: string;
  /** Device model (auto-detected, e.g. "Samsung SM-A125F"). */
  Device_Model?: string;
  /** Operating-system version (auto-detected). */
  OS_Version?: string;
  /** Browser version (auto-detected). */
  Browser_Version?: string;
  /** Application build label, e.g. "v5.2". */
  App_Build_Version?: string;
  /** Computer-vision engine label, e.g. "ocularImageAnalysis-v5.2-classical". */
  CV_Engine_Version?: string;
  /** Operator who performed the physical screen calibration. */
  Calibration_Date_Operator?: string;
  /** 1 when a valid physical calibration session backs this record. */
  Calib_Session_Valid?: number;
  /** Pixels per millimetre measured during calibration. */
  Calib_pxPerMM?: number | null;
  /** Testing distance in metres (2.0 m smart station / 6.0 m paper station). */
  Testing_Dist_m?: number | null;
  /** Ambient light in lux (optional environmental reading). */
  Ambient_Lux?: number | null;
  /** Screen luminance in cd/m² (optional environmental reading). */
  Screen_Luminance_cd_m2?: number | null;
  /** Screening coverage mode of the school session (FULL / PARTIAL). */
  School_Coverage_Mode?: string;

  /* ------------------------------------------------------------------ *
   * Protocol v5.2 — consent / demographics / randomization
   * ------------------------------------------------------------------ */
  /** Age in months (derived from the selected age in years). */
  Age_Months?: number;
  /** Spectacle baseline before screening: NONE / DISTANCE / NEAR / UNKNOWN. */
  Baseline_Spectacle_Source?: string;
  /** Counterbalanced randomization block sequence (A/B). */
  Random_Block_Seq?: string;
  /** Examination period label for the AI-assisted screening wave. */
  Exam_Period_AI?: string;
  /** Optotype chart + age rule actually used at the smart station. */
  Optotype_Chart_AgeRule?: string;

  /* ------------------------------------------------------------------ *
   * Protocol v5.2 — acuity / timers
   * ------------------------------------------------------------------ */
  /** Stopwatch seconds for the smart acuity station only (Step 2). */
  Smart_Acuity_Time_Sec?: number;
  /** Stopwatch seconds for smart acuity + ocular biometry (Steps 2 + 3). */
  Smart_Total_Time_Sec?: number;

  /* ------------------------------------------------------------------ *
   * Protocol v5.2 — computer vision / triage
   * ------------------------------------------------------------------ */
  /** 1 when the CV reading flags strabismus (Hirschberg asymmetry). */
  CV_Strabismus_Flag?: number;
  /** 1 when the CV reading flags ptosis (low MRD₁). */
  CV_Ptosis_Flag?: number;
  /** Number of failed/repeated capture attempts before a usable photo. */
  CV_Failure_Retry_Count?: number;
  /** Counselling-card blur tier (Protocol v6.4): 0=none, 1=mild, 2=moderate, 3=severe/urgent. */
  Blur_Card_Tier?: number;

  /* ------------------------------------------------------------------ *
   * Protocol v5.2 — reference standard domains
   * 0 = Negative, 1 = Positive, 2 = Indeterminate, 8 = N/A, 9 = Not verified
   * ------------------------------------------------------------------ */
  /** ID of the ophthalmologist who performed the reference examination. */
  Ref_Specialist_ID?: string;
  Ref_Target_Acuity_Refractive?: number;
  Ref_Target_Strabismus?: number;
  Ref_Target_Ptosis?: number;
  Ref_Target_External_Eye?: number;

  /* ------------------------------------------------------------------ *
   * Protocol v6.4 — granular Visit-2 follow-up
   * ------------------------------------------------------------------ */
  /** 0=Not Referred, 1=Attended, 2=Refused, 3=Unable to Contact, 4=Pending, 5=True Loss. */
  FollowUp_Attendance_Status?: number;
  /** 0 = none, 1 = public PHCC, 2 = private ophthalmologist, 3 = school nurse. */
  FollowUp_Provider_Type?: number;
  /** 1 when the diagnostic work-up was completed. */
  FollowUp_Diagnostic_Done?: number;
  /** 0=Enrolled, 1=Transferred, 2=Dropped out (legacy 0/1 records stay readable). */
  FollowUp_Transfer_Dropout_Flag?: number;
  /** Number of documented phone contact attempts (0–3). */
  FollowUp_Phone_Attempts?: number;
  /** 1 when the Tier-2 cycloplegic refraction was performed. */
  Tier2_Cycloplegic_Done?: number;
  /** 1 when spectacles were prescribed at the follow-up visit. */
  Spectacles_Prescribed?: number;
  /** 0=No, 1=Gov Workshop, 2=Workshop In-Production, 3=Private. */
  Spectacles_Dispensed_Source?: number;
  /** Days between the screening and the dispensing of the spectacles. */
  Days_to_Dispensing?: number | null;
  /** 0=Regular, 1=Repeating, 2=Dropout. Legacy Arabic free-text stays readable. */
  Academic_Status_Note?: number | string;
}

/**
 * 10% blinded duplicate QA exam row (Protocol v6.4) — exported through
 * `albasar_specialist_qa.csv` (9 columns, UTF-8 BOM, no Child_Name).
 */
export interface SpecialistQADuplicateRecord {
  School_ID: string;
  Child_ID: string;
  Primary_Specialist_ID: string;
  QA_Specialist_ID: string;
  QA_Exam_Date: string;
  QA_Ref_Target_Acuity_Refractive: number;
  QA_Ref_Target_Strabismus: number;
  QA_Ref_Target_Ptosis: number;
  QA_Ref_Target_External_Eye: number;
}

export interface SupervisorSaveResult {
  /** True when the complete edit is safely stored in the local dataset. */
  saved: boolean;
  /** True only after the complete edit was accepted by Supabase. */
  cloudSynced: boolean;
  /** Human-readable release/migration status for the supervisor UI. */
  message: string;
}

export interface CalibrationData {
  pxPerMM: number;
  referenceType: 'CARD_85_6' | 'RULER_50';
  referenceLengthMM: number;
  sliderPixelWidth: number;
  estimatedDPI: number;
  lastCalibratedDate: string;
  /** True only after the displayed reference has been physically matched on this device. */
  isCalibrated?: boolean;
  /** Viewing distance for optotype scaling in meters. WHO 2025 supports 2.0m and 3.0m */
  testingDistanceMeters?: number;
}

export interface SUSResponse {
  scores: number[]; // 1 to 5 for 10 questions
  totalScore: number;
  grade: string;
  evaluatorRole: string;
}

export interface SUSEvaluationRecord {
  id: string;
  examinerId: string;
  examinerName: string;
  phccOrHospital: string;
  role: string;
  evaluationDate: string;
  answers: number[]; // 10 items (1-5)
  susScore: number; // 0 to 100
  grade: string;
  acceptability: string;
  notes?: string;
}

export interface DiagnosticKPIs {
  totalN: number;
  paperCompleteN: number;
  smartCompleteN: number;
  pairedN: number;
  // Cohen's Kappa between Conventional Paper (6m) and Smart Mobile (2m)
  kappa: number | null;
  kappaInterpretation: string;
  observedAgreement: number; // Po percentage
  expectedAgreement: number; // Pe percentage
  // 2x2 contingency Paper vs Smart
  contingencyPaperSmart: {
    bothRefer: number;      // a
    paperOnly: number;      // b
    smartOnly: number;      // c
    bothNormal: number;     // d
  };
  // Gold Standard Validation Metrics
  goldEvaluatedN: number;
  sensitivity: number | null; // TP / (TP + FN) %
  specificity: number | null; // TN / (TN + FP) %
  ppv: number | null;         // TP / (TP + FP) %
  npv: number | null;         // TN / (TN + FN) %
  accuracy: number | null;    // (TP + TN) / Total %
  sensitivityCI95: [number, number] | null;
  specificityCI95: [number, number] | null;
  ppvCI95: [number, number] | null;
  npvCI95: [number, number] | null;
  verifiedRate: number | null;
  // 2x2 contingency Smart vs Gold
  contingencySmartGold: {
    tp: number;
    fp: number;
    fn: number;
    tn: number;
  };
  // Time efficiency
  timedN: number;
  meanTimeSavedSec: number | null;
}
