import { useState, useEffect, memo, useCallback, useMemo } from 'react';
import { BookingDetails, QueueStatus } from '../types';
import { useTranslation } from 'react-i18next';
import { BACKEND_URL } from '../constants';
import { fetchQueueStatus } from '../services/AIService';
import LoadingSpinner from './LoadingSpinner';

const HISTORY_CACHE_KEY = 'bookingHistoryCache';
const TIME_SLOTS = [
  '10:00 AM - 11:00 AM',
  '11:00 AM - 12:00 PM',
  '02:00 PM - 03:00 PM',
  '03:00 PM - 04:00 PM',
];

const getDaysAhead = (n: number): Date[] =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + i + 1);
    return d;
  });

const toLocalISODate = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const isBookingUpcoming = (booking: BookingDetails): boolean => {
  if (booking.status === 'CANCELLED' || booking.status === 'COMPLETED') return false;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Primary: locale-independent ISO date string (YYYY-MM-DD)
  if (booking.dateISO) {
    const [y, m, d] = booking.dateISO.split('-').map(Number);
    if (y && m && d) {
      const parsedISO = new Date(y, m - 1, d);
      return parsedISO >= today;
    }
  }

  // Fallback for legacy bookings without dateISO
  if (booking.date) {
    const candidate = new Date(booking.date.split(',').slice(1).join(' ').trim());
    if (!Number.isNaN(candidate.getTime())) {
      return candidate >= today;
    }
  }

  // If localized date could not be parsed on a legacy record, trust active server status
  return booking.status === 'PENDING' || booking.status === 'IN_PROGRESS' || !booking.status;
};

const formatDoctorDisplay = (name: string) =>
  /^dr\.?\s/i.test(name.trim()) ? name.trim() : `Dr. ${name.trim()}`;

interface HistoryItemProps {
  booking: BookingDetails;
  tokenLabel: string;
  isUpcoming: boolean;
  queueStatus?: QueueStatus;
  onCancel: () => void;
  onReschedule: () => void;
  onViewPrescription: () => void;
}

