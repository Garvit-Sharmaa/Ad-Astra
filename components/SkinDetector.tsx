import { useState } from 'react';
import {
  startSkinAnalysis,
  getSkinAnalysisConclusion,
  queueAnalysisRequest,
} from '../services/AIService';
import { TriageResultData } from '../types';
import { useTranslation } from 'react-i18next';

interface SkinDetectorProps {
  onBack: () => void;
  onAnalysisComplete: (result: TriageResultData) => void;
}

type ComponentStep = 'upload' | 'mcq' | 'loading' | 'queued';

const MAX_DIM = 1024;
const THUMB_DIM = 240;

const compressImage = (
  file: File
): Promise<{ base64: string; mimeType: string; thumbnailDataUrl?: string }> =>
  new Promise((resolve, reject) => {
    const fallbackRead = () => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result || '');
        const parts = result.split(',');
        if (parts.length < 2) return reject(new Error('Could not read image file.'));
        resolve({ base64: parts[1], mimeType: file.type || 'image/jpeg' });
      };
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    };

    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const { width, height } = img;
      const scale = Math.min(1, MAX_DIM / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        fallbackRead();
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);

      // Compact thumbnail for longitudinal skin progress tracking in TriageHistory
      const thumbScale = Math.min(1, THUMB_DIM / Math.max(width, height));
      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = Math.round(width * thumbScale);
      thumbCanvas.height = Math.round(height * thumbScale);
      const thumbCtx = thumbCanvas.getContext('2d');
      let thumbnailDataUrl: string | undefined;
      if (thumbCtx) {
        thumbCtx.drawImage(img, 0, 0, thumbCanvas.width, thumbCanvas.height);
        thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.65);
      }

      resolve({ base64: dataUrl.split(',')[1], mimeType: 'image/jpeg', thumbnailDataUrl });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      fallbackRead();
    };
    img.src = url;
  });

