import React from 'react';
import { BookingDetails } from '../types';
import { useTranslation } from 'react-i18next';

const DetailItem = ({
  icon,
  label,
  value,
}: {
  icon: string;
  label: string;
  value: React.ReactNode;
}) => (
  <div className="flex items-start gap-3.5">
    <div className="w-9 h-9 rounded-lg bg-bg-tertiary flex items-center justify-center flex-shrink-0 text-brand-primary">
      <i className={`fas ${icon} text-sm`} />
    </div>
    <div className="min-w-0">
      <p className="text-[11px] font-bold text-text-tertiary uppercase tracking-wider">{label}</p>
      <p className="font-bold text-text-primary text-sm sm:text-base mt-0.5">{value}</p>
    </div>
  </div>
);

interface ConfirmationProps {
  onDone: () => void;
  details: BookingDetails | null;
}

const Confirmation = ({ onDone, details }: ConfirmationProps) => {
  const { t } = useTranslation();

  if (!details) {
    return (
      <div className="p-8 text-center clinical-card space-y-4">
        <div className="w-12 h-12 mx-auto bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-xl flex items-center justify-center text-red-600">
          <i className="fas fa-triangle-exclamation text-xl" />
        </div>
        <h2 className="text-xl font-extrabold text-text-primary">{t('booking_details_missing')}</h2>
        <p className="text-text-secondary text-sm max-w-sm mx-auto">
          {t('booking_details_missing_desc')}
        </p>
        <button type="button" onClick={onDone} className="btn-primary px-6 py-3 text-sm">
          {t('go_home')}
        </button>
      </div>
    );
  }

  const confirmationDesc = details.relationship
    ? t('booking_confirmed_desc_other', { patientName: details.patientName })
    : t('booking_confirmed_desc_self');

  const getDirectionsLink = () => {
    const query = encodeURIComponent(details.hospital);
    return `https://www.google.com/maps/search/?api=1&query=${query}`;
  };

  return (
    <div className="clinical-card overflow-hidden">
      {/* Header Banner */}
      <div className="px-6 py-6 sm:px-8 bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-border-primary border-l-4 border-l-emerald-600 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center flex-shrink-0">
            <i className="fas fa-check text-xl" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              OPD Registration Confirmed
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-text-primary">
              {t('booking_confirmed')}
            </h2>
            <p className="text-text-secondary text-xs sm:text-sm mt-0.5">{confirmationDesc}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-2 self-start sm:self-center no-print"
        >
          <i className="fas fa-print" />
          <span>Print Slip</span>
        </button>
      </div>

      <div className="p-6 sm:p-8 space-y-6 bg-bg-secondary">
        {/* OPD Token Block */}
        <div className="rounded-xl p-5 bg-bg-primary border-2 border-dashed border-brand-primary/40 text-center">
          <p className="text-[11px] font-bold text-text-tertiary uppercase tracking-widest">
            {t('booking_token')}
          </p>
          <p className="text-3xl sm:text-4xl font-mono font-extrabold tracking-wider text-brand-primary mt-1">
            {details.token}
          </p>
        </div>

        {/* Appointment Details Grid */}
        <div className="rounded-xl p-5 bg-bg-primary border border-border-primary grid grid-cols-1 sm:grid-cols-2 gap-5">
          <DetailItem icon="fa-hospital" label={t('hospital_label')} value={details.hospital} />
          <DetailItem
            icon="fa-user"
            label={t('patient_name_label')}
            value={details.patientName}
          />
          <DetailItem
            icon="fa-calendar-alt"
            label={t('date_time_label')}
            value={`${details.date}, ${details.time}`}
          />
          {details.doctorName && (
            <DetailItem
              icon="fa-user-md"
              label={t('preferred_doctor_label')}
              value={details.doctorName}
            />
          )}
        </div>

        <p className="text-xs text-text-secondary bg-brand-tint/40 border border-brand-primary/20 rounded-lg px-4 py-3 flex items-start gap-2.5">
          <i className="fas fa-circle-info text-brand-primary mt-0.5 flex-shrink-0" />
          <span>{t('token_usage_instruction')}</span>
        </p>

        <div className="flex flex-col sm:flex-row gap-3 pt-1 no-print">
          <a
            href={getDirectionsLink()}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary flex-1 py-3 text-sm inline-flex items-center justify-center gap-2"
          >
            <i className="fas fa-map-marker-alt text-brand-primary" />
            <span>{t('get_directions')}</span>
          </a>
          <button type="button" onClick={onDone} className="btn-primary flex-1 py-3 text-sm">
            {t('done')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default Confirmation;
