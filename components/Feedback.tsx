import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BACKEND_URL } from '../constants';

interface FeedbackProps {
  onBack: () => void;
}

const Feedback = ({ onBack }: FeedbackProps) => {
  const [feedback, setFeedback] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const { t } = useTranslation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedback.trim()) return;

    setIsLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('healthAppToken');
      const response = await fetch(`${BACKEND_URL}/api/feedback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'ngrok-skip-browser-warning': 'true',
        },
        body: JSON.stringify({ feedback: feedback.trim() }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to submit feedback');
      }
      setIsSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('error_server_connect'));
    } finally {
      setIsLoading(false);
    }
  };

  if (isSubmitted) {
    return (
      <div className="clinical-card p-8 sm:p-10 text-center space-y-5">
        <div className="w-14 h-14 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-600 flex items-center justify-center mx-auto">
          <i className="fas fa-check text-2xl" />
        </div>
        <div>
          <h2 className="text-2xl font-extrabold text-text-primary">{t('feedback_thanks_title')}</h2>
          <p className="text-text-secondary text-sm mt-1.5 max-w-md mx-auto">
            {t('feedback_thanks_desc')}
          </p>
        </div>
        <button type="button" onClick={onBack} className="btn-primary px-6 py-3 text-sm">
          {t('back_to_home')}
        </button>
      </div>
    );
  }

  return (
    <div className="clinical-card overflow-hidden">
      <div className="px-6 py-5 border-b border-border-primary bg-bg-secondary flex items-center gap-3.5">
        <div className="w-10 h-10 rounded-lg bg-brand-tint text-brand-primary flex items-center justify-center">
          <i className="fas fa-comment-medical text-base" />
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
            Quality Assurance
          </p>
          <h2 className="text-xl font-extrabold text-text-primary">{t('feedback_title')}</h2>
          <p className="text-xs text-text-secondary mt-0.5">{t('feedback_desc')}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-5">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="feedback"
              className="block text-xs font-bold text-text-secondary uppercase tracking-wider"
            >
              {t('feedback_label')}
            </label>
            <span className="font-mono text-[11px] text-text-tertiary">
              {feedback.length}/1000
            </span>
          </div>
          <textarea
            id="feedback"
            rows={5}
            maxLength={1000}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            className="input-base resize-none text-sm leading-relaxed"
            placeholder={t('feedback_placeholder')}
          />
        </div>

        {error && (
          <div className="px-4 py-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 rounded-lg text-xs font-medium flex items-center gap-2">
            <i className="fas fa-circle-exclamation" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-border-primary">
          <button
            type="submit"
            disabled={!feedback.trim() || isLoading}
            className="btn-primary flex-grow py-3 text-sm"
          >
            {isLoading ? t('submitting') : t('submit_feedback')}
          </button>
          <button
            type="button"
            onClick={onBack}
            disabled={isLoading}
            className="btn-secondary sm:w-40 py-3 text-sm"
          >
            {t('back_to_home')}
          </button>
        </div>
      </form>
    </div>
  );
};

export default Feedback;
