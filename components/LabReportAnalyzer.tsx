import { useState } from 'react';
import { analyzeLabReport, queueAnalysisRequest } from '../services/AIService';
import { TriageResultData } from '../types';
import { useTranslation } from 'react-i18next';

interface LabReportAnalyzerProps {
  onBack: () => void;
  onAnalysisComplete: (result: TriageResultData) => void;
}

const MAX_DIM = 1600;

const prepareLabImage = (file: File): Promise<{ base64: string; mimeType: string }> =>
  new Promise((resolve, reject) => {
    const fallbackRead = () => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '').split(',');
        if (res.length < 2) return reject(new Error('Invalid file'));
        resolve({ base64: res[1], mimeType: file.type || 'image/jpeg' });
      };
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsDataURL(file);
    };

    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, MAX_DIM / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        fallbackRead();
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      resolve({ base64: dataUrl.split(',')[1], mimeType: 'image/jpeg' });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      fallbackRead();
    };
    img.src = url;
  });

const LabReportAnalyzer = ({ onBack, onAnalysisComplete }: LabReportAnalyzerProps) => {
  const { t, i18n } = useTranslation();
  const [preview, setPreview] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState<'upload' | 'loading' | 'queued'>('upload');
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    if (!selected.type.startsWith('image/')) {
      setError('Please upload a clear image (JPEG, PNG, or WebP) of your lab report.');
      return;
    }
    setFile(selected);
    setError(null);
    const reader = new FileReader();
    reader.onloadend = () => setPreview(reader.result as string);
    reader.readAsDataURL(selected);
  };

  const handleAnalyze = async () => {
    if (!file) return;
    setError(null);
    setStep('loading');

    let prepared: { base64: string; mimeType: string };
    try {
      prepared = await prepareLabImage(file);
    } catch {
      setError('Could not process this image file. Please try another photo.');
      setStep('upload');
      return;
    }

    if (!navigator.onLine) {
      const ok = await queueAnalysisRequest(
        {
          base64ImageData: prepared.base64,
          mimeType: prepared.mimeType,
          language: i18n.language,
        },
        'lab'
      );
      if (ok) {
        setStep('queued');
      } else {
        setError('Device is offline and could not save to offline queue.');
        setStep('upload');
      }
      return;
    }

    try {
      const result = await analyzeLabReport(prepared.base64, prepared.mimeType, i18n.language);
      onAnalysisComplete({ ...result, source: 'lab' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('error_generic');
      if (!navigator.onLine || msg.toLowerCase().includes('unable to connect')) {
        const ok = await queueAnalysisRequest(
          {
            base64ImageData: prepared.base64,
            mimeType: prepared.mimeType,
            language: i18n.language,
          },
          'lab'
        );
        if (ok) {
          setStep('queued');
          return;
        }
      }
      setError(msg);
      setStep('upload');
    }
  };

  if (step === 'queued') {
    return (
      <div className="clinical-card p-8 text-center space-y-5">
        <div className="w-14 h-14 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-400/30 text-amber-600 dark:text-amber-300 flex items-center justify-center mx-auto">
          <i className="fas fa-cloud-arrow-up text-2xl" />
        </div>
        <div>
          <h3 className="text-xl font-extrabold text-text-primary">Lab Report Queued Offline</h3>
          <p className="text-sm text-text-secondary mt-2 max-w-md mx-auto">
            Your report photo has been saved securely in local IndexedDB storage and will analyze automatically when connectivity resumes.
          </p>
        </div>
        <button type="button" onClick={onBack} className="btn-primary px-6 py-3 text-sm">
          {t('back_to_home')}
        </button>
      </div>
    );
  }

  if (step === 'loading') {
    return (
      <div className="clinical-card p-10 text-center space-y-4">
        <div className="w-11 h-11 border-[3px] border-border-primary border-t-brand-primary rounded-full animate-spin mx-auto" />
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
            Pathology OCR &amp; Clinical Interpretation
          </p>
          <h3 className="text-lg font-extrabold text-text-primary mt-1">
            Extracting Biomarkers &amp; Reference Ranges...
          </h3>
          <p className="text-xs text-text-secondary mt-1">
            Checking normal, high, low, and critical markers against your health profile.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="clinical-card overflow-hidden">
      <div className="px-6 py-5 border-b border-border-primary bg-bg-secondary flex items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary flex items-center gap-1.5">
            <i className="fas fa-vial" />
            Laboratory Interpretation
          </p>
          <h2 className="text-xl font-extrabold text-text-primary mt-0.5">
            {t('lab_report_title')}
          </h2>
        </div>
        <button type="button" onClick={onBack} className="btn-secondary px-3 py-1.5 text-xs">
          <i className="fas fa-arrow-left mr-1.5" />
          {t('back')}
        </button>
      </div>

      <div className="p-6 sm:p-8 space-y-6">
        {error && (
          <div className="px-4 py-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 rounded-lg text-xs font-medium flex items-center gap-2">
            <i className="fas fa-circle-exclamation" />
            <span>{error}</span>
          </div>
        )}

        <div className="clinical-panel p-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-text-secondary">
          <span className="inline-flex items-center gap-1.5">
            <i className="fas fa-check text-brand-primary" /> Supports CBC, HbA1c, Thyroid, Lipid, LFT, KFT
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="fas fa-check text-brand-primary" /> Keep values &amp; reference ranges sharp
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="dashed-box cursor-pointer flex flex-col items-center justify-center p-7 rounded-xl group text-center">
            <input type="file" className="hidden" onChange={handleFileChange} accept="image/*" />
            <div className="w-12 h-12 rounded-lg bg-brand-tint text-brand-primary flex items-center justify-center mb-3 group-hover:bg-brand-primary group-hover:text-white transition-colors">
              <i className="fas fa-file-arrow-up text-lg" />
            </div>
            <span className="font-bold text-sm text-text-primary">{t('upload_photo')}</span>
            <span className="text-xs text-text-tertiary mt-1">Select lab report photo</span>
          </label>

          <label className="dashed-box cursor-pointer flex flex-col items-center justify-center p-7 rounded-xl group text-center">
            <input
              type="file"
              className="hidden"
              onChange={handleFileChange}
              accept="image/*"
              capture="environment"
            />
            <div className="w-12 h-12 rounded-lg bg-brand-tint text-brand-primary flex items-center justify-center mb-3 group-hover:bg-brand-primary group-hover:text-white transition-colors">
              <i className="fas fa-camera text-lg" />
            </div>
            <span className="font-bold text-sm text-text-primary">{t('use_camera')}</span>
            <span className="text-xs text-text-tertiary mt-1">Scan printed report directly</span>
          </label>
        </div>

        {preview && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-text-secondary">
              <span className="font-semibold">Lab Report Preview</span>
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  setFile(null);
                }}
                className="text-red-600 dark:text-red-400 font-semibold hover:underline"
              >
                Remove
              </button>
            </div>
            <div className="rounded-xl overflow-hidden border border-border-primary aspect-video bg-bg-tertiary">
              <img src={preview} alt="Lab report preview" className="w-full h-full object-contain" />
            </div>
          </div>
        )}

        <button
          type="button"
          disabled={!file}
          onClick={handleAnalyze}
          className="btn-primary w-full py-3.5 text-sm inline-flex items-center justify-center gap-2"
        >
          <i className="fas fa-microscope" />
          <span>Interpret Lab Report</span>
        </button>
      </div>
    </div>
  );
};

export default LabReportAnalyzer;
