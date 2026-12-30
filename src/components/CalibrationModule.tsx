import React, { useState } from 'react';
import { Ruler, CreditCard, AlertTriangle, CheckCircle2, RotateCcw, Lock, Minus, Plus } from 'lucide-react';
import { CalibrationData } from '../types';
import { SNELLEN_LADDER } from '../utils/acuityMath';
import { verifySupervisorPin } from '../utils/supervisorPin';

interface CalibrationModuleProps {
  calibration: CalibrationData;
  onUpdateCalibration: (data: CalibrationData) => void;
  /** Server-trusted `admin` sessions may open the calibration lock directly. */
  isAdmin?: boolean;
}

export const CalibrationModule: React.FC<CalibrationModuleProps> = ({
  calibration,
  onUpdateCalibration,
  isAdmin = false,
}) => {
  /**
   * Supervisor PIN lock (local session unlock only). Once a physical calibration
   * has been saved, the module is locked so an examiner cannot accidentally
   * drift the optotype scale mid-session. The PIN is verified against the
   * salted SHA-256 hash in `VITE_SUPERVISOR_PIN_HASH`; authenticated `admin`
   * sessions may bypass it when needed.
   */
  const [unlocked, setUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinChecking, setPinChecking] = useState(false);
  const isCard = calibration.referenceType === 'CARD_85_6';
  const refMM = isCard ? 85.60 : 50.00;
  const testingDistance = calibration.testingDistanceMeters ?? 2.0;

  const handleSliderChange = (newPixelWidth: number) => {
    const pxPerMM = +(newPixelWidth / refMM).toFixed(3);
    const estimatedDPI = Math.round(pxPerMM * 25.4);
    const updated: CalibrationData = {
      ...calibration,
      sliderPixelWidth: newPixelWidth,
      pxPerMM,
      estimatedDPI,
      lastCalibratedDate: new Date().toISOString(),
      isCalibrated: true,
    };
    onUpdateCalibration(updated);
  };

  const handleDistanceChange = (meters: number) => {
    onUpdateCalibration({
      ...calibration,
      testingDistanceMeters: meters,
      lastCalibratedDate: '',
      isCalibrated: false,
    });
  };

  const handleSwitchReference = (type: 'CARD_85_6' | 'RULER_50') => {
    const newRefMM = type === 'CARD_85_6' ? 85.60 : 50.00;
    // Keep pxPerMM steady and adjust the pixel width for that reference
    const newWidth = Math.round(calibration.pxPerMM * newRefMM);
    const updated: CalibrationData = {
      ...calibration,
      referenceType: type,
      referenceLengthMM: newRefMM,
      sliderPixelWidth: newWidth,
      lastCalibratedDate: '',
      isCalibrated: false,
    };
    onUpdateCalibration(updated);
  };

  const handleResetDefault = () => {
    // This is a mathematical starting estimate only; it is not a physical calibration.
    const defaultPx = Math.round(3.78 * refMM);
    onUpdateCalibration({
      ...calibration,
      sliderPixelWidth: defaultPx,
      pxPerMM: +(defaultPx / refMM).toFixed(3),
      estimatedDPI: Math.round((defaultPx / refMM) * 25.4),
      lastCalibratedDate: '',
      isCalibrated: false,
    });
  };

  if (calibration.isCalibrated && !unlocked && !isAdmin) {
    return (
      <section className="admin-card">
        <div className="card-head">
          <div>
            <h2 className="card-head__title">
              <Lock size={19} aria-hidden="true" />
              الضبط مقفول
            </h2>
          </div>
          <span className="pill pill--pass">
            <CheckCircle2 size={14} aria-hidden="true" />
            محفوظ
          </span>
        </div>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (pinChecking) return;
            setPinChecking(true);
            try {
              const verdict = await verifySupervisorPin(pinInput.trim());
              if (verdict === 'ok') {
                setUnlocked(true);
                setPinError('');
              } else if (verdict === 'unconfigured') {
                setPinError('لم يُضبط رمز المشرف على هذا الجهاز. أضف VITE_SUPERVISOR_PIN_HASH إلى ملف البيئة ثم أعد البناء.');
              } else if (verdict === 'error') {
                setPinError('تعذر التحقق من رمز المشرف على هذا المتصفح.');
              } else {
                setPinError('رمز PIN غير صحيح.');
              }
            } finally {
              setPinChecking(false);
              setPinInput('');
            }
          }}
        >
          <div>
            <label htmlFor="calibration-pin" className="block mb-2 font-semibold">PIN المشرف</label>
            <input
              id="calibration-pin"
              type="password"
              inputMode="text"
              autoComplete="off"
              value={pinInput}
              onChange={(event) => setPinInput(event.target.value)}
              className="m3-input m3-input--mono"
              placeholder="••••"
            />
          </div>
          <button type="submit" className="m3-btn m3-btn--primary" disabled={pinChecking}>
            <Lock size={16} aria-hidden="true" />
            {pinChecking ? 'جارٍ التحقق…' : 'فتح الجلسة'}
          </button>
        </form>
        {pinError && (
          <div className="ocular-status is-warn mt-3" role="alert">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{pinError}</span>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="admin-card">
      <div className="card-head">
        <div>
          <h2 className="card-head__title">
            <Ruler size={19} aria-hidden="true" />
            ضبط الشاشة
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <div className="segmented" role="group" aria-label="مسافة الفحص">
            <button type="button" className={`segmented__btn ${testingDistance===2 ? 'is-active' : ''}`} onClick={()=>handleDistanceChange(2)}>2.0 m</button>
            <button type="button" className={`segmented__btn ${testingDistance===3 ? 'is-active' : ''}`} onClick={()=>handleDistanceChange(3)}>3.0 m</button>
          </div>
          <span className="pill pill--primary">{testingDistance.toFixed(1)} m</span>
        </div>
      </div>

      <div className="flex justify-center mb-4">
        <div className="segmented segmented--wrap" role="group" aria-label="نوع المرجع المادي">
          <button
            type="button"
            onClick={() => handleSwitchReference('CARD_85_6')}
            className="segmented__btn"
            aria-pressed={isCard}
          >
            <CreditCard size={15} aria-hidden="true" />
            بطاقة <span dir="ltr">85.6</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchReference('RULER_50')}
            className="segmented__btn"
            aria-pressed={!isCard}
          >
            <Ruler size={15} aria-hidden="true" />
            مسطرة <span dir="ltr">50</span>
          </button>
        </div>
      </div>

      <div className="calibration-stage mb-3">
        <div
          style={{ width: `${calibration.sliderPixelWidth}px` }}
          className="calibration-bar"
        >
          <span className="opacity-75" aria-hidden="true">◀</span>
          <div className="text-center">
            <div dir="ltr">{refMM.toFixed(2)} mm</div>
            <div className="text-[10px] font-normal text-blue-100" dir="ltr">
              {calibration.sliderPixelWidth} px · {calibration.pxPerMM} px/mm
            </div>
          </div>
          <span className="opacity-75" aria-hidden="true">▶</span>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap justify-center mb-4">
        <button
          type="button"
          onClick={() => handleSliderChange(calibration.sliderPixelWidth - 1)}
          className="icon-action icon-action--sm"
          aria-label="تقليل العرض بكسل"
          title="تقليل 1 بكسل"
        >
          <Minus size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => handleSliderChange(calibration.sliderPixelWidth + 1)}
          className="icon-action icon-action--sm"
          aria-label="زيادة العرض بكسل"
          title="زيادة 1 بكسل"
        >
          <Plus size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleResetDefault}
          className="m3-btn m3-btn--ghost m3-btn--sm"
        >
          <RotateCcw size={13} aria-hidden="true" />
          إعادة ضبط
        </button>
      </div>

      <div className="max-w-xl mx-auto mb-4">
        <div className="flex justify-between items-center gap-2 text-[12px] font-bold text-[var(--m3-text-soft)] mb-2">
          <span>العرض <strong className="text-[var(--m3-primary)] font-mono" dir="ltr">{calibration.sliderPixelWidth} px</strong></span>
          <span><strong className="text-[var(--m3-pass)] font-mono" dir="ltr">{calibration.pxPerMM} px/mm</strong></span>
        </div>
        <input
          type="range"
          min={120}
          max={750}
          value={calibration.sliderPixelWidth}
          onChange={(e) => handleSliderChange(Number(e.target.value))}
          className="m3-range"
          aria-label="عرض المرجع بالبكسل"
        />
        <div className="flex justify-between text-[10px] text-[var(--m3-muted)] mt-1">
          <span dir="ltr">120 px</span>
          <span dir="ltr">750 px</span>
        </div>
      </div>

      <div className="admin-stats mb-4">
        <div className="admin-stat">
          <strong className="text-[var(--m3-primary-strong)]" dir="ltr">{calibration.pxPerMM}</strong>
          <span>px/mm</span>
        </div>
        <div className="admin-stat">
          <strong className="text-[var(--m3-primary-strong)]" dir="ltr">{calibration.estimatedDPI} DPI</strong>
          <span>تقديري</span>
        </div>
        <div className="admin-stat">
          <strong className="text-[var(--m3-pass)]" dir="ltr">{Math.round(testingDistance * 1000)} mm</strong>
          <span>المسافة</span>
        </div>
        <div className="admin-stat">
          <strong className="text-[var(--m3-warn)]" dir="ltr">5.0&apos;</strong>
          <span>6/6</span>
        </div>
      </div>

      <div className="admin-table-wrap mb-4">
        <div className="admin-table-head">
          <span className="section-title text-[13px]">أحجام الرموز</span>
          <span className="field-hint" dir="ltr">h = {(2.9089 * (testingDistance / 2.0)).toFixed(4)} × 10^LogMAR</span>
        </div>
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>سنيلين</th>
                <th>LogMAR</th>
                <th>المقاس</th>
                <th>الشاشة</th>
                <th>ملاحظة</th>
              </tr>
            </thead>
            <tbody>
              {SNELLEN_LADDER.map((step) => {
                const physicalMM = step.mm * (testingDistance / 2.0);
                const renderedPx = Math.round(physicalMM * calibration.pxPerMM);
                return (
                  <tr key={step.snellen}>
                    <td className="cell-strong text-[var(--m3-primary)]">{step.snellen}</td>
                    <td>{step.logmar.toFixed(2)}</td>
                    <td className="cell-strong">{physicalMM.toFixed(2)} mm</td>
                    <td className="cell-pass">{renderedPx} px</td>
                    <td className="cell-muted">
                      {step.snellen === '6/6' ? 'مرجع' : step.snellen === '6/12' ? 'إحالة' : 'سلم'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`pill ${calibration.isCalibrated ? 'pill--pass' : 'pill--warn'}`}>
          {calibration.isCalibrated ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
          {calibration.isCalibrated ? 'محفوظ محلياً' : 'تقديري'}
        </span>
        <span className="pill pill--neutral" dir="ltr">
          {calibration.lastCalibratedDate
            ? new Date(calibration.lastCalibratedDate).toLocaleString('ar-IQ')
            : '—'}
        </span>
      </div>
    </section>
  );
};
