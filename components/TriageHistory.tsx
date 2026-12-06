import { useState, useEffect } from 'react';
import { SavedTriageReport, TriageResultData } from '../types';
import { fetchTriageReports, deleteTriageReport } from '../services/AIService';
import { useTranslation } from 'react-i18next';

interface TriageHistoryProps {
  onBack: () => void;
  onOpenReport: (report: TriageResultData) => void;
  onBookFromReport: (report: TriageResultData) => void;
}

const TriageHistory = ({ onBack, onOpenReport, onBookFromReport }: TriageHistoryProps) => {
  const { t } = useTranslation();
  const [reports, setReports] = useState<SavedTriageReport[]>([]);
  const [filter, setFilter] = useState<'all' | 'skin' | 'symptoms' | 'lab'>('all');
  const [compareMode, setCompareMode] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIsLoading(true);
    fetchTriageReports()
      .then((data) => setReports(Array.isArray(data) ? data : []))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load reports.'))
      .finally(() => setIsLoading(false));
  }, []);

  const handleDelete = async (id: string) => {
    try {
      await deleteTriageReport(id);
      setReports((prev) => prev.filter((r) => r._id !== id));
    } catch {
      setError('Could not delete report.');
    }
  };

  const filtered = filter === 'all' ? reports : reports.filter((r) => r.source === filter);
  const skinWithPhotos = reports.filter((r) => r.source === 'skin' && r.thumbnailDataUrl);

  const sourceMeta = (source?: string) => {
    if (source === 'skin') return { label: 'Dermatology', icon: 'fa-microscope' };
    if (source === 'lab') return { label: 'Lab Report', icon: 'fa-vial' };
    return { label: 'Symptom Triage', icon: 'fa-stethoscope' };
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
            Longitudinal Clinical Records
          </p>
          <h2 className="text-2xl font-extrabold text-text-primary mt-0.5">
            {t('triage_history_title')}
          </h2>
          <p className="text-sm text-text-secondary mt-0.5">{t('triage_history_desc')}</p>
        </div>
        <button type="button" onClick={onBack} className="btn-secondary px-4 py-2 text-xs self-start">
          <i className="fas fa-arrow-left mr-1.5" />
          {t('back_to_home')}
        </button>
      </div>

      {/* Filter & Skin Comparison Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex gap-1 p-1 bg-bg-tertiary rounded-lg border border-border-primary">
          {(['all', 'skin', 'symptoms', 'lab'] as const).map((tab) => (
            <button
              type="button"
              key={tab}
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 rounded-md text-xs font-bold capitalize transition-colors ${
                filter === tab
                  ? 'bg-bg-secondary text-brand-primary shadow-sm'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {skinWithPhotos.length >= 2 && (
          <button
            type="button"
            onClick={() => setCompareMode((prev) => !prev)}
            className={`px-3.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              compareMode
                ? 'bg-brand-primary text-white border-brand-primary'
                : 'btn-secondary text-brand-primary border-brand-primary/30'
            }`}
          >
            <i className="fas fa-columns" />
            <span>{compareMode ? 'Close Skin Comparison' : 'Compare Skin Progress'}</span>
          </button>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 rounded-lg text-xs">
          {error}
        </div>
      )}

      {/* Side-by-Side Skin Progress Comparison */}
      {compareMode && skinWithPhotos.length >= 2 && (
        <div className="clinical-card p-5 space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-primary">
            Dermatology Photo Timeline (Latest vs Previous)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {skinWithPhotos.slice(0, 2).map((item, idx) => (
              <div key={item._id} className="rounded-xl bg-bg-primary border border-border-primary p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-text-primary">
                    {idx === 0 ? 'Most Recent' : 'Previous'} — {item.likelyCondition}
                  </span>
                  <span className="font-mono text-[11px] text-text-tertiary">
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <img
                  src={item.thumbnailDataUrl}
                  alt={item.likelyCondition}
                  className="w-full h-44 object-contain rounded-lg bg-bg-tertiary"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="clinical-card py-14 flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-[3px] border-border-primary border-t-brand-primary rounded-full animate-spin" />
          <p className="text-xs text-text-tertiary font-semibold">Loading clinical reports...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="clinical-card py-14 text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-bg-tertiary text-text-tertiary flex items-center justify-center mx-auto">
            <i className="fas fa-folder-open text-lg" />
          </div>
          <p className="font-bold text-text-primary text-sm">No Saved Triage Reports</p>
          <p className="text-xs text-text-secondary max-w-xs mx-auto">
            Completed skin analyses, symptom checks, and lab interpretations will automatically be archived here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((rep) => {
            const meta = sourceMeta(rep.source);
            const isSerious = rep.conclusion === 'SERIOUS';
            return (
              <div
                key={rep._id}
                className={`clinical-card border-l-4 p-5 flex flex-col sm:flex-row gap-4 justify-between ${
                  isSerious ? 'border-l-amber-500' : 'border-l-emerald-500'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {rep.thumbnailDataUrl ? (
                    <img
                      src={rep.thumbnailDataUrl}
                      alt="Skin capture"
                      className="w-14 h-14 rounded-lg object-cover border border-border-primary flex-shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-lg bg-brand-tint text-brand-primary flex items-center justify-center flex-shrink-0">
                      <i className={`fas ${meta.icon} text-base`} />
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-bg-tertiary text-text-secondary">
                        {meta.label}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                          isSerious
                            ? 'bg-amber-100/80 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            : 'bg-emerald-100/80 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                        }`}
                      >
                        {isSerious ? 'Urgent Review' : 'Routine'}
                      </span>
                      <span className="font-mono text-[11px] text-text-tertiary">
                        {new Date(rep.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <h3 className="font-extrabold text-text-primary text-base">
                      {rep.likelyCondition}
                    </h3>
                    <p className="text-xs text-text-secondary mt-1 line-clamp-2 leading-relaxed">
                      {rep.explanation}
                    </p>
                  </div>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-end gap-2 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenReport(rep)}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    Open Report
                  </button>
                  <button
                    type="button"
                    onClick={() => onBookFromReport(rep)}
                    className="btn-primary px-3 py-1.5 text-xs"
                  >
                    Book OPD
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(rep._id)}
                    className="text-[11px] text-text-tertiary hover:text-red-500 font-semibold px-1"
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default TriageHistory;
