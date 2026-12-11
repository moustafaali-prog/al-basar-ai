import React, { useMemo } from 'react';
import { QrCode, ShieldCheck, X } from 'lucide-react';

import { encodeQr, qrMatrixToSvgPath } from '../utils/qrEncoder';
import {
  handoffGenderLabel,
  serializeHandoffToken,
  type StudentHandoffToken,
} from '../utils/handoffToken';

interface StudentHandoffQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  token: StudentHandoffToken | null;
}

/**
 * Shows the purified hand-off QR code.
 *
 * The code contains the study code and the demographic fields only — never an
 * acuity value, never a red-flag answer, never a name.
 */
export const StudentHandoffQrModal: React.FC<StudentHandoffQrModalProps> = ({
  isOpen,
  onClose,
  token,
}) => {
  const matrix = useMemo(() => {
    if (!isOpen || !token) return null;
    try {
      return encodeQr(serializeHandoffToken(token));
    } catch {
      return null;
    }
  }, [isOpen, token]);

  if (!isOpen || !token) return null;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/80 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <QrCode size={18} aria-hidden="true" />
            رمز تسليم التلميذ
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            aria-label="إغلاق رمز التسليم"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {matrix ? (
          <div className="mx-auto w-fit rounded-2xl border border-slate-200 bg-white p-3">
            <svg
              width={240}
              height={240}
              viewBox={`0 0 ${matrix.size} ${matrix.size}`}
              shapeRendering="crispEdges"
              role="img"
              aria-label={`رمز QR للتلميذ ${token.childId}`}
            >
              <rect width={matrix.size} height={matrix.size} fill="#ffffff" />
              <path d={qrMatrixToSvgPath(matrix)} fill="#0f172a" />
            </svg>
          </div>
        ) : (
          <p className="py-6 text-center text-xs text-amber-700">
            تعذّر توليد الرمز. تأكد من إدخال كود التلميذ.
          </p>
        )}

        <dl className="mt-4 grid grid-cols-2 gap-2 text-[11px] text-slate-600">
          <div className="rounded-lg bg-slate-50 px-2 py-1.5">
            <dt className="text-slate-400">الكود</dt>
            <dd className="font-mono font-bold text-slate-800">{token.childId || '—'}</dd>
          </div>
          <div className="rounded-lg bg-slate-50 px-2 py-1.5">
            <dt className="text-slate-400">المدرسة</dt>
            <dd className="font-mono font-bold text-slate-800">{token.schoolId || '—'}</dd>
          </div>
          <div className="rounded-lg bg-slate-50 px-2 py-1.5">
            <dt className="text-slate-400">العمر</dt>
            <dd className="font-bold text-slate-800">{token.ageMonths} شهراً</dd>
          </div>
          <div className="rounded-lg bg-slate-50 px-2 py-1.5">
            <dt className="text-slate-400">النظارة</dt>
            <dd className="font-bold text-slate-800">{token.wearsGlasses === 1 ? 'نعم' : 'لا'}</dd>
          </div>
        </dl>

        <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-2 text-[11px] font-bold text-emerald-800">
          <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          رمز مُنقّى: كود التلميذ والبيانات السكانية فقط — بلا نتائج فحص ولا أعلام سريرية.
        </p>
        <p className="mt-1 text-[11px] text-slate-500">
          الجنس: {handoffGenderLabel(token.gender)} · المخطط: {token.chartMode}
        </p>
      </div>
    </div>
  );
};
