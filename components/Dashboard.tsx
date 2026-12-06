import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { View, BookingDetails, User, PrescriptionMed, QueueStatus } from '../types';
import { BACKEND_URL } from '../constants';
import { fetchQueueStatus } from '../services/AIService';
import LoadingSpinner from './LoadingSpinner';

interface DoctorLog {
  _id: string;
  name: string;
  phone: string;
  email?: string;
  specialty?: string;
  lastLogin?: string;
  lastLogout?: string;
  isOnline: boolean;
}

interface FeedbackLog {
  _id: string;
  userPhone: string;
  feedback: string;
  createdAt: string;
}

interface AuditLogEntry {
  _id: string;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details?: string;
  createdAt: string;
}

interface DashboardProps {
  user: User;
  onBack: () => void;
  onNavigate: (view: View) => void;
  onLogout: () => void;
}

const StatCard = ({
  icon,
  label,
  value,
  tone,
}: {
  icon: string;
  label: string;
  value: string | number;
  tone: 'teal' | 'emerald' | 'red' | 'amber' | 'slate';
}) => {
  const toneStyles: Record<typeof tone, string> = {
    teal: 'bg-brand-tint text-brand-primary',
    emerald: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    red: 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300',
    amber: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300',
    slate: 'bg-bg-tertiary text-text-secondary',
  };

  return (
    <div className="clinical-card p-4 flex items-center gap-3.5">
      <div
        className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${toneStyles[tone]}`}
      >
        <i className={`fas ${icon} text-base`} />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-bold text-text-tertiary uppercase tracking-wider truncate">
          {label}
        </p>
        <p className="text-xl font-extrabold font-mono text-text-primary mt-0.5">{value}</p>
      </div>
    </div>
  );
};

const EMPTY_MED: PrescriptionMed = {
  name: '',
  dosage: '',
  frequency: 'Twice daily',
  duration: '5 days',
  instructions: '',
};

const Dashboard = ({ user, onBack, onNavigate, onLogout }: DashboardProps) => {
  const { t } = useTranslation();
  const [isLoading, setIsLoading] = useState(true);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [bookings, setBookings] = useState<BookingDetails[]>([]);
  const [feedbacks, setFeedbacks] = useState<FeedbackLog[]>([]);
  const [doctors, setDoctors] = useState<DoctorLog[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [nextQueueStatus, setNextQueueStatus] = useState<QueueStatus | null>(null);
  const [aiChecks, setAiChecks] = useState(0);

  // Doctor workbench state
  const [activePatient, setActivePatient] = useState<BookingDetails | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [notesValue, setNotesValue] = useState('');
  const [rxDiagnosis, setRxDiagnosis] = useState('');
  const [rxMeds, setRxMeds] = useState<PrescriptionMed[]>([]);
  const [rxLabsText, setRxLabsText] = useState('');
  const [rxFollowUp, setRxFollowUp] = useState('');

  // Hospital admin state
  const [hospitalTab, setHospitalTab] = useState<'operations' | 'analytics' | 'audit'>('operations');
  const [dateRange, setDateRange] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [showAddDoc, setShowAddDoc] = useState(false);
  const [newDoc, setNewDoc] = useState({
    name: '',
    phone: '',
    email: '',
    specialty: 'General Medicine',
    password: '',
  });
  const [adminMessage, setAdminMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setNotesValue(activePatient?.notes || '');
    setRxDiagnosis(activePatient?.prescription?.diagnosis || '');
    setRxMeds(
      activePatient?.prescription?.medications?.length
        ? activePatient.prescription.medications
        : []
    );
    setRxLabsText((activePatient?.prescription?.labTests || []).join(', '));
    setRxFollowUp(activePatient?.prescription?.followUpDate || '');
    setStatusFeedback(null);
  }, [activePatient?.token]);

  const fetchData = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const token = localStorage.getItem('healthAppToken');
      const headers = {
        Authorization: `Bearer ${token}`,
        'ngrok-skip-browser-warning': 'true',
      };
      setAiChecks(parseInt(localStorage.getItem('totalAiChecks') || '0', 10));

      const bookRes = await fetch(`${BACKEND_URL}/api/bookings`, { headers });
      if (bookRes.ok) {
        const data: BookingDetails[] = await bookRes.json();
        const list = Array.isArray(data) ? data : [];
        setBookings(list);

        if (user.role === 'PATIENT') {
          const nextActive = list.find(
            (b) => b.status !== 'CANCELLED' && b.status !== 'COMPLETED'
          );
          if (nextActive) {
            fetchQueueStatus(nextActive.token)
              .then(setNextQueueStatus)
              .catch(() => setNextQueueStatus(null));
          } else {
            setNextQueueStatus(null);
          }
        }
      }

      if (user.role === 'HOSPITAL') {
        const [feedRes, docRes, auditRes] = await Promise.all([
          fetch(`${BACKEND_URL}/api/feedback`, { headers }),
          fetch(`${BACKEND_URL}/api/hospital/doctors`, { headers }),
          fetch(`${BACKEND_URL}/api/hospital/audit-logs`, { headers }),
        ]);
        if (feedRes.ok) setFeedbacks(await feedRes.json());
        if (docRes.ok) setDoctors(await docRes.json());
        if (auditRes.ok) setAuditLogs(await auditRes.json());
      }
    } catch (error) {
      console.error('Dashboard sync error:', error);
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [user.role]);

  useEffect(() => {
    fetchData();

    const authToken = localStorage.getItem('healthAppToken');
    if (!authToken || typeof EventSource === 'undefined') return;
    const es = new EventSource(
      `${BACKEND_URL}/api/events/queue?token=${encodeURIComponent(authToken)}`
    );
    es.addEventListener('connected', () => setIsLiveConnected(true));
    es.addEventListener('queue_update', () => fetchData(true));
    es.onerror = () => setIsLiveConnected(false);

    return () => {
      es.close();
      setIsLiveConnected(false);
    };
  }, [fetchData]);

  const buildPrescriptionPayload = () => {
    const validMeds = rxMeds.filter((m) => m.name.trim());
    const labTests = rxLabsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!rxDiagnosis.trim() && validMeds.length === 0 && labTests.length === 0 && !rxFollowUp) {
      return undefined;
    }
    return {
      diagnosis: rxDiagnosis.trim() || undefined,
      medications: validMeds,
      labTests,
      followUpDate: rxFollowUp || undefined,
    };
  };

  const handleUpdateStatus = async (
    token: string,
    status: string,
    notes?: string,
    includeRx = false
  ) => {
    setIsUpdatingStatus(true);
    setStatusFeedback(null);
    try {
      const authToken = localStorage.getItem('healthAppToken');
      const body: Record<string, any> = { status };
      if (notes !== undefined) body.notes = notes;
      if (includeRx) {
        const rx = buildPrescriptionPayload();
        if (rx) body.prescription = rx;
      }

      const res = await fetch(`${BACKEND_URL}/api/bookings/${token}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          'ngrok-skip-browser-warning': 'true',
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.message || 'Could not update patient record.');
      }
      const updated = await res.json();
      setBookings((prev) => prev.map((b) => (b.token === token ? updated : b)));
      if (activePatient?.token === token) {
        setActivePatient(updated);
      }
      setStatusFeedback({
        type: 'ok',
        text: includeRx ? 'Consultation & e-Prescription saved.' : 'Record saved.',
      });
    } catch (err) {
      setStatusFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save changes.',
      });
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleAddDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminMessage(null);
    try {
      const authToken = localStorage.getItem('healthAppToken');
      const res = await fetch(`${BACKEND_URL}/api/hospital/doctors`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          'ngrok-skip-browser-warning': 'true',
        },
        body: JSON.stringify(newDoc),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to add clinician.');
      setDoctors((prev) => [...prev, data]);
      setNewDoc({ name: '', phone: '', email: '', specialty: 'General Medicine', password: '' });
      setShowAddDoc(false);
      setAdminMessage({ type: 'ok', text: `Added ${data.name} to facility roster.` });
    } catch (err) {
      setAdminMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not add doctor.',
      });
    }
  };

  const handleRemoveDoctor = async (phone: string, name: string) => {
    setAdminMessage(null);
    try {
      const authToken = localStorage.getItem('healthAppToken');
      const res = await fetch(`${BACKEND_URL}/api/hospital/doctors/${phone}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'ngrok-skip-browser-warning': 'true',
        },
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || 'Failed to remove clinician.');
      }
      setDoctors((prev) => prev.filter((d) => d.phone !== phone));
      setAdminMessage({ type: 'ok', text: `Removed ${name} from facility roster.` });
    } catch (err) {
      setAdminMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not remove clinician.',
      });
    }
  };

  const handleReassignBooking = async (token: string, doctorName: string) => {
    setAdminMessage(null);
    try {
      const authToken = localStorage.getItem('healthAppToken');
      const res = await fetch(`${BACKEND_URL}/api/hospital/bookings/${token}/reassign`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          'ngrok-skip-browser-warning': 'true',
        },
        body: JSON.stringify({ doctorName }),
      });
      const updated = await res.json();
      if (!res.ok) throw new Error(updated.message || 'Failed to reassign.');
      setBookings((prev) => prev.map((b) => (b.token === token ? updated : b)));
      setAdminMessage({ type: 'ok', text: `Token ${token} reassigned to ${doctorName}.` });
    } catch (err) {
      setAdminMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Reassignment failed.',
      });
    }
  };

  const handleExportLogs = () => {
    const header = ['Token', 'Patient', 'Doctor', 'Date', 'Time', 'Status'];
    const escapeCsv = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
    const rows = bookings.map((b) =>
      [
        b.token,
        b.patientName,
        b.doctorName || 'General Triage',
        b.dateISO || b.date,
        b.time,
        b.status || 'PENDING',
      ]
        .map(escapeCsv)
        .join(',')
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `opd-queue-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const activeQueue = bookings.filter((b) => b.status !== 'CANCELLED' && b.status !== 'COMPLETED');
  const completedQueue = bookings.filter((b) => b.status === 'COMPLETED');

  const renderPatientDashboard = () => (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          icon="fa-stethoscope"
          label={t('dash_total_triages')}
          value={aiChecks}
          tone="teal"
        />
        <StatCard
          icon="fa-calendar-check"
          label={t('dash_my_bookings')}
          value={bookings.filter((b) => b.status !== 'CANCELLED').length}
          tone="emerald"
        />
        <StatCard icon="fa-clock" label="Active OPD Slots" value={activeQueue.length} tone="amber" />
      </div>

      {activeQueue.length > 0 ? (
        <div className="clinical-card p-6 border-l-4 border-l-brand-primary space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-primary">
              {t('dash_next_appointment')}
            </h3>
            <span className="clinical-badge bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              {activeQueue[0].status || 'PENDING'}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-bg-primary border border-border-primary flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold text-text-tertiary uppercase tracking-wider">
                {t('dash_token_number')}
              </p>
              <p className="text-2xl font-mono font-extrabold text-brand-primary mt-0.5">
                {activeQueue[0].token}
              </p>
            </div>
            <div className="sm:text-right">
              <p className="font-bold text-text-primary text-base">{activeQueue[0].hospital}</p>
              <p className="text-xs text-text-secondary mt-0.5">
                {activeQueue[0].date} • <span className="font-mono">{activeQueue[0].time}</span>
              </p>
            </div>
          </div>

          {nextQueueStatus && (
            <div className="p-3.5 rounded-lg bg-brand-tint/40 border border-brand-primary/25 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="inline-flex items-center gap-2 font-bold text-brand-primary uppercase tracking-wider text-[11px]">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {t('live_queue')}
              </span>
              <div className="flex flex-wrap gap-4 font-mono">
                <span>
                  Now Serving: <strong className="text-text-primary">{nextQueueStatus.nowServing}</strong>
                </span>
                <span>
                  Patients Ahead: <strong className="text-text-primary">{nextQueueStatus.patientsAhead}</strong>
                </span>
                <span>
                  Est. Wait:{' '}
                  <strong className="text-brand-primary">
                    {nextQueueStatus.status === 'IN_PROGRESS'
                      ? 'Called Now'
                      : `~${nextQueueStatus.estimatedWaitMinutes} min`}
                  </strong>
                </span>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate(View.History)}
              className="btn-secondary px-4 py-2 text-xs inline-flex items-center gap-2"
            >
              <i className="fas fa-list" />
              <span>View Appointments &amp; e-Rx</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate(View.TriageHistory)}
              className="btn-secondary px-4 py-2 text-xs inline-flex items-center gap-2"
            >
              <i className="fas fa-folder-open" />
              <span>{t('triage_history_title')}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate(View.Booking)}
              className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-2"
            >
              <i className="fas fa-calendar-plus" />
              <span>{t('book_appointment')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="clinical-card p-8 text-center space-y-3">
          <p className="font-bold text-text-primary text-base">No Active OPD Appointments</p>
          <p className="text-sm text-text-secondary max-w-md mx-auto">
            Start a clinical symptom intake, interpret a lab report, or reserve an outpatient slot.
          </p>
          <div className="flex flex-wrap justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate(View.Booking)}
              className="btn-primary px-4 py-2.5 text-xs"
            >
              {t('book_appointment')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate(View.History)}
              className="btn-secondary px-4 py-2.5 text-xs"
            >
              {t('appointment_history')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate(View.TriageHistory)}
              className="btn-secondary px-4 py-2.5 text-xs"
            >
              {t('triage_history_title')}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  const renderDoctorDashboard = () => (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard icon="fa-user-clock" label={t('dash_awaiting')} value={activeQueue.length} tone="teal" />
        <StatCard
          icon="fa-check-circle"
          label={t('dash_served_today')}
          value={completedQueue.length}
          tone="emerald"
        />
        <StatCard
          icon="fa-triangle-exclamation"
          label={t('dash_urgent_cases')}
          value={activeQueue.filter((b) => b.triageSummary?.includes('SERIOUS')).length}
          tone="red"
        />
        <StatCard
          icon="fa-stethoscope"
          label={t('dash_in_consultation')}
          value={activeQueue.filter((b) => b.status === 'IN_PROGRESS').length}
          tone="amber"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Queue Column */}
        <div className="lg:col-span-4 clinical-card overflow-hidden flex flex-col max-h-[760px]">
          <div className="px-4 py-3.5 border-b border-border-primary bg-bg-primary flex justify-between items-center">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-xs uppercase tracking-wider text-text-primary">
                {t('dash_clinical_queue')} ({activeQueue.length})
              </h3>
              {isLiveConnected && (
                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  LIVE
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => fetchData(true)}
              className="text-xs font-semibold text-brand-primary hover:underline"
            >
              <i className="fas fa-rotate-right text-[10px]" />
            </button>
          </div>
          <div className="divide-y divide-border-primary overflow-y-auto flex-grow">
            {activeQueue.length > 0 ? (
              activeQueue.map((b) => {
                const isSelected = activePatient?.token === b.token;
                const isUrgent = b.triageSummary?.includes('SERIOUS');
                return (
                  <button
                    type="button"
                    key={b.token}
                    onClick={() => setActivePatient(b)}
                    className={`w-full p-4 transition-colors flex items-center justify-between text-left ${
                      isSelected
                        ? 'bg-brand-tint/60 border-l-4 border-l-brand-primary'
                        : 'hover:bg-bg-primary'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`px-2 py-1 rounded-md font-mono text-xs font-bold flex-shrink-0 ${
                          isSelected
                            ? 'bg-brand-primary text-white'
                            : 'bg-bg-tertiary text-brand-primary'
                        }`}
                      >
                        {b.token}
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold text-text-primary text-sm truncate">
                          {b.patientName}
                        </p>
                        <p className="text-xs text-text-secondary mt-0.5 font-mono">
                          {b.status === 'IN_PROGRESS' ? t('dash_in_consultation') : b.time}
                        </p>
                      </div>
                    </div>
                    {isUrgent && (
                      <span className="px-1.5 py-0.5 bg-amber-100/80 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-bold rounded uppercase flex-shrink-0">
                        {t('dash_critical')}
                      </span>
                    )}
                  </button>
                );
              })
            ) : (
              <div className="py-16 px-6 text-center text-text-tertiary text-sm">
                {t('dash_no_patients')}
              </div>
            )}
          </div>
        </div>

        {/* Consultation & e-Prescription Workbench */}
        <div className="lg:col-span-8 clinical-card overflow-hidden flex flex-col min-h-[560px]">
          {activePatient ? (
            <div className="flex flex-col h-full">
              <div className="p-5 border-b border-border-primary bg-bg-primary space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <span className="font-mono text-xs font-bold text-brand-primary">
                      TOKEN {activePatient.token}
                    </span>
                    <h3 className="text-xl font-extrabold text-text-primary mt-0.5">
                      {activePatient.patientName}
                    </h3>
                    <p className="text-xs text-text-secondary mt-0.5 font-mono">
                      Age: {activePatient.patientSnapshot?.age ?? '--'} • Sex:{' '}
                      {activePatient.patientSnapshot?.sex || '--'} • Blood:{' '}
                      {activePatient.patientSnapshot?.bloodGroup || '--'}
                      {activePatient.patientSnapshot?.abhaId
                        ? ` • ABHA: ${activePatient.patientSnapshot.abhaId}`
                        : ''}
                    </p>
                  </div>

                  <select
                    value={activePatient.status || 'PENDING'}
                    onChange={(e) =>
                      handleUpdateStatus(activePatient.token, e.target.value, notesValue, true)
                    }
                    disabled={isUpdatingStatus}
                    className="input-base w-auto py-2 px-3 text-xs font-bold"
                  >
                    <option value="PENDING">{t('dash_status_awaiting')}</option>
                    <option value="IN_PROGRESS">{t('dash_status_in_progress')}</option>
                    <option value="COMPLETED">{t('dash_status_completed')}</option>
                  </select>
                </div>

                {/* Patient Allergy / History Banner */}
                {activePatient.patientSnapshot &&
                  ((activePatient.patientSnapshot.allergies?.length || 0) > 0 ||
                    (activePatient.patientSnapshot.chronicConditions?.length || 0) > 0) && (
                    <div className="flex flex-wrap gap-2 text-xs">
                      {activePatient.patientSnapshot.allergies?.map((a, i) => (
                        <span
                          key={`all-${i}`}
                          className="px-2 py-0.5 rounded bg-amber-100/80 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30 font-semibold"
                        >
                          Allergy: {a}
                        </span>
                      ))}
                      {activePatient.patientSnapshot.chronicConditions?.map((c, i) => (
                        <span
                          key={`cond-${i}`}
                          className="px-2 py-0.5 rounded bg-bg-secondary text-text-secondary border border-border-primary font-semibold"
                        >
                          Hx: {c}
                        </span>
                      ))}
                    </div>
                  )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 bg-bg-secondary rounded-lg border border-border-primary">
                    <p className="font-bold text-text-tertiary uppercase">{t('dash_appointment')}</p>
                    <p className="font-bold text-text-primary mt-0.5">{activePatient.date}</p>
                    <p className="font-mono text-text-secondary">{activePatient.time}</p>
                  </div>
                  <div className="p-3 bg-bg-secondary rounded-lg border border-border-primary">
                    <p className="font-bold text-text-tertiary uppercase">{t('dash_contact')}</p>
                    <p className="font-mono font-bold text-text-primary mt-0.5">
                      +91 {activePatient.phone}
                    </p>
                    <p className="text-text-secondary">{t('dash_verified_mobile')}</p>
                  </div>
                </div>
              </div>

              <div className="p-5 flex-grow overflow-y-auto space-y-5">
                {/* Pre-Visit AI Triage */}
                <div>
                  <h4 className="text-xs font-bold text-text-tertiary uppercase tracking-wider mb-2 flex items-center gap-2">
                    <i className="fas fa-file-medical text-brand-primary" />
                    {t('dash_ai_summary')}
                  </h4>
                  <div className="p-3.5 rounded-xl bg-bg-primary border border-border-primary border-l-4 border-l-brand-primary text-xs sm:text-sm leading-relaxed text-text-secondary">
                    {activePatient.triageSummary || t('dash_no_ai_summary')}
                  </div>
                </div>

                {/* Structured e-Prescription Builder */}
                <div className="p-4 rounded-xl bg-bg-primary border border-border-primary space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-brand-primary uppercase tracking-wider flex items-center gap-2">
                      <i className="fas fa-file-prescription" />
                      Structured e-Prescription (e-Rx)
                    </h4>
                    <button
                      type="button"
                      onClick={() => setRxMeds((prev) => [...prev, { ...EMPTY_MED }])}
                      className="text-xs font-bold text-brand-primary hover:underline inline-flex items-center gap-1"
                    >
                      <i className="fas fa-plus text-[10px]" /> Add Medication
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-text-tertiary uppercase mb-1">
                      Diagnosis
                    </label>
                    <input
                      type="text"
                      value={rxDiagnosis}
                      onChange={(e) => setRxDiagnosis(e.target.value)}
                      className="input-base py-2 text-xs"
                      placeholder="e.g., Acute Viral Pharyngitis / Plaque Psoriasis"
                    />
                  </div>

                  {rxMeds.length > 0 && (
                    <div className="space-y-2">
                      {rxMeds.map((med, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-lg bg-bg-secondary border border-border-primary grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                        >
                          <input
                            type="text"
                            placeholder="Medication name"
                            value={med.name}
                            onChange={(e) =>
                              setRxMeds((prev) =>
                                prev.map((m, i) => (i === idx ? { ...m, name: e.target.value } : m))
                              )
                            }
                            className="input-base py-1.5 text-xs sm:col-span-4"
                          />
                          <input
                            type="text"
                            placeholder="Dosage (500mg)"
                            value={med.dosage}
                            onChange={(e) =>
                              setRxMeds((prev) =>
                                prev.map((m, i) =>
                                  i === idx ? { ...m, dosage: e.target.value } : m
                                )
                              )
                            }
                            className="input-base py-1.5 text-xs sm:col-span-2"
                          />
                          <input
                            type="text"
                            placeholder="Frequency"
                            value={med.frequency}
                            onChange={(e) =>
                              setRxMeds((prev) =>
                                prev.map((m, i) =>
                                  i === idx ? { ...m, frequency: e.target.value } : m
                                )
                              )
                            }
                            className="input-base py-1.5 text-xs sm:col-span-3"
                          />
                          <input
                            type="text"
                            placeholder="Duration"
                            value={med.duration}
                            onChange={(e) =>
                              setRxMeds((prev) =>
                                prev.map((m, i) =>
                                  i === idx ? { ...m, duration: e.target.value } : m
                                )
                              )
                            }
                            className="input-base py-1.5 text-xs sm:col-span-2"
                          />
                          <button
                            type="button"
                            onClick={() => setRxMeds((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-red-500 hover:text-red-600 text-xs sm:col-span-1 text-center"
                            aria-label="Remove medication"
                          >
                            <i className="fas fa-trash-alt" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-text-tertiary uppercase mb-1">
                        Recommended Lab Tests (comma separated)
                      </label>
                      <input
                        type="text"
                        value={rxLabsText}
                        onChange={(e) => setRxLabsText(e.target.value)}
                        className="input-base py-2 text-xs"
                        placeholder="e.g., CBC, HbA1c, ESR"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-text-tertiary uppercase mb-1">
                        Follow-Up Date
                      </label>
                      <input
                        type="date"
                        value={rxFollowUp}
                        onChange={(e) => setRxFollowUp(e.target.value)}
                        className="input-base py-2 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* Clinical Notes */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold text-text-tertiary uppercase tracking-wider flex items-center gap-2">
                      <i className="fas fa-notes-medical text-brand-primary" />
                      {t('dash_patient_notes')}
                    </h4>
                    {statusFeedback && (
                      <span
                        className={`text-xs font-semibold ${
                          statusFeedback.type === 'ok'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {statusFeedback.text}
                      </span>
                    )}
                  </div>
                  <textarea
                    placeholder={t('dash_notes_placeholder')}
                    value={notesValue}
                    onChange={(e) => setNotesValue(e.target.value)}
                    className="input-base min-h-[100px] resize-none text-sm leading-relaxed"
                  />
                </div>
              </div>

              <div className="p-4 border-t border-border-primary bg-bg-primary flex flex-wrap gap-2.5 no-print">
                <button
                  type="button"
                  disabled={isUpdatingStatus}
                  onClick={() =>
                    handleUpdateStatus(
                      activePatient.token,
                      activePatient.status || 'IN_PROGRESS',
                      notesValue,
                      true
                    )
                  }
                  className="btn-secondary px-4 py-2.5 text-xs inline-flex items-center gap-2"
                >
                  <i className="fas fa-save text-brand-primary" />
                  <span>Save Draft &amp; e-Rx</span>
                </button>
                <button
                  type="button"
                  disabled={isUpdatingStatus}
                  onClick={() =>
                    handleUpdateStatus(activePatient.token, 'COMPLETED', notesValue, true)
                  }
                  className="flex-grow py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  <i className="fas fa-check-double" />
                  <span>{t('dash_finalize')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  title="Print consultation record"
                  className="btn-secondary px-3.5 py-2.5 text-sm inline-flex items-center gap-1.5"
                >
                  <i className="fas fa-print" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-center p-10 text-text-tertiary">
              <div className="w-14 h-14 rounded-xl bg-bg-tertiary flex items-center justify-center mb-3 text-xl">
                <i className="fas fa-stethoscope" />
              </div>
              <h3 className="font-bold text-text-primary text-base">{t('dash_workbench_title')}</h3>
              <p className="text-sm text-text-secondary max-w-xs mt-1">
                {t('dash_workbench_desc')}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const renderHospitalDashboard = () => {
    const now = Date.now();
    const filteredBookings = bookings.filter((b) => {
      if (dateRange === 'all') return true;
      const refTime = b.createdAt ? new Date(b.createdAt).getTime() : now;
      if (dateRange === 'today') {
        const d = new Date(refTime);
        const tdy = new Date();
        return d.toDateString() === tdy.toDateString();
      }
      const days = dateRange === '7d' ? 7 : 30;
      return now - refTime <= days * 86400000;
    });

    const activeFacilityQueue = filteredBookings.filter(
      (b) => b.status === 'PENDING' || b.status === 'IN_PROGRESS'
    );
    const totalBookings = filteredBookings.length;
    const statusCounts = {
      PENDING: filteredBookings.filter((b) => (b.status || 'PENDING') === 'PENDING').length,
      IN_PROGRESS: filteredBookings.filter((b) => b.status === 'IN_PROGRESS').length,
      COMPLETED: filteredBookings.filter((b) => b.status === 'COMPLETED').length,
      CANCELLED: filteredBookings.filter((b) => b.status === 'CANCELLED').length,
    };

    const nonCancelledCount = totalBookings - statusCounts.CANCELLED;
    const completionRate =
      nonCancelledCount > 0
        ? `${Math.round((statusCounts.COMPLETED / nonCancelledCount) * 100)}%`
        : '--';

    const seriousCount = filteredBookings.filter((b) => b.triageSummary?.includes('SERIOUS')).length;
    const mildCount = filteredBookings.filter(
      (b) => b.triageSummary && !b.triageSummary.includes('SERIOUS')
    ).length;
    const actualTriageTotal = seriousCount + mildCount;

    const doctorLoad = doctors
      .map((d) => ({
        name: d.name,
        specialty: d.specialty,
        count: filteredBookings.filter((b) => b.doctorName === d.name).length,
      }))
      .sort((a, b) => b.count - a.count);
    const maxLoad = Math.max(...doctorLoad.map((d) => d.count), 1);

    const BarSegment = ({
      count,
      total,
      color,
      label,
    }: {
      count: number;
      total: number;
      color: string;
      label: string;
    }) => {
      const pct = total > 0 ? (count / total) * 100 : 0;
      return (
        <div className="space-y-1">
          <div className="flex justify-between text-xs font-semibold text-text-secondary">
            <span>{label}</span>
            <span className="font-mono text-text-primary">{count}</span>
          </div>
          <div className="h-2 bg-bg-tertiary rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${color}`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      );
    };

    return (
      <div className="space-y-6">
        {adminMessage && (
          <div
            className={`px-4 py-3 rounded-lg text-xs font-medium border flex items-center justify-between ${
              adminMessage.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-400/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300'
            }`}
          >
            <span>{adminMessage.text}</span>
            <button type="button" onClick={() => setAdminMessage(null)}>
              <i className="fas fa-times" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard
            icon="fa-user-md"
            label={t('dash_on_duty')}
            value={doctors.filter((d) => d.isOnline).length}
            tone="emerald"
          />
          <StatCard
            icon="fa-users"
            label={t('dash_live_load')}
            value={activeFacilityQueue.length}
            tone="teal"
          />
          <StatCard
            icon="fa-comment-medical"
            label={t('dash_feedback_count')}
            value={feedbacks.length}
            tone="slate"
          />
          <StatCard
            icon="fa-check-double"
            label={t('dash_efficiency')}
            value={completionRate}
            tone="amber"
          />
        </div>

        {/* Controls Bar */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="inline-flex gap-1 p-1 bg-bg-tertiary rounded-lg border border-border-primary">
            {(['operations', 'analytics', 'audit'] as const).map((tab) => (
              <button
                type="button"
                key={tab}
                onClick={() => setHospitalTab(tab)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider transition-colors ${
                  hospitalTab === tab
                    ? 'bg-bg-secondary text-brand-primary shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {tab === 'operations' ? 'Operations' : tab === 'analytics' ? 'Analytics' : 'Audit Trail'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {hospitalTab === 'analytics' && (
              <div className="inline-flex gap-1 p-1 bg-bg-tertiary rounded-lg border border-border-primary text-[11px]">
                {(['today', '7d', '30d', 'all'] as const).map((r) => (
                  <button
                    type="button"
                    key={r}
                    onClick={() => setDateRange(r)}
                    className={`px-2.5 py-1 rounded font-bold uppercase ${
                      dateRange === r
                        ? 'bg-bg-secondary text-brand-primary'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleExportLogs}
              disabled={bookings.length === 0}
              className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-2"
            >
              <i className="fas fa-download text-brand-primary" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {hospitalTab === 'operations' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Staff Roster + Add Doctor */}
            <div className="clinical-card overflow-hidden">
              <div className="px-4 py-3.5 border-b border-border-primary bg-bg-primary flex items-center justify-between">
                <h3 className="font-bold text-xs uppercase tracking-wider text-text-primary">
                  {t('dash_staff_roster')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddDoc((prev) => !prev)}
                  className="text-xs font-bold text-brand-primary hover:underline inline-flex items-center gap-1"
                >
                  <i className={`fas ${showAddDoc ? 'fa-times' : 'fa-plus'} text-[10px]`} />
                  <span>{showAddDoc ? 'Close' : 'Add Doctor'}</span>
                </button>
              </div>

              {showAddDoc && (
                <form
                  onSubmit={handleAddDoctor}
                  className="p-4 border-b border-border-primary bg-bg-primary space-y-2.5"
                >
                  <input
                    type="text"
                    required
                    placeholder="Doctor Full Name"
                    value={newDoc.name}
                    onChange={(e) => setNewDoc({ ...newDoc, name: e.target.value })}
                    className="input-base py-2 text-xs"
                  />
                  <input
                    type="email"
                    required
                    placeholder="Staff Email (e.g., anil@delhi.gh)"
                    value={newDoc.email}
                    onChange={(e) => setNewDoc({ ...newDoc, email: e.target.value })}
                    className="input-base py-2 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="tel"
                      required
                      maxLength={10}
                      placeholder="10-digit phone"
                      value={newDoc.phone}
                      onChange={(e) =>
                        setNewDoc({ ...newDoc, phone: e.target.value.replace(/\D/g, '') })
                      }
                      className="input-base py-2 text-xs font-mono"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Specialty"
                      value={newDoc.specialty}
                      onChange={(e) => setNewDoc({ ...newDoc, specialty: e.target.value })}
                      className="input-base py-2 text-xs"
                    />
                  </div>
                  <input
                    type="password"
                    placeholder="Initial password (default: doc123)"
                    value={newDoc.password}
                    onChange={(e) => setNewDoc({ ...newDoc, password: e.target.value })}
                    className="input-base py-2 text-xs"
                  />
                  <button type="submit" className="btn-primary w-full py-2 text-xs">
                    Register Clinician
                  </button>
                </form>
              )}

              <div className="divide-y divide-border-primary max-h-[380px] overflow-y-auto">
                {doctors.length > 0 ? (
                  doctors.map((doc) => (
                    <div key={doc._id} className="p-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                            doc.isOnline
                              ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-bg-tertiary text-text-tertiary'
                          }`}
                        >
                          <i className="fas fa-user-md text-xs" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-text-primary text-xs truncate">{doc.name}</p>
                          <p className="text-[11px] text-text-tertiary">
                            {doc.specialty || 'Clinician'} • {doc.isOnline ? 'On Duty' : 'Offline'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 flex-shrink-0">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            doc.isOnline ? 'bg-emerald-500' : 'bg-border-strong'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveDoctor(doc.phone, doc.name)}
                          title="Remove clinician"
                          className="text-text-tertiary hover:text-red-500 text-xs"
                        >
                          <i className="fas fa-trash-alt" />
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="p-6 text-center text-xs text-text-tertiary">
                    No clinicians registered for this facility.
                  </p>
                )}
              </div>
            </div>

            {/* Facility Queue Table with Live Reassignment */}
            <div className="clinical-card overflow-hidden lg:col-span-2">
              <div className="px-4 py-3.5 border-b border-border-primary bg-bg-primary flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-xs uppercase tracking-wider text-text-primary">
                    {t('dash_facility_queue')}
                  </h3>
                  {isLiveConnected && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      LIVE
                    </span>
                  )}
                </div>
                <span className="font-mono text-xs text-text-tertiary">
                  {bookings.filter((b) => b.status !== 'CANCELLED').length} active/completed
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-bg-primary text-[11px] font-bold text-text-tertiary uppercase tracking-wider border-b border-border-primary">
                    <tr>
                      <th className="px-4 py-3">{t('dash_col_token')}</th>
                      <th className="px-4 py-3">{t('dash_col_patient')}</th>
                      <th className="px-4 py-3">{t('dash_col_provider')}</th>
                      <th className="px-4 py-3">{t('dash_col_status')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-primary">
                    {bookings
                      .filter((b) => b.status !== 'CANCELLED')
                      .map((b) => (
                        <tr key={b.token} className="hover:bg-bg-primary transition-colors">
                          <td className="px-4 py-3 font-mono font-bold text-brand-primary">
                            {b.token}
                          </td>
                          <td className="px-4 py-3 font-semibold text-text-primary">
                            {b.patientName}
                          </td>
                          <td className="px-4 py-3">
                            {b.status !== 'COMPLETED' && doctors.length > 0 ? (
                              <select
                                value={b.doctorName || ''}
                                onChange={(e) =>
                                  e.target.value && handleReassignBooking(b.token, e.target.value)
                                }
                                className="input-base py-1 px-2 text-xs w-auto max-w-[180px]"
                              >
                                <option value="">{b.doctorName || t('dash_general_triage')}</option>
                                {doctors.map((d) => (
                                  <option key={d._id} value={d.name}>
                                    {d.name} {d.isOnline ? '(Online)' : '(Offline)'}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-text-secondary">
                                {b.doctorName || t('dash_general_triage')}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                                b.status === 'COMPLETED'
                                  ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : b.status === 'IN_PROGRESS'
                                    ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                    : 'bg-bg-tertiary text-text-secondary'
                              }`}
                            >
                              {b.status || 'PENDING'}
                            </span>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                {bookings.length === 0 && (
                  <div className="p-10 text-center text-xs text-text-tertiary">
                    {t('dash_no_facility_load')}
                  </div>
                )}
              </div>
            </div>

            {/* Patient Feedback */}
            <div className="clinical-card overflow-hidden lg:col-span-3">
              <div className="px-4 py-3.5 border-b border-border-primary bg-bg-primary">
                <h3 className="font-bold text-xs uppercase tracking-wider text-text-primary">
                  {t('dash_experience_stream')}
                </h3>
              </div>
              <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3 max-h-[240px] overflow-y-auto">
                {feedbacks.length === 0 ? (
                  <p className="text-xs text-text-tertiary col-span-full text-center py-6">
                    No facility feedback recorded yet.
                  </p>
                ) : (
                  feedbacks.map((f) => (
                    <div
                      key={f._id}
                      className="p-3.5 rounded-lg bg-bg-primary border border-border-primary"
                    >
                      <p className="text-xs text-text-primary leading-relaxed">
                        &ldquo;{f.feedback}&rdquo;
                      </p>
                      <div className="flex justify-between mt-2.5 pt-2 border-t border-border-primary text-[10px] text-text-tertiary font-mono">
                        <span>ID {String(f.userPhone).slice(-4)}</span>
                        <span>{new Date(f.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {hospitalTab === 'analytics' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="clinical-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-xs uppercase tracking-wider text-text-primary">
                  Appointment Status
                </h3>
                <span className="font-mono text-xs text-text-tertiary">{totalBookings} total</span>
              </div>
              <BarSegment
                count={statusCounts.PENDING}
                total={totalBookings}
                color="bg-brand-primary"
                label="Pending"
              />
              <BarSegment
                count={statusCounts.IN_PROGRESS}
                total={totalBookings}
                color="bg-amber-500"
                label="In Consultation"
              />
              <BarSegment
                count={statusCounts.COMPLETED}
                total={totalBookings}
                color="bg-emerald-600"
                label="Completed"
              />
              <BarSegment
                count={statusCounts.CANCELLED}
                total={totalBookings}
                color="bg-red-500"
                label="Cancelled"
              />
            </div>

            <div className="clinical-card p-5 space-y-4">
              <h3 className="font-bold text-xs uppercase tracking-wider text-text-primary">
                Triage Severity Breakdown
              </h3>
              <div className="grid grid-cols-2 gap-4 py-2">
                <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-400/30 text-center">
                  <p className="text-3xl font-extrabold font-mono text-amber-700 dark:text-amber-300">
                    {seriousCount}
                  </p>
                  <p className="text-[11px] font-bold text-text-secondary uppercase mt-1">
                    Urgent / Serious
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-400/30 text-center">
                  <p className="text-3xl font-extrabold font-mono text-emerald-700 dark:text-emerald-300">
                    {mildCount}
                  </p>
                  <p className="text-[11px] font-bold text-text-secondary uppercase mt-1">
                    Routine / Mild
                  </p>
                </div>
              </div>
              <div className="h-2.5 bg-bg-tertiary rounded-full overflow-hidden flex">
                {actualTriageTotal > 0 && (
                  <>
                    <div
                      className="bg-amber-500 h-full transition-all duration-500"
                      style={{ width: `${(seriousCount / actualTriageTotal) * 100}%` }}
                    />
                    <div
                      className="bg-emerald-600 h-full transition-all duration-500"
                      style={{ width: `${(mildCount / actualTriageTotal) * 100}%` }}
                    />
                  </>
                )}
              </div>
              <p className="text-xs text-text-tertiary text-center">
                {actualTriageTotal} AI-triaged cases •{' '}
                {actualTriageTotal > 0 ? Math.round((seriousCount / actualTriageTotal) * 100) : 0}%
                flagged urgent
              </p>
            </div>

            <div className="clinical-card p-5 space-y-3.5 md:col-span-2">
              <h3 className="font-bold text-xs uppercase tracking-wider text-text-primary">
                Clinician Workload Distribution
              </h3>
              {doctorLoad.length === 0 ? (
                <p className="text-text-tertiary text-xs text-center py-4">
                  No clinician assignment data available.
                </p>
              ) : (
                doctorLoad.map((d) => (
                  <div key={d.name} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold text-text-secondary">
                      <span>
                        {d.name} {d.specialty ? `(${d.specialty})` : ''}
                      </span>
                      <span className="font-mono text-brand-primary">{d.count} appts</span>
                    </div>
                    <div className="h-2 bg-bg-tertiary rounded-full overflow-hidden">
                      <div
                        className="h-full bg-brand-primary rounded-full transition-all duration-500"
                        style={{ width: `${(d.count / maxLoad) * 100}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {hospitalTab === 'audit' && (
          <div className="clinical-card overflow-hidden">
            <div className="px-4 py-3.5 border-b border-border-primary bg-bg-primary flex items-center justify-between">
              <h3 className="font-bold text-xs uppercase tracking-wider text-text-primary">
                DPDP Clinical Record Audit Trail
              </h3>
              <span className="font-mono text-xs text-text-tertiary">
                AES-256-GCM Encrypted Fields • Last 50 Events
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-bg-primary text-[11px] uppercase text-text-tertiary border-b border-border-primary">
                  <tr>
                    <th className="px-4 py-2.5">Timestamp</th>
                    <th className="px-4 py-2.5">Actor</th>
                    <th className="px-4 py-2.5">Action</th>
                    <th className="px-4 py-2.5">Resource</th>
                    <th className="px-4 py-2.5">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-primary">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-text-tertiary">
                        No audit events recorded yet.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log._id}>
                        <td className="px-4 py-2.5 font-mono text-text-tertiary">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-text-primary">
                          {log.actorName}{' '}
                          <span className="text-[10px] font-mono text-text-tertiary">
                            ({log.actorRole})
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono font-bold text-brand-primary">
                          {log.action}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-text-secondary">
                          {log.resourceType}:{log.resourceId}
                        </td>
                        <td className="px-4 py-2.5 text-text-secondary">{log.details || '--'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4">
        <LoadingSpinner />
        <p className="text-text-tertiary font-bold text-xs uppercase tracking-wider">
          {t('dash_syncing')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-primary">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
            {user.role === 'PATIENT' ? t('dash_member_access') : t('dash_professional_portal')}
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-text-primary tracking-tight mt-0.5">
            {user.role === 'PATIENT'
              ? t('dash_patient_portal')
              : user.role === 'DOCTOR'
                ? t('dash_clinical_console')
                : t('dash_facility_admin')}
          </h2>
          <p className="text-text-secondary text-xs mt-0.5">
            {user.hospitalName || 'Ad Astra Clinical Network'}
          </p>
        </div>

        <div className="flex items-center gap-2 no-print">
          <button
            type="button"
            onClick={onBack}
            className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <i className="fas fa-home" />
            <span>{t('go_to_home')}</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-800/60 bg-red-50/60 dark:bg-red-950/30 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/60 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <i className="fas fa-right-from-bracket" />
            <span>{t('logout')}</span>
          </button>
        </div>
      </div>

      {user.role === 'PATIENT' && renderPatientDashboard()}
      {user.role === 'DOCTOR' && renderDoctorDashboard()}
      {user.role === 'HOSPITAL' && renderHospitalDashboard()}
    </div>
  );
};

export default Dashboard;