const SkinDetector = ({ onBack, onAnalysisComplete }: SkinDetectorProps) => {
  const [image, setImage] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState<ComponentStep>('upload');
  const [error, setError] = useState<string | null>(null);
  const [statusLabel, setStatusLabel] = useState('Preparing clinical photograph...');
  const { t, i18n } = useTranslation();

  const [progress, setProgress] = useState(0);
  const [mcqAnswers, setMcqAnswers] = useState<Record<string, string>>({
    duration: '',
    sensation: '',
    spreading: '',
  });

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0];
    if (selectedFile) {
      if (!selectedFile.type.startsWith('image/')) {
        setError('Please select a valid image file (JPEG, PNG, or WebP).');
        return;
      }
      setFile(selectedFile);
      const reader = new FileReader();
      reader.onloadend = () => setImage(reader.result as string);
      reader.readAsDataURL(selectedFile);
      setError(null);
    }
  };

  const handleProceedToMcq = () => {
    if (!image) {
      setError(t('error_select_image'));
      return;
    }
    setError(null);
    setStep('mcq');
  };

  const handleSubmitAnalysis = async () => {
    if (!file) return;
    setError(null);
    setStep('loading');
    setProgress(15);
    setStatusLabel('Optimizing photograph for clinical review...');

    let compressed: { base64: string; mimeType: string; thumbnailDataUrl?: string };
    try {
      compressed = await compressImage(file);
    } catch {
      setError('Could not process this image file. Please try another clear photo.');
      setStep('upload');
      return;
    }

    if (!navigator.onLine) {
      const queued = await queueAnalysisRequest({
        base64ImageData: compressed.base64,
        mimeType: compressed.mimeType,
        language: i18n.language,
        mcqAnswers,
        thumbnailDataUrl: compressed.thumbnailDataUrl,
      });
      if (queued) {
        setStep('queued');
      } else {
        setError('Device is offline and local storage is full. Please retry once connected.');
        setStep('mcq');
      }
      return;
    }

    try {
      setProgress(40);
      setStatusLabel('Evaluating dermatological features...');
      const { description } = await startSkinAnalysis(compressed.base64, compressed.mimeType);
      setProgress(75);
      setStatusLabel('Correlating findings with clinical history...');
      const res = await getSkinAnalysisConclusion(
        description,
        mcqAnswers,
        i18n.language,
        compressed.thumbnailDataUrl
      );
      setProgress(100);
      setStatusLabel('Report ready');
      setTimeout(() => onAnalysisComplete(res), 300);
    } catch (e: any) {
      const message = e instanceof Error ? e.message : t('error_generic');
      const isNetworkIssue =
        !navigator.onLine || message.toLowerCase().includes('unable to connect');

      if (isNetworkIssue) {
        const queued = await queueAnalysisRequest({
          base64ImageData: compressed.base64,
          mimeType: compressed.mimeType,
          language: i18n.language,
          mcqAnswers,
          thumbnailDataUrl: compressed.thumbnailDataUrl,
        });
        if (queued) {
          setStep('queued');
          return;
        }
      }

      setError(message);
      setStep('mcq');
    }
  };

  if (step === 'queued') {
    return (
      <div className="clinical-card p-8 text-center space-y-5">
        <div className="w-14 h-14 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
          <i className="fas fa-cloud-arrow-up text-2xl" />
        </div>
        <div>
          <h3 className="text-xl font-extrabold text-text-primary">Saved for Automatic Analysis</h3>
          <p className="text-sm text-text-secondary mt-2 max-w-md mx-auto leading-relaxed">
            Your device is currently offline. Your photograph and clinical answers have been queued
            securely on this device and will process automatically once your connection returns.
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
      <div className="clinical-card p-8 sm:p-10 text-center space-y-6">
        <div className="w-12 h-12 border-[3px] border-border-primary border-t-brand-primary rounded-full animate-spin mx-auto" />
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
            Dermatology Triage Processing
          </p>
          <h3 className="text-xl font-extrabold text-text-primary mt-1">{t('analyzing')}</h3>
          <p className="text-sm text-text-secondary mt-1.5">{statusLabel}</p>
        </div>
        <div className="max-w-xs mx-auto space-y-1.5">
          <div className="w-full bg-bg-tertiary h-2 rounded-full overflow-hidden">
            <div
              className="bg-brand-primary h-full transition-all duration-500 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="font-mono text-xs text-text-tertiary">{progress}%</p>
        </div>
      </div>
    );
  }

  const canSubmitMcq = Boolean(mcqAnswers.duration && mcqAnswers.sensation && mcqAnswers.spreading);

  return (
    <div className="clinical-card overflow-hidden">
      {/* Structured Intake Header */}
      <div className="px-6 py-5 border-b border-border-primary bg-bg-secondary flex items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-brand-primary">
            <i className="fas fa-microscope" />
            <span>Step {step === 'upload' ? '1 of 2 — Clinical Photograph' : '2 of 2 — Clinical History'}</span>
          </div>
          <h2 className="text-xl font-extrabold text-text-primary mt-0.5">
            {step === 'upload' ? t('skin_analysis_title') : t('tell_us_more')}
          </h2>
        </div>
        <button
          type="button"
          onClick={step === 'mcq' ? () => setStep('upload') : onBack}
          className="btn-secondary px-3 py-1.5 text-xs"
        >
          <i className="fas fa-arrow-left mr-1.5" />
          {t('back')}
        </button>
      </div>

      <div className="p-6 sm:p-8 space-y-6">
        {error && (
          <div
            role="alert"
            className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 text-xs font-medium px-4 py-3 rounded-lg flex items-center gap-2.5"
          >
            <i className="fas fa-circle-exclamation flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {step === 'upload' && (
          <>
            {/* Clinical Photo Guidelines */}
            <div className="clinical-panel p-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-text-secondary">
              <span className="inline-flex items-center gap-1.5">
                <i className="fas fa-check text-brand-primary" /> Even, natural lighting
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="fas fa-check text-brand-primary" /> In-focus close-up
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="fas fa-check text-brand-primary" /> Show border of affected skin
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="dashed-box cursor-pointer flex flex-col items-center justify-center p-7 rounded-xl group text-center">
                <input
                  type="file"
                  className="hidden"
                  onChange={handleFileChange}
                  accept="image/*"
                />
                <div className="w-12 h-12 rounded-lg bg-brand-tint text-brand-primary flex items-center justify-center mb-3 group-hover:bg-brand-primary group-hover:text-white transition-colors">
                  <i className="fas fa-upload text-lg" />
                </div>
                <span className="font-bold text-sm text-text-primary">{t('upload_photo')}</span>
                <span className="text-xs text-text-tertiary mt-1">Select from device gallery</span>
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
                <span className="text-xs text-text-tertiary mt-1">Capture directly with camera</span>
              </label>
            </div>

            {image && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-text-secondary">
                  <span className="font-semibold">Selected Photograph Preview</span>
                  <button
                    type="button"
                    onClick={() => {
                      setImage(null);
                      setFile(null);
                    }}
                    className="text-red-600 dark:text-red-400 font-semibold hover:underline inline-flex items-center gap-1"
                  >
                    <i className="fas fa-trash-alt text-[11px]" /> Remove
                  </button>
                </div>
                <div className="relative rounded-xl overflow-hidden border border-border-primary aspect-video bg-bg-tertiary">
                  <img src={image} className="w-full h-full object-contain" alt="Preview" />
                </div>
              </div>
            )}

            <div className="pt-2 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleProceedToMcq}
                disabled={!image}
                className="btn-primary flex-grow py-3.5 text-sm inline-flex items-center justify-center gap-2"
              >
                <span>{t('continue_analysis')}</span>
                <i className="fas fa-arrow-right text-xs" />
              </button>
            </div>
          </>
        )}

        {step === 'mcq' && (
          <div className="space-y-6">
            {/* Q1: Duration */}
            <div className="space-y-2.5">
              <p className="text-sm font-bold text-text-primary flex items-center gap-2">
                <span className="w-5 h-5 rounded-md bg-brand-primary text-white font-mono text-[11px] flex items-center justify-center">
                  1
                </span>
                {t('mcq_q1_title')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { id: 'lt_week', label: t('mcq_q1_a1') },
                  { id: '1_4_weeks', label: t('mcq_q1_a2') },
                  { id: 'mt_month', label: t('mcq_q1_a3') },
                ].map((opt) => (
                  <OptionCard
                    key={opt.id}
                    label={opt.label}
                    selected={mcqAnswers.duration === opt.id}
                    onClick={() => setMcqAnswers((prev) => ({ ...prev, duration: opt.id }))}
                  />
                ))}
              </div>
            </div>

            {/* Q2: Sensation */}
            <div className="space-y-2.5">
              <p className="text-sm font-bold text-text-primary flex items-center gap-2">
                <span className="w-5 h-5 rounded-md bg-brand-primary text-white font-mono text-[11px] flex items-center justify-center">
                  2
                </span>
                {t('mcq_q2_title')}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { id: 'itchy', label: t('mcq_q2_a1') },
                  { id: 'painful', label: t('mcq_q2_a2') },
                  { id: 'both', label: t('mcq_q2_a3') },
                  { id: 'neither', label: t('mcq_q2_a4') },
                ].map((opt) => (
                  <OptionCard
                    key={opt.id}
                    label={opt.label}
                    selected={mcqAnswers.sensation === opt.id}
                    onClick={() => setMcqAnswers((prev) => ({ ...prev, sensation: opt.id }))}
                  />
                ))}
              </div>
            </div>

            {/* Q3: Progression / Spreading */}
            <div className="space-y-2.5">
              <p className="text-sm font-bold text-text-primary flex items-center gap-2">
                <span className="w-5 h-5 rounded-md bg-brand-primary text-white font-mono text-[11px] flex items-center justify-center">
                  3
                </span>
                {t('mcq_q3_title')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { id: 'spreading', label: t('mcq_q3_a1') },
                  { id: 'stable', label: t('mcq_q3_a2') },
                  { id: 'unsure', label: t('mcq_q3_a3') },
                ].map((opt) => (
                  <OptionCard
                    key={opt.id}
                    label={opt.label}
                    selected={mcqAnswers.spreading === opt.id}
                    onClick={() => setMcqAnswers((prev) => ({ ...prev, spreading: opt.id }))}
                  />
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-border-primary flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleSubmitAnalysis}
                disabled={!canSubmitMcq}
                className="btn-primary flex-grow py-3.5 text-sm inline-flex items-center justify-center gap-2"
              >
                <i className="fas fa-file-medical-alt" />
                <span>{t('analyze_btn')}</span>
              </button>
              <button
                type="button"
                onClick={() => setStep('upload')}
                className="btn-secondary sm:w-32 py-3 text-sm"
              >
                {t('back')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const OptionCard = ({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`px-4 py-3 rounded-lg text-left border text-sm font-semibold transition-all flex items-center justify-between gap-2 ${
      selected
        ? 'border-brand-primary bg-brand-tint text-brand-primary'
        : 'border-border-primary bg-bg-primary text-text-secondary hover:border-border-strong hover:text-text-primary'
    }`}
  >
    <span>{label}</span>
    {selected && <i className="fas fa-check-circle text-brand-primary text-sm flex-shrink-0" />}
  </button>
);

export default SkinDetector;
