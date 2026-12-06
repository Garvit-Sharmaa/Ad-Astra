import { useState, useEffect } from 'react';
import { TriageResultData, View } from '../types';
import { useTranslation } from 'react-i18next';
import { isSpeechSynthesisSupported, speakText, stopSpeaking } from '../services/voiceService';

interface TriageResultProps {
  result: TriageResultData;
  onNavigate: (view: View) => void;
  onReset: () => void;
}

const TriageResult = ({ result, onNavigate, onReset }: TriageResultProps) => {
  const { t, i18n } = useTranslation();
  const [isSpeaking, setIsSpeaking] = useState(false);
  const canSpeak = isSpeechSynthesisSupported();

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const isSerious = result.conclusion === 'SERIOUS';
  const fallbackCondition =
    result.source === 'skin'
      ? 'Dermatological Evaluation Needed'
      : result.source === 'lab'
        ? 'Laboratory Panel Review'
        : 'General Clinical Assessment';

  const handleToggleSpeech = () => {
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
      return;
    }
    const narrative = [
      result.likelyCondition || fallbackCondition,
      result.explanation,
      result.doctorSuggestion ? `Recommendation: ${result.doctorSuggestion}` : '',
    ]
      .filter(Boolean)
      .join('. ');

    setIsSpeaking(true);
    speakText(narrative, i18n.language, () => setIsSpeaking(false));
  };

  const markerBadgeClass = (status: string) => {
    if (status === 'CRITICAL')
      return 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800';
    if (status === 'HIGH' || status === 'LOW')
      return 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-400/30';
    return 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-400/30';
  };

  return (
    <div className="clinical-card overflow-hidden">
      {/* Clinical Severity Header Strip */}
      <div
        className={`px-6 py-5 sm:px-8 border-b border-border-primary border-l-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ${
          isSerious
            ? 'border-l-amber-500 bg-bg-secondary'
            : 'border-l-emerald-500 bg-bg-secondary'
        }`}
      >
        <div className="flex items-start gap-3.5">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 border ${
              isSerious
                ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-400/30 text-amber-700 dark:text-amber-300'
                : 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-400/30 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            <i className={`fas ${isSerious ? 'fa-stethoscope' : 'fa-clipboard-check'} text-lg`} />
          </div>
          <div>
            <span
              className={`inline-block text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                isSerious
                  ? 'bg-amber-100/80 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300'
                  : 'bg-emerald-100/80 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
              }`}
            >
              {isSerious ? 'Priority: Urgent OPD Review' : 'Priority: Routine Outpatient Care'}
            </span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-text-primary mt-1">
              {isSerious ? t('doctor_recommended') : t('mild_concern')}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center no-print">
          {canSpeak && (
            <button
              type="button"
              onClick={handleToggleSpeech}
              className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <i className={`fas ${isSpeaking ? 'fa-stop text-amber-500' : 'fa-volume-high text-brand-primary'}`} />
              <span>{isSpeaking ? t('stop_reading') : t('read_aloud')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <i className="fas fa-print" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Report Body */}
      <div className="p-6 sm:p-8 space-y-6 bg-bg-secondary">
        {/* Primary Impression & Recommended Department */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-bg-primary border border-border-primary">
            <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary flex items-center gap-1.5">
              <i className="fas fa-stethoscope text-brand-primary" />
              Preliminary Assessment
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-text-primary mt-1.5 leading-snug">
              {result.likelyCondition || fallbackCondition}
            </p>
          </div>

          {result.doctorSuggestion && (
            <div className="p-4 rounded-xl bg-brand-tint/50 border border-brand-primary/25">
              <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary flex items-center gap-1.5">
                <i className="fas fa-user-md" />
                Recommended Clinician
              </p>
              <p className="text-sm font-semibold text-text-primary mt-1.5 leading-relaxed">
                {result.doctorSuggestion}
              </p>
            </div>
          )}
        </div>

        {/* Lab Biomarkers Table (if lab report) */}
        {result.labMarkers && result.labMarkers.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-tertiary flex items-center gap-2">
              <i className="fas fa-vial text-brand-primary" />
              Extracted Lab Biomarkers
            </h3>
            <div className="overflow-x-auto rounded-xl border border-border-primary">
              <table className="w-full text-left text-xs">
                <thead className="bg-bg-primary border-b border-border-primary text-[11px] uppercase text-text-tertiary">
                  <tr>
                    <th className="px-4 py-2.5">Marker</th>
                    <th className="px-4 py-2.5">Result</th>
                    <th className="px-4 py-2.5">Ref. Range</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-primary bg-bg-secondary">
                  {result.labMarkers.map((m, idx) => (
                    <tr key={idx}>
                      <td className="px-4 py-2.5">
                        <p className="font-bold text-text-primary">{m.name}</p>
                        {m.note && <p className="text-[11px] text-text-tertiary mt-0.5">{m.note}</p>}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-bold text-text-primary">
                        {m.value} {m.unit || ''}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-text-secondary">
                        {m.referenceRange || '--'}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${markerBadgeClass(
                            m.status
                          )}`}
                        >
                          {m.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Differential Considerations */}
        {result.differentials && result.differentials.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-tertiary flex items-center gap-2">
              <i className="fas fa-list-check text-brand-primary" />
              Differential Considerations
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {result.differentials.map((diff, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg bg-bg-primary border border-border-primary flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-bold text-text-primary">{diff.condition}</span>
                  <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded bg-brand-tint text-brand-primary flex-shrink-0">
                    {diff.likelihood}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Detailed Clinical Notes */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-tertiary flex items-center gap-2">
            <i className="fas fa-file-medical text-brand-primary" />
            Clinical Summary
          </h3>
          <div className="p-5 rounded-xl bg-bg-primary border border-border-primary">
            <p className="text-text-secondary text-sm sm:text-[15px] leading-relaxed whitespace-pre-wrap">
              {result.explanation}
            </p>
          </div>
        </div>

        {/* Red-Flag Warning Signs */}
        {result.redFlags && result.redFlags.length > 0 && (
          <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-400/30 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <i className="fas fa-triangle-exclamation" />
              Seek Immediate Emergency Care If You Notice
            </h3>
            <ul className="space-y-1.5 text-xs sm:text-sm text-text-primary">
              {result.redFlags.map((flag, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="text-amber-600 dark:text-amber-400 font-bold mt-0.5">•</span>
                  <span>{flag}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Self Care Measures */}
        {result.selfCareTips && result.selfCareTips.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-tertiary flex items-center gap-2">
              <i className="fas fa-heart-pulse text-emerald-600" />
              {t('self_care_tips')}
            </h3>
            <ul className="space-y-2">
              {result.selfCareTips.map((tip, index) => (
                <li
                  key={index}
                  className="flex items-start gap-3 p-3.5 rounded-lg bg-bg-primary border border-border-primary"
                >
                  <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center flex-shrink-0 mt-0.5 text-[10px]">
                    <i className="fas fa-check" />
                  </span>
                  <span className="text-text-primary text-sm leading-relaxed">{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Actions */}
        <div className="pt-4 border-t border-border-primary flex flex-col sm:flex-row gap-3 no-print">
          <button
            type="button"
            onClick={() => onNavigate(View.Booking)}
            className="btn-primary flex-grow py-3.5 text-sm inline-flex items-center justify-center gap-2"
          >
            <i className="fas fa-calendar-plus" />
            <span>{t('book_appointment')}</span>
          </button>

          <button type="button" onClick={onReset} className="btn-secondary sm:w-40 py-3.5 text-sm">
            {t('done')}
          </button>
        </div>

        <p className="text-[11px] text-text-tertiary leading-relaxed flex items-start gap-2 pt-2">
          <i className="fas fa-shield-halved text-brand-primary mt-0.5 flex-shrink-0" />
          <span>{t('disclaimer')}</span>
        </p>
      </div>
    </div>
  );
};

export default TriageResult;
