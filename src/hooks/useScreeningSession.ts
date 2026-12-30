/**
 * Protocol v6.4 — Screening-session hook (Phase 5 decomposition).
 *
 * Owns the sticky school-session persistence (written once per session and
 * reused for the next child) and the server-trusted role derivation. This is
 * a verbatim move of the former inline `App.tsx` logic — no behaviour change
 * (Law 1). Per-child fields (ID, consent, acuity, ocular values) never enter
 * the session key.
 */
import { useEffect } from 'react';

import type { CloudAuthUser } from '../utils/supabaseAuth';
import { writeSessionContext } from '../utils/sessionContext';

export interface ScreeningSessionContext {
  schoolName: string;
  schoolSector: string;
  referralPHCC: string;
  examinerId: string;
  paperExaminerId: string;
  smartExaminerId: string;
  alternateExaminerId: string;
  gradeLevel: number;
}

export type EffectiveRole = 'admin' | 'examiner' | 'phcc_verifier';

export interface ScreeningSession {
  /** Server-trusted role from the Supabase JWT (`app_metadata.role`). */
  effectiveRole: EffectiveRole;
  isAdminSession: boolean;
  isPhccVerifierSession: boolean;
}

export function useScreeningSession(
  context: ScreeningSessionContext,
  cloudUser: CloudAuthUser | null,
): ScreeningSession {
  // Sticky school session: every session-level field is written once and
  // reused for the next child.
  useEffect(() => {
    writeSessionContext({
      schoolName: context.schoolName,
      schoolSector: context.schoolSector,
      referralPHCC: context.referralPHCC,
      examinerId: context.examinerId,
      paperExaminerId: context.paperExaminerId,
      smartExaminerId: context.smartExaminerId,
      alternateExaminerId: context.alternateExaminerId,
      gradeLevel: context.gradeLevel,
    });
  }, [
    context.schoolName,
    context.schoolSector,
    context.referralPHCC,
    context.examinerId,
    context.paperExaminerId,
    context.smartExaminerId,
    context.alternateExaminerId,
    context.gradeLevel,
  ]);

  // The role is never decided by the client: a signed-out device is an examiner.
  const effectiveRole: EffectiveRole = cloudUser?.role ?? 'examiner';
  return {
    effectiveRole,
    isAdminSession: effectiveRole === 'admin',
    isPhccVerifierSession: effectiveRole === 'phcc_verifier',
  };
}
