import { useState, useEffect, memo } from 'react';
import { View, User } from '../types';
import { useTranslation } from 'react-i18next';

interface HomeProps {
  user: User;
  onNavigate: (view: View) => void;
}

const Home = ({ user, onNavigate }: HomeProps) => {
  const [tip, setTip] = useState('');
  const { t } = useTranslation();

  useEffect(() => {
    const tips = t('health_tips', { returnObjects: true }) as string[];
    if (Array.isArray(tips) && tips.length > 0) {
      setTip(tips[Math.floor(Math.random() * tips.length)]);
    }
  }, [t]);

  const isPatient = user.role === 'PATIENT';
  const isDoctor = user.role === 'DOCTOR';

  return (
    <div className="space-y-6">
      {/* Patient / Staff Clinical Banner */}
      <section className="clinical-card p-6 sm:p-7 border-l-4 border-l-brand-primary">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="clinical-badge bg-brand-tint text-brand-primary">
                <i className={`fas ${isPatient ? 'fa-user-check' : isDoctor ? 'fa-user-md' : 'fa-hospital'}`} />
                {isPatient ? 'Patient Care Portal' : isDoctor ? 'Clinician Portal' : 'Facility Administration'}
              </span>
              {user.hospitalName && (
                <span className="text-xs font-medium text-text-tertiary">{user.hospitalName}</span>
              )}
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-text-primary tracking-tight">
              {isPatient
                ? t('how_can_we_help')
                : isDoctor
                  ? `Welcome, ${user.name}`
                  : `${user.hospitalName || 'Facility Management'}`}
            </h2>
            <p className="text-text-secondary text-sm sm:text-base mt-1.5 max-w-2xl">
              {isPatient
                ? t('select_option_prompt')
                : isDoctor
                  ? 'Review your active OPD queue, AI triage summaries, and consultation notes.'
                  : 'Monitor live OPD throughput, clinician roster availability, and patient feedback.'}
            </p>
          </div>

          {isPatient && (
            <a
              href="tel:102"
              className="flex-shrink-0 inline-flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 text-xs font-bold hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors self-start sm:self-center"
            >
              <i className="fas fa-phone-volume" />
              <span>Emergency: Call 102</span>
            </a>
          )}
        </div>
      </section>

      {isPatient ? (
        <>
          {/* Primary Clinical Intake Modules */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-tertiary mb-3 px-0.5">
              Clinical Triage &amp; Assessment
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <ClinicalActionCard
                icon="fa-microscope"
                badge="Dermatology"
                title={t('skin_problem')}
                description={t('skin_problem_desc')}
                meta="Photo + 3 clinical questions"
                onClick={() => onNavigate(View.Skin)}
              />
              <ClinicalActionCard
                icon="fa-stethoscope"
                badge="General Triage"
                title={t('other_symptoms')}
                description={t('other_symptoms_desc')}
                meta="Voice & text symptom interview"
                onClick={() => onNavigate(View.Symptoms)}
              />
              <ClinicalActionCard
                icon="fa-vial"
                badge="Pathology"
                title={t('lab_report_title')}
                description={t('lab_report_desc')}
                meta="Biomarker & range breakdown"
                onClick={() => onNavigate(View.LabReport)}
              />
            </div>
          </div>

          {/* OPD Care & Records */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-tertiary mb-3 px-0.5">
              OPD Appointments &amp; Records
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <CompactServiceCard
                icon="fa-calendar-plus"
                title={t('book_appointment')}
                subtitle="Find nearby hospitals & reserve token"
                onClick={() => onNavigate(View.Booking)}
              />
              <CompactServiceCard
                icon="fa-calendar-check"
                title={t('appointment_history')}
                subtitle="Live queue, e-Rx & rescheduling"
                onClick={() => onNavigate(View.History)}
              />
              <CompactServiceCard
                icon="fa-folder-open"
                title={t('triage_history_title')}
                subtitle="Saved reports & skin timeline"
                onClick={() => onNavigate(View.TriageHistory)}
              />
              <CompactServiceCard
                icon="fa-chart-line"
                title={t('my_dashboard')}
                subtitle="Live token & care summary"
                onClick={() => onNavigate(View.Dashboard)}
              />
            </div>
          </div>

          {/* Preventive Health Advisory */}
          {tip && (
            <div className="clinical-card p-5 flex items-start gap-4 bg-bg-secondary">
              <div className="w-10 h-10 rounded-lg bg-brand-tint text-brand-primary flex items-center justify-center flex-shrink-0">
                <i className="fas fa-notes-medical text-base" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
                  Preventive Care Advisory
                </p>
                <p className="text-text-primary text-sm sm:text-base font-medium mt-1 leading-relaxed">
                  {tip}
                </p>
              </div>
            </div>
          )}
        </>
      ) : (
        /* Staff Launchpad — Single Clear Entry Point (no duplicate dashboard cards) */
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 clinical-card p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-brand-primary text-white flex items-center justify-center flex-shrink-0">
                <i className={`fas ${isDoctor ? 'fa-notes-medical' : 'fa-hospital'} text-xl`} />
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
                  {isDoctor ? 'OPD Consultation Queue' : 'Hospital Operations Center'}
                </span>
                <h3 className="text-xl font-extrabold text-text-primary mt-0.5">
                  {isDoctor ? 'Open Clinical Workbench' : 'Open Facility Console'}
                </h3>
                <p className="text-text-secondary text-sm mt-1.5 leading-relaxed">
                  {isDoctor
                    ? 'Inspect incoming patient tokens, pre-visit AI triage reports, and record consultation notes.'
                    : 'Track live department load, active clinicians, appointment breakdown, and patient feedback.'}
                </p>
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => onNavigate(View.Dashboard)}
                className="btn-primary inline-flex items-center gap-2.5 text-sm"
              >
                <span>{isDoctor ? 'Enter Clinical Workbench' : 'Enter Facility Console'}</span>
                <i className="fas fa-arrow-right text-xs" />
              </button>
            </div>
          </div>

          <div className="clinical-card p-6 space-y-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary">
              Session Profile
            </p>
            <div className="space-y-2.5 text-sm">
              <div>
                <p className="text-[11px] text-text-tertiary">Signed In As</p>
                <p className="font-bold text-text-primary">{user.name}</p>
              </div>
              {user.specialty && (
                <div>
                  <p className="text-[11px] text-text-tertiary">Department</p>
                  <p className="font-semibold text-text-primary">{user.specialty}</p>
                </div>
              )}
              <div>
                <p className="text-[11px] text-text-tertiary">Status</p>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  On Duty / Synced
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(View.Profile)}
              className="btn-secondary w-full py-2 text-xs"
            >
              Manage Account Profile
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface ClinicalActionCardProps {
  icon: string;
  badge: string;
  title: string;
  description: string;
  meta: string;
  onClick: () => void;
}

const ClinicalActionCard = memo(
  ({ icon, badge, title, description, meta, onClick }: ClinicalActionCardProps) => (
    <button
      type="button"
      onClick={onClick}
      className="clinical-card group w-full text-left p-6 hover:border-brand-primary transition-all flex flex-col justify-between gap-5"
    >
      <div>
        <div className="flex items-center justify-between mb-4">
          <div className="w-11 h-11 rounded-lg bg-brand-tint text-brand-primary flex items-center justify-center group-hover:bg-brand-primary group-hover:text-white transition-colors">
            <i className={`fas ${icon} text-lg`} />
          </div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary">
            {badge}
          </span>
        </div>
        <h3 className="text-lg font-extrabold text-text-primary group-hover:text-brand-primary transition-colors">
          {title}
        </h3>
        <p className="text-text-secondary text-sm mt-1.5 leading-relaxed">{description}</p>
      </div>

      <div className="pt-3 border-t border-border-primary flex items-center justify-between text-xs font-semibold">
        <span className="text-text-tertiary">{meta}</span>
        <span className="text-brand-primary inline-flex items-center gap-1.5">
          Start <i className="fas fa-arrow-right text-[10px] group-hover:translate-x-0.5 transition-transform" />
        </span>
      </div>
    </button>
  )
);

const CompactServiceCard = memo(
  ({
    icon,
    title,
    subtitle,
    onClick,
  }: {
    icon: string;
    title: string;
    subtitle: string;
    onClick: () => void;
  }) => (
    <button
      type="button"
      onClick={onClick}
      className="clinical-card group p-4 text-left hover:border-brand-primary transition-all flex items-start gap-3.5"
    >
      <div className="w-9 h-9 rounded-lg bg-bg-tertiary text-brand-primary flex items-center justify-center flex-shrink-0 group-hover:bg-brand-primary group-hover:text-white transition-colors">
        <i className={`fas ${icon} text-sm`} />
      </div>
      <div className="min-w-0">
        <p className="font-bold text-sm text-text-primary group-hover:text-brand-primary transition-colors">
          {title}
        </p>
        <p className="text-xs text-text-secondary mt-0.5 leading-snug">{subtitle}</p>
      </div>
    </button>
  )
);

export default Home;