const HistoryItem = memo(
  ({
    booking,
    tokenLabel,
    isUpcoming,
    queueStatus,
    onCancel,
    onReschedule,
    onViewPrescription,
  }: HistoryItemProps) => {
    const { t } = useTranslation();
    const isCancelled = booking.status === 'CANCELLED';
    const isInProgress = booking.status === 'IN_PROGRESS';

    const stripeColor = isCancelled
      ? 'border-l-red-500'
      : isInProgress
        ? 'border-l-amber-500'
        : isUpcoming
          ? 'border-l-emerald-600'
          : 'border-l-border-strong';

    const badgeClasses = isCancelled
      ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/60'
      : isInProgress
        ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
        : isUpcoming
          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
          : 'bg-bg-tertiary text-text-secondary border-border-primary';

    return (
      <div className={`clinical-card border-l-4 ${stripeColor} p-5 space-y-4`}>
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badgeClasses}`}>
                {isCancelled
                  ? t('cancelled')
                  : isInProgress
                    ? t('dash_in_consultation')
                    : isUpcoming
                      ? t('upcoming')
                      : t('completed')}
              </span>
              <span className="font-mono text-xs font-bold text-brand-primary">
                {tokenLabel}: {booking.token}
              </span>
            </div>
            <h3 className="font-extrabold text-text-primary text-base sm:text-lg">
              {booking.hospital.split(',')[0]}
            </h3>
            {booking.hospital.includes(',') && (
              <p className="text-xs text-text-secondary mt-0.5 flex items-center gap-1.5">
                <i className="fas fa-map-marker-alt text-brand-primary" />
                {booking.hospital.split(',').slice(1).join(',').trim()}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start">
            {booking.prescription &&
              (booking.prescription.diagnosis || (booking.prescription.medications?.length || 0) > 0) && (
                <button
                  type="button"
                  onClick={onViewPrescription}
                  className="btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  <i className="fas fa-file-prescription" />
                  <span>{t('e_prescription')}</span>
                </button>
              )}
            {isUpcoming && !isCancelled && (
              <>
                <button
                  type="button"
                  onClick={onReschedule}
                  className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 text-brand-primary border-brand-primary/30"
                >
                  <i className="fas fa-calendar-day" />
                  <span>{t('reschedule_appointment')}</span>
                </button>
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-800/60 text-red-600 dark:text-red-400 bg-red-50/50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/60 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <i className="fas fa-times" />
                  <span>{t('cancel')}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Live OPD Queue Tracker */}
        {isUpcoming && !isCancelled && queueStatus && (
          <div className="p-3 rounded-lg bg-brand-tint/40 border border-brand-primary/25 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-bold text-brand-primary uppercase tracking-wider text-[11px]">
                {t('live_queue')}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 font-mono">
              <span>
                Now Serving: <strong className="text-text-primary">{queueStatus.nowServing}</strong>
              </span>
              <span>
                Ahead: <strong className="text-text-primary">{queueStatus.patientsAhead}</strong>
              </span>
              <span>
                Est. Wait:{' '}
                <strong className="text-brand-primary">
                  {queueStatus.status === 'IN_PROGRESS'
                    ? 'Your turn now'
                    : `~${queueStatus.estimatedWaitMinutes} min`}
                </strong>
              </span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div className="p-3 rounded-lg bg-bg-primary border border-border-primary flex items-center gap-3">
            <i className="fas fa-calendar-alt text-brand-primary text-sm" />
            <div>
              <p className="text-[11px] font-semibold text-text-tertiary">{t('date_time_label')}</p>
              <p className="font-bold text-text-primary text-xs sm:text-sm">{booking.date}</p>
              <p className="font-mono text-xs text-text-secondary">{booking.time}</p>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-bg-primary border border-border-primary flex items-center gap-3">
            <i className="fas fa-user-md text-brand-primary text-sm" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-text-tertiary">{t('patient_name')}</p>
              <p className="font-bold text-text-primary text-xs sm:text-sm truncate">
                {booking.patientName}
              </p>
              {booking.doctorName && (
                <p className="text-xs text-text-secondary truncate">
                  {formatDoctorDisplay(booking.doctorName)}
                </p>
              )}
            </div>
          </div>
        </div>

        {booking.triageSummary && (
          <div className="p-3 rounded-lg bg-brand-tint/40 border border-brand-primary/20 flex items-start gap-2.5">
            <i className="fas fa-file-medical text-brand-primary mt-0.5 text-xs flex-shrink-0" />
            <p className="text-xs text-text-secondary leading-relaxed line-clamp-2">
              {booking.triageSummary}
            </p>
          </div>
        )}
      </div>
    );
  }
);

const BookingHistory = ({ onBack }: { onBack: () => void }) => {
  const [bookings, setBookings] = useState<BookingDetails[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState<BookingDetails | null>(null);
  const [showRescheduleModal, setShowRescheduleModal] = useState<BookingDetails | null>(null);
  const [showRxModal, setShowRxModal] = useState<BookingDetails | null>(null);
  const [queueMap, setQueueMap] = useState<Record<string, QueueStatus>>({});
  const [isCancelling, setIsCancelling] = useState(false);
  const [isRescheduling, setIsRescheduling] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState<Date | null>(null);
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [rescheduleError, setRescheduleError] = useState('');
  const { t, i18n } = useTranslation();
  const availableDays = useMemo(() => getDaysAhead(7), []);

  const loadQueueStatuses = useCallback(async (list: BookingDetails[]) => {
    const active = list.filter((b) => isBookingUpcoming(b) && b.status !== 'CANCELLED').slice(0, 3);
    if (active.length === 0) return;
    const entries = await Promise.all(
      active.map(async (b) => {
        try {
          const qs = await fetchQueueStatus(b.token);
          return [b.token, qs] as const;
        } catch {
          return null;
        }
      })
    );
    const map: Record<string, QueueStatus> = {};
    entries.forEach((e) => {
      if (e) map[e[0]] = e[1];
    });
    setQueueMap(map);
  }, []);

  useEffect(() => {
    const fetchHistory = async () => {
      const cachedData = localStorage.getItem(HISTORY_CACHE_KEY);
      if (cachedData) {
        try {
          setBookings(JSON.parse(cachedData));
        } catch {
          localStorage.removeItem(HISTORY_CACHE_KEY);
        }
      }

      setIsLoading(true);
      setError(null);
      setIsOffline(false);

      try {
        const token = localStorage.getItem('healthAppToken');
        const response = await fetch(`${BACKEND_URL}/api/bookings`, {
          headers: {
            Authorization: `Bearer ${token}`,
            'ngrok-skip-browser-warning': 'true',
          },
        });
        if (!response.ok) {
          const jsonData = await response.json().catch(() => ({}));
          throw new Error(jsonData.message || 'Failed to fetch booking history.');
        }
        const data = await response.json();
        setBookings(data);
        localStorage.setItem(HISTORY_CACHE_KEY, JSON.stringify(data));
        loadQueueStatuses(data);
      } catch (err) {
        const isNetworkError = err instanceof TypeError;
        if (!navigator.onLine || isNetworkError) {
          setIsOffline(true);
          if (!cachedData) {
            setError(t('error_offline_no_cache'));
          } else {
            setError(null);
          }
        } else if (err instanceof Error) {
          setError(err.message);
        } else {
          setError(t('error_server_connect'));
        }
      } finally {
        setIsLoading(false);
      }
    };
    fetchHistory();

    // Live SSE queue subscription
    const authToken = localStorage.getItem('healthAppToken');
    if (!authToken || typeof EventSource === 'undefined') return;
    const es = new EventSource(`${BACKEND_URL}/api/events/queue?token=${encodeURIComponent(authToken)}`);
    es.addEventListener('queue_update', () => {
      fetchHistory();
    });
    return () => es.close();
  }, [t, loadQueueStatuses]);

  const handleConfirmCancel = async () => {
    if (!showCancelModal) return;
    setIsCancelling(true);
    setError(null);
    try {
      const authToken = localStorage.getItem('healthAppToken');
      const response = await fetch(`${BACKEND_URL}/api/bookings/${showCancelModal.token}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'ngrok-skip-browser-warning': 'true',
        },
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || 'Failed to cancel booking.');
      }
      const updatedBookings = bookings.map((b) =>
        b.token === showCancelModal.token ? { ...b, status: 'CANCELLED' as const } : b
      );
      setBookings(updatedBookings);
      localStorage.setItem(HISTORY_CACHE_KEY, JSON.stringify(updatedBookings));
    } catch (err: any) {
      setError(err.message || t('error_server_connect'));
    } finally {
      setIsCancelling(false);
      setShowCancelModal(null);
    }
  };

  const handleConfirmReschedule = useCallback(async () => {
    if (!showRescheduleModal || !rescheduleDate || !rescheduleTime) {
      setRescheduleError(t('error_hospital_date_time'));
      return;
    }
    setIsRescheduling(true);
    setRescheduleError('');
    try {
      const authToken = localStorage.getItem('healthAppToken');
      const newDate = rescheduleDate.toLocaleDateString(i18n.language, {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
      const newDateISO = toLocalISODate(rescheduleDate);
      const response = await fetch(
        `${BACKEND_URL}/api/bookings/${showRescheduleModal.token}/reschedule`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
            'ngrok-skip-browser-warning': 'true',
          },
          body: JSON.stringify({ date: newDate, dateISO: newDateISO, time: rescheduleTime }),
        }
      );
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to reschedule.');
      }
      const updated = await response.json();
      const updatedBookings = bookings.map((b) =>
        b.token === showRescheduleModal.token
          ? {
              ...b,
              date: updated.date,
              dateISO: updated.dateISO || newDateISO,
              time: updated.time,
              status: 'PENDING' as const,
            }
          : b
      );
      setBookings(updatedBookings);
      localStorage.setItem(HISTORY_CACHE_KEY, JSON.stringify(updatedBookings));
      setShowRescheduleModal(null);
      setRescheduleDate(null);
      setRescheduleTime('');
    } catch (err: any) {
      setRescheduleError(err.message || t('error_server_connect'));
    } finally {
      setIsRescheduling(false);
    }
  }, [showRescheduleModal, rescheduleDate, rescheduleTime, bookings, t, i18n.language]);

  return (
    <>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
              Patient OPD Ledger
            </p>
            <h2 className="text-2xl font-extrabold text-text-primary mt-0.5">
              {t('booking_history_title')}
            </h2>
            <p className="text-sm text-text-secondary mt-0.5">{t('booking_history_desc')}</p>
          </div>
          <button type="button" onClick={onBack} className="btn-secondary px-4 py-2 text-xs self-start">
            <i className="fas fa-arrow-left mr-1.5" />
            {t('back_to_home')}
          </button>
        </div>

        {error && (
          <div className="px-4 py-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 rounded-lg text-xs font-medium flex items-center gap-2">
            <i className="fas fa-circle-exclamation" />
            <span>{error}</span>
          </div>
        )}

        {isOffline && bookings.length > 0 && (
          <div className="px-4 py-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 rounded-lg text-xs font-medium flex items-center gap-2">
            <i className="fas fa-wifi" />
            <span>{t('showing_cached_data')}</span>
          </div>
        )}

        <div className="space-y-4">
          {isLoading && bookings.length === 0 ? (
            <div className="clinical-card py-14 flex flex-col items-center gap-3">
              <div className="w-9 h-9 border-[3px] border-border-primary border-t-brand-primary rounded-full animate-spin" />
              <p className="text-text-tertiary text-xs font-semibold">Loading appointments...</p>
            </div>
          ) : bookings.length > 0 ? (
            bookings.map((booking, index) => (
              <HistoryItem
                key={`${booking.token}-${index}`}
                booking={booking}
                tokenLabel={t('token')}
                isUpcoming={isBookingUpcoming(booking)}
                queueStatus={queueMap[booking.token]}
                onCancel={() => setShowCancelModal(booking)}
                onViewPrescription={() => setShowRxModal(booking)}
                onReschedule={() => {
                  setShowRescheduleModal(booking);
                  setRescheduleDate(null);
                  setRescheduleTime('');
                  setRescheduleError('');
                }}
              />
            ))
          ) : (
            !error && (
              <div className="text-center py-14 clinical-card space-y-3">
                <div className="w-12 h-12 bg-bg-tertiary rounded-xl flex items-center justify-center mx-auto text-text-tertiary">
                  <i className="fas fa-calendar-times text-xl" />
                </div>
                <h3 className="text-base font-bold text-text-primary">{t('no_bookings_found')}</h3>
                <p className="text-text-secondary text-sm max-w-xs mx-auto">
                  {t('no_bookings_desc')}
                </p>
              </div>
            )
          )}
        </div>
      </div>

      {/* e-Prescription Modal */}
      {showRxModal && showRxModal.prescription && (
        <div className="fixed inset-0 bg-black/65 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="clinical-card max-w-xl w-full overflow-hidden shadow-clinical-lg max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-border-primary bg-bg-primary flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
                  Digital Clinical Prescription (e-Rx)
                </p>
                <h3 className="text-lg font-extrabold text-text-primary mt-0.5">
                  {showRxModal.hospital}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRxModal(null)}
                className="w-8 h-8 rounded-lg bg-bg-tertiary flex items-center justify-center text-text-secondary hover:text-text-primary no-print"
              >
                <i className="fas fa-times text-xs" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-sm">
              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-bg-primary border border-border-primary text-xs">
                <div>
                  <span className="text-text-tertiary">Patient:</span>{' '}
                  <strong className="text-text-primary">{showRxModal.patientName}</strong>
                </div>
                <div>
                  <span className="text-text-tertiary">Token:</span>{' '}
                  <strong className="font-mono text-brand-primary">{showRxModal.token}</strong>
                </div>
                <div>
                  <span className="text-text-tertiary">Clinician:</span>{' '}
                  <strong className="text-text-primary">
                    {showRxModal.prescription.prescribedBy || showRxModal.doctorName || 'Attending Physician'}
                  </strong>
                </div>
                <div>
                  <span className="text-text-tertiary">Date:</span>{' '}
                  <strong className="text-text-primary">
                    {showRxModal.prescription.prescribedAt
                      ? new Date(showRxModal.prescription.prescribedAt).toLocaleDateString()
                      : showRxModal.date}
                  </strong>
                </div>
              </div>

              {showRxModal.prescription.diagnosis && (
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary">
                    Clinical Diagnosis
                  </p>
                  <p className="font-bold text-text-primary mt-1">{showRxModal.prescription.diagnosis}</p>
                </div>
              )}

              {showRxModal.prescription.medications && showRxModal.prescription.medications.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
                    Rx — Prescribed Medications
                  </p>
                  <div className="rounded-xl border border-border-primary divide-y divide-border-primary">
                    {showRxModal.prescription.medications.map((med, i) => (
                      <div key={i} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-text-primary">
                            {i + 1}. {med.name}{' '}
                            <span className="font-mono text-xs text-brand-primary">{med.dosage}</span>
                          </p>
                          {med.instructions && (
                            <p className="text-xs text-text-secondary mt-0.5">{med.instructions}</p>
                          )}
                        </div>
                        <div className="font-mono text-xs text-text-secondary sm:text-right">
                          <span className="font-semibold text-text-primary">{med.frequency}</span> •{' '}
                          {med.duration}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {showRxModal.prescription.labTests && showRxModal.prescription.labTests.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary mb-1.5">
                    Recommended Investigations
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {showRxModal.prescription.labTests.map((test, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 rounded-md bg-bg-primary border border-border-primary text-xs font-semibold text-text-primary"
                      >
                        {test}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {showRxModal.prescription.followUpDate && (
                <p className="text-xs text-text-secondary">
                  Follow-up advised on:{' '}
                  <strong className="font-mono text-brand-primary">
                    {showRxModal.prescription.followUpDate}
                  </strong>
                </p>
              )}

              <div className="flex gap-2.5 pt-2 border-t border-border-primary no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn-primary flex-1 py-2.5 text-xs inline-flex items-center justify-center gap-2"
                >
                  <i className="fas fa-print" />
                  <span>Print / Save PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowRxModal(null)}
                  className="btn-secondary px-5 py-2.5 text-xs"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Modal */}
      {showCancelModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="clinical-card p-6 max-w-md w-full space-y-5 shadow-clinical-lg">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-600 flex items-center justify-center flex-shrink-0">
                <i className="fas fa-calendar-xmark" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-text-primary">
                  {t('confirm_cancellation_title')}
                </h3>
                <p className="text-sm text-text-secondary mt-1">
                  {t('confirm_cancellation_desc')}
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleConfirmCancel}
                disabled={isCancelling}
                className="flex-1 py-2.5 px-4 rounded-lg font-semibold text-sm text-white bg-red-600 hover:bg-red-700 transition-colors disabled:opacity-50"
              >
                {isCancelling ? <LoadingSpinner /> : t('yes_cancel')}
              </button>
              <button
                type="button"
                onClick={() => setShowCancelModal(null)}
                disabled={isCancelling}
                className="btn-secondary flex-1 py-2.5 text-sm"
              >
                {t('no_keep')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reschedule Modal */}
      {showRescheduleModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="clinical-card p-6 max-w-md w-full space-y-5 shadow-clinical-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-border-primary">
              <div>
                <h3 className="text-lg font-extrabold text-text-primary">
                  {t('reschedule_appointment')}
                </h3>
                <p className="text-xs text-text-secondary mt-0.5">
                  {showRescheduleModal.hospital.split(',')[0]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRescheduleModal(null)}
                className="w-8 h-8 rounded-lg bg-bg-tertiary flex items-center justify-center text-text-secondary hover:text-text-primary"
              >
                <i className="fas fa-times text-xs" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-bg-primary border border-border-primary text-xs">
              <p className="font-bold text-text-tertiary uppercase tracking-wider">Current Slot</p>
              <p className="font-bold text-text-primary mt-1">{showRescheduleModal.date}</p>
              <p className="font-mono text-text-secondary">{showRescheduleModal.time}</p>
            </div>

            <div>
              <p className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-2">
                Select New Date
              </p>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {availableDays.map((day) => {
                  const key = toLocalISODate(day);
                  const isSelected = rescheduleDate && toLocalISODate(rescheduleDate) === key;
                  return (
                    <button
                      type="button"
                      key={key}
                      onClick={() => setRescheduleDate(day)}
                      className={`flex-shrink-0 flex flex-col items-center px-3.5 py-2.5 rounded-lg border transition-colors ${
                        isSelected
                          ? 'bg-brand-primary border-brand-primary text-white'
                          : 'bg-bg-primary border-border-primary hover:border-brand-primary text-text-primary'
                      }`}
                    >
                      <span className="text-[10px] font-bold uppercase opacity-75">
                        {day.toLocaleDateString(i18n.language, { weekday: 'short' })}
                      </span>
                      <span className="text-base font-extrabold">{day.getDate()}</span>
                      <span className="text-[10px] opacity-75">
                        {day.toLocaleDateString(i18n.language, { month: 'short' })}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-2">
                Select New Time
              </p>
              <div className="grid grid-cols-2 gap-2">
                {TIME_SLOTS.map((slot) => (
                  <button
                    type="button"
                    key={slot}
                    onClick={() => setRescheduleTime(slot)}
                    className={`p-2.5 rounded-lg border font-mono text-xs font-semibold transition-colors ${
                      rescheduleTime === slot
                        ? 'bg-brand-primary border-brand-primary text-white'
                        : 'bg-bg-primary border-border-primary hover:border-brand-primary text-text-primary'
                    }`}
                  >
                    {slot}
                  </button>
                ))}
              </div>
            </div>

            {rescheduleError && (
              <p className="text-red-600 dark:text-red-400 text-xs">{rescheduleError}</p>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleConfirmReschedule}
                disabled={isRescheduling || !rescheduleDate || !rescheduleTime}
                className="btn-primary flex-1 py-2.5 text-sm inline-flex items-center justify-center gap-2"
              >
                {isRescheduling ? 'Saving...' : 'Confirm Reschedule'}
              </button>
              <button
                type="button"
                onClick={() => setShowRescheduleModal(null)}
                className="btn-secondary sm:w-28 py-2.5 text-sm"
              >
                {t('cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default BookingHistory;
