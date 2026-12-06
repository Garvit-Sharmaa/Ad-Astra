import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { BookingDetails, User, SlotAvailability } from '../types';
import { useTranslation } from 'react-i18next';
import LoadingSpinner from './LoadingSpinner';
import { BACKEND_URL } from '../constants';
import { fetchSlotAvailability } from '../services/AIService';

interface BookingProps {
  user: User;
  onBack: () => void;
  onBookingComplete: (details: BookingDetails) => Promise<void>;
  theme: 'dark' | 'light';
  suggestedSpecialty?: string | null;
}

interface Doctor {
  name: string;
  specialty: string;
}

interface Hospital {
  name: string;
  city: string;
  lat: number;
  lon: number;
  doctors: Doctor[];
}

const TIME_SLOTS = [
  '10:00 AM - 11:00 AM',
  '11:00 AM - 12:00 PM',
  '02:00 PM - 03:00 PM',
  '03:00 PM - 04:00 PM',
];

const getDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

const toLocalISODate = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const matchSpecialtyOption = (suggested: string, available: string[]): string | null => {
  const norm = suggested.toLowerCase().trim();
  const exact = available.find((s) => s.toLowerCase() === norm);
  if (exact) return exact;

  // Handle canonical vs clinician title variants (e.g., Dermatology <-> Dermatologist, General Medicine <-> General Physician)
  const stem = norm.replace(/(ology|ologist|iatry|iatrist|ics|ician)$/i, '');
  if (stem.length >= 4) {
    const stemMatch = available.find((s) => s.toLowerCase().startsWith(stem));
    if (stemMatch) return stemMatch;
  }
  if (norm.includes('general')) {
    const genMatch = available.find((s) => s.toLowerCase().includes('general'));
    if (genMatch) return genMatch;
  }
  return null;
};

type BookingStep = 'details' | 'hospital' | 'slot' | 'confirm' | 'loading';

const Booking = ({ user, onBack, onBookingComplete, theme, suggestedSpecialty }: BookingProps) => {
  const { t, i18n } = useTranslation();
  const [step, setStep] = useState<BookingStep>('details');
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [isLoadingHospitals, setIsLoadingHospitals] = useState(true);
  const [yourName, setYourName] = useState(user.isGuest ? '' : user.name);
  const [phone, setPhone] = useState(user.isGuest ? '' : user.phone);
  const [bookingFor, setBookingFor] = useState<'self' | 'other'>('self');
  const [patientName, setPatientName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [selectedHospital, setSelectedHospital] = useState('');
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [displayDate, setDisplayDate] = useState(new Date());
  const [selectedTime, setSelectedTime] = useState('');
  const [selectedSpecialty, setSelectedSpecialty] = useState('');
  const [doctorSearchQuery, setDoctorSearchQuery] = useState('');
  const [hospitalSearchQuery, setHospitalSearchQuery] = useState('');
  const [selectedDoctor, setSelectedDoctor] = useState('');
  const [error, setError] = useState('');
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [animationClass, setAnimationClass] = useState('animate-slide-in-right');
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [slotAvailability, setSlotAvailability] = useState<SlotAvailability[]>([]);
  const [isCheckingSlots, setIsCheckingSlots] = useState(false);

  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Record<string, L.Marker>>({});
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const isSubmitting = useRef(false);
  const autoAppliedHospitalRef = useRef<string | null>(null);

  useEffect(() => {
    const fetchHospitals = async () => {
      setIsLoadingHospitals(true);
      try {
        const authToken = localStorage.getItem('healthAppToken');
        const response = await fetch(`${BACKEND_URL}/api/hospitals`, {
          headers: {
            Authorization: `Bearer ${authToken}`,
            'ngrok-skip-browser-warning': 'true',
          },
        });
        if (!response.ok) {
          const errBody = await response.json().catch(() => ({}));
          throw new Error(errBody.message || 'Could not fetch hospitals');
        }
        const data = await response.json();
        setHospitals(Array.isArray(data) ? data : []);
      } catch (err) {
        setError(err instanceof Error ? err.message : t('error_server_connect'));
      } finally {
        setIsLoadingHospitals(false);
      }
    };
    fetchHospitals();
  }, [t]);

  const filteredHospitals = useMemo(() => {
    if (!hospitalSearchQuery) return hospitals;
    const query = hospitalSearchQuery.toLowerCase().trim();
    return hospitals.filter(
      (h) => h.name.toLowerCase().includes(query) || h.city.toLowerCase().includes(query)
    );
  }, [hospitals, hospitalSearchQuery]);

  useEffect(() => {
    if (!selectedSpecialty) {
      setSelectedSpecialty(t('all_specialties'));
    }
  }, [t, selectedSpecialty]);

  const defaultIcon = useMemo(
    () =>
      new L.Icon({
        iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
        iconSize: [25, 41],
        iconAnchor: [12, 41],
        popupAnchor: [1, -34],
        shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
        shadowSize: [41, 41],
      }),
    []
  );

  const selectedIcon = useMemo(
    () =>
      new L.Icon({
        iconUrl:
          'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-green.png',
        iconSize: [25, 41],
        iconAnchor: [12, 41],
        popupAnchor: [1, -34],
        shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
        shadowSize: [41, 41],
      }),
    []
  );

  const hospitalDetails = hospitals.find((h) => h.name === selectedHospital);

  const availableSpecialties = useMemo(() => {
    if (!hospitalDetails) return [];
    const specialties = hospitalDetails.doctors.map((d) => d.specialty);
    return [t('all_specialties'), ...Array.from(new Set(specialties)).sort()];
  }, [hospitalDetails, t]);

  // Apply AI-suggested specialty once per hospital selection without locking out manual dropdown changes
  useEffect(() => {
    if (
      step === 'slot' &&
      suggestedSpecialty &&
      hospitalDetails &&
      autoAppliedHospitalRef.current !== hospitalDetails.name
    ) {
      autoAppliedHospitalRef.current = hospitalDetails.name;
      const matched = matchSpecialtyOption(suggestedSpecialty, availableSpecialties);
      if (matched) {
        setSelectedSpecialty(matched);
        const firstDoc = hospitalDetails.doctors.find((doc) => doc.specialty === matched);
        if (firstDoc) setSelectedDoctor(firstDoc.name);
      }
    }
  }, [step, suggestedSpecialty, availableSpecialties, hospitalDetails]);

  // Fetch real-time slot capacity whenever hospital, date, or clinician changes
  useEffect(() => {
    if (step !== 'slot' || !selectedHospital || !selectedDate) {
      setSlotAvailability([]);
      return;
    }
    let cancelled = false;
    setIsCheckingSlots(true);
    fetchSlotAvailability(selectedHospital, toLocalISODate(selectedDate), selectedDoctor || undefined)
      .then((slots) => {
        if (!cancelled) {
          setSlotAvailability(slots);
          const chosen = slots.find((s) => s.time === selectedTime);
          if (chosen && !chosen.available) setSelectedTime('');
        }
      })
      .catch(() => {
        if (!cancelled) setSlotAvailability([]);
      })
      .finally(() => {
        if (!cancelled) setIsCheckingSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [step, selectedHospital, selectedDate, selectedDoctor, selectedTime]);

  const filteredDoctors = useMemo(() => {
    if (!hospitalDetails) return [];
    let doctors = hospitalDetails.doctors;
    if (selectedSpecialty && selectedSpecialty !== t('all_specialties')) {
      doctors = doctors.filter((doctor) => doctor.specialty === selectedSpecialty);
    }
    return doctors.filter((doctor) =>
      doctor.name.toLowerCase().includes(doctorSearchQuery.toLowerCase())
    );
  }, [doctorSearchQuery, hospitalDetails, selectedSpecialty, t]);

  const handleSelectHospital = useCallback(
    (hospitalName: string) => {
      setSelectedHospital(hospitalName);
      autoAppliedHospitalRef.current = null;
      setSelectedSpecialty(t('all_specialties'));
      setSelectedDoctor('');
      setDoctorSearchQuery('');
      setSelectedDate(null);
      setSelectedTime('');
      setError('');
    },
    [t]
  );

  useEffect(() => {
    if (step === 'hospital' && mapContainerRef.current && !mapRef.current && hospitals.length > 0) {
      const map = L.map(mapContainerRef.current, { zoomControl: false }).setView([20.5937, 78.9629], 5);
      L.control.zoom({ position: 'topright' }).addTo(map);
      mapRef.current = map;

      const markers: Record<string, L.Marker> = {};
      hospitals.forEach((hospital) => {
        const popupEl = document.createElement('div');
        const titleEl = document.createElement('strong');
        titleEl.textContent = hospital.name;
        const cityEl = document.createElement('div');
        cityEl.textContent = hospital.city;
        popupEl.appendChild(titleEl);
        popupEl.appendChild(cityEl);

        const marker = L.marker([hospital.lat, hospital.lon], { icon: defaultIcon })
          .addTo(map)
          .bindPopup(popupEl);
        marker.on('click', () => handleSelectHospital(hospital.name));
        markers[hospital.name] = marker;
      });
      markersRef.current = markers;

      return () => {
        if (mapRef.current) {
          mapRef.current.remove();
          mapRef.current = null;
        }
        tileLayerRef.current = null;
        markersRef.current = {};
      };
    }
  }, [step, defaultIcon, hospitals, handleSelectHospital]);

  useEffect(() => {
    if (mapRef.current && hospitals.length > 0) {
      const map = mapRef.current;
      const filteredNames = new Set(filteredHospitals.map((h) => h.name));
      Object.keys(markersRef.current).forEach((name) => {
        const marker = markersRef.current[name];
        if (filteredNames.has(name)) {
          if (!map.hasLayer(marker)) marker.addTo(map);
        } else {
          if (map.hasLayer(marker)) map.removeLayer(marker);
        }
      });
    }
  }, [filteredHospitals, hospitals]);

  useEffect(() => {
    if (mapRef.current) {
      if (tileLayerRef.current && mapRef.current.hasLayer(tileLayerRef.current)) {
        mapRef.current.removeLayer(tileLayerRef.current);
      }
      const newTileLayer = L.tileLayer(
        theme === 'dark'
          ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
          : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        {
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }
      ).addTo(mapRef.current);
      tileLayerRef.current = newTileLayer;
    }
  }, [theme, step, hospitals]);

  useEffect(() => {
    if (!mapRef.current) return;
    Object.keys(markersRef.current).forEach((hospitalName) => {
      markersRef.current[hospitalName].setIcon(defaultIcon);
    });
    if (selectedHospital && markersRef.current[selectedHospital]) {
      const marker = markersRef.current[selectedHospital];
      marker.setIcon(selectedIcon);
      mapRef.current.flyTo(marker.getLatLng(), 13, { animate: true, duration: 0.9 });
    }
  }, [selectedHospital, selectedIcon, defaultIcon]);

  const changeStep = (newStep: BookingStep, direction: 'forward' | 'backward') => {
    setAnimationClass(direction === 'forward' ? 'animate-slide-in-right' : 'animate-slide-in-left');
    setStep(newStep);
  };

  const handleGoToHospitalStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (yourName.trim() && phone.length === 10 && /^\d+$/.test(phone)) {
      if (bookingFor === 'other' && (!patientName.trim() || !relationship.trim())) {
        setError(t('error_patient_details'));
        return;
      }
      setError('');
      changeStep('hospital', 'forward');
    } else {
      setError(t('error_name_phone'));
    }
  };

  const handleGoToSlotStep = () => {
    if (selectedHospital) {
      setError('');
      changeStep('slot', 'forward');
    } else {
      setError(t('error_select_hospital'));
    }
  };

  const handleGoToConfirmStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedDate && selectedTime) {
      setError('');
      changeStep('confirm', 'forward');
    } else {
      setError(t('error_hospital_date_time'));
    }
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting.current) return;

    if (!selectedDate) {
      setError(t('error_hospital_date_time'));
      return;
    }
    setError('');
    isSubmitting.current = true;
    setIsSubmittingBooking(true);
    setStep('loading');

    const details: BookingDetails = {
      hospital: selectedHospital,
      date: selectedDate.toLocaleDateString(i18n.language, {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      dateISO: toLocalISODate(selectedDate),
      time: selectedTime,
      token: `A-${Math.floor(100 + Math.random() * 900)}`,
      patientName: bookingFor === 'self' ? yourName.trim() : patientName.trim(),
      relationship: bookingFor === 'other' ? relationship.trim() : undefined,
      doctorName: selectedDoctor || undefined,
      yourName: yourName.trim(),
      phone: phone.trim(),
    };

    try {
      await onBookingComplete(details);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('error_server_connect');
      const isRateLimit = msg.includes('429') || msg.toLowerCase().includes('too many');
      setError(isRateLimit ? t('error_rate_limit') : msg);
      changeStep('confirm', 'backward');
    } finally {
      isSubmitting.current = false;
      setIsSubmittingBooking(false);
    }
  };

  const findNearestHospital = (lat: number, lon: number) => {
    const closest = hospitals.reduce(
      (prev, curr) => {
        const dist = getDistance(lat, lon, curr.lat, curr.lon);
        return dist < prev.dist ? { hospital: curr, dist } : prev;
      },
      { hospital: null as Hospital | null, dist: Infinity }
    );

    if (closest.hospital) {
      handleSelectHospital(closest.hospital.name);
      setLocationError(null);
    } else {
      setLocationError(t('location_no_hospital'));
    }
  };

  const handleDetectLocation = () => {
    if (!navigator.geolocation) {
      setLocationError(t('location_not_supported'));
      return;
    }
    setIsDetectingLocation(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        findNearestHospital(position.coords.latitude, position.coords.longitude);
        setIsDetectingLocation(false);
      },
      (err) => {
        let message = t('error_generic');
        if (err.code === err.PERMISSION_DENIED) message = t('location_denied');
        setLocationError(message);
        setIsDetectingLocation(false);
      },
      { timeout: 10000 }
    );
  };

  const Stepper = () => {
    const stepConfig = [
      { id: 'details', label: t('booking_step_details'), icon: 'fa-user-edit' },
      { id: 'hospital', label: t('booking_step_hospital'), icon: 'fa-hospital' },
      { id: 'slot', label: t('booking_step_slot'), icon: 'fa-calendar-check' },
      { id: 'confirm', label: t('booking_step_confirm'), icon: 'fa-check' },
    ];
    const steps: BookingStep[] = stepConfig.map((s) => s.id as BookingStep);
    const currentStepIndex = steps.indexOf(step);

    return (
      <div className="flex items-start w-full relative">
        <div className="absolute top-4 left-6 right-6 h-0.5 bg-border-primary" />
        <div
          className="absolute top-4 left-6 h-0.5 bg-brand-primary transition-all duration-300"
          style={{
            width: `calc(${(currentStepIndex / (steps.length - 1)) * 100}% - ${
              (currentStepIndex / (steps.length - 1)) * 48
            }px)`,
          }}
        />
        {stepConfig.map((s, index) => {
          const isCompleted = index < currentStepIndex;
          const isActive = index === currentStepIndex;
          return (
            <div key={s.id} className="flex-1 flex flex-col items-center relative z-10">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center border text-xs font-bold transition-colors ${
                  isActive || isCompleted
                    ? 'bg-brand-primary border-brand-primary text-white'
                    : 'bg-bg-secondary border-border-strong text-text-tertiary'
                }`}
              >
                <i className={`fas ${isCompleted ? 'fa-check' : s.icon} text-[11px]`} />
              </div>
              <p
                className={`mt-1.5 text-[11px] font-semibold ${
                  isActive || isCompleted ? 'text-brand-primary' : 'text-text-tertiary'
                }`}
              >
                {s.label}
              </p>
            </div>
          );
        })}
      </div>
    );
  };

  const renderCalendar = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const handlePrevMonth = () => {
      setDisplayDate(new Date(displayDate.getFullYear(), displayDate.getMonth() - 1, 1));
    };
    const handleNextMonth = () => {
      setDisplayDate(new Date(displayDate.getFullYear(), displayDate.getMonth() + 1, 1));
    };

    const month = displayDate.getMonth();
    const year = displayDate.getFullYear();
    const firstDayOfMonth = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const calendarDays = [];
    for (let i = 0; i < firstDayOfMonth; i++) {
      calendarDays.push(<div key={`empty-${i}`} className="w-9 h-9" />);
    }

    for (let i = 1; i <= daysInMonth; i++) {
      const currentDate = new Date(year, month, i);
      const isPast = currentDate < today;
      const isSelected = selectedDate && currentDate.getTime() === selectedDate.getTime();

      calendarDays.push(
        <button
          type="button"
          key={i}
          onClick={() => !isPast && setSelectedDate(currentDate)}
          disabled={isPast}
          className={`w-9 h-9 flex items-center justify-center rounded-lg text-sm font-semibold transition-colors ${
            isPast
              ? 'text-text-tertiary cursor-not-allowed opacity-35'
              : isSelected
                ? 'bg-brand-primary text-white'
                : 'hover:bg-bg-tertiary text-text-primary'
          }`}
        >
          {i}
        </button>
      );
    }

    const dayLabels = [...Array(7)].map((_, i) => {
      const day = new Date(Date.UTC(2023, 0, i + 1));
      return day.toLocaleDateString(i18n.language, { weekday: 'short' }).slice(0, 2);
    });

    const isPrevMonthDisabled =
      displayDate.getFullYear() === today.getFullYear() &&
      displayDate.getMonth() === today.getMonth();

    return (
      <div className="p-4 bg-bg-primary rounded-xl border border-border-primary">
        <div className="flex justify-between items-center mb-3">
          <button
            type="button"
            onClick={handlePrevMonth}
            disabled={isPrevMonthDisabled}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-bg-tertiary disabled:opacity-30 transition-colors"
            aria-label="Previous month"
          >
            <i className="fas fa-chevron-left text-xs" />
          </button>
          <h3 className="font-bold text-sm text-text-primary">
            {displayDate.toLocaleString(i18n.language, { month: 'long', year: 'numeric' })}
          </h3>
          <button
            type="button"
            onClick={handleNextMonth}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-bg-tertiary transition-colors"
            aria-label="Next month"
          >
            <i className="fas fa-chevron-right text-xs" />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-text-tertiary text-[11px] font-bold uppercase mb-2">
          {dayLabels.map((day, idx) => (
            <div key={idx}>{day}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1.5 place-items-center">{calendarDays}</div>
      </div>
    );
  };

  const renderStep = () => {
    switch (step) {
      case 'details':
        return (
          <form onSubmit={handleGoToHospitalStep} className="space-y-5">
            <div className="p-1 bg-bg-tertiary rounded-lg flex gap-1">
              <button
                type="button"
                onClick={() => setBookingFor('self')}
                className={`flex-1 py-2.5 rounded-md text-xs font-bold transition-colors ${
                  bookingFor === 'self'
                    ? 'bg-bg-secondary text-brand-primary shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <i className="fas fa-user mr-1.5" />
                {t('myself')}
              </button>
              <button
                type="button"
                onClick={() => setBookingFor('other')}
                className={`flex-1 py-2.5 rounded-md text-xs font-bold transition-colors ${
                  bookingFor === 'other'
                    ? 'bg-bg-secondary text-brand-primary shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <i className="fas fa-users mr-1.5" />
                {t('someone_else')}
              </button>
            </div>

            {bookingFor === 'other' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-bg-primary rounded-xl border border-border-primary animate-fade-in">
                <div>
                  <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                    {t('patient_name')}
                  </label>
                  <input
                    type="text"
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    className="input-base"
                    required
                    placeholder="Full Name"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                    {t('relationship_to_patient')}
                  </label>
                  <input
                    type="text"
                    value={relationship}
                    onChange={(e) => setRelationship(e.target.value)}
                    placeholder={t('relationship_placeholder')}
                    className="input-base"
                    required
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="yourName"
                  className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5"
                >
                  {t('your_name')}
                </label>
                <input
                  id="yourName"
                  type="text"
                  value={yourName}
                  onChange={(e) => setYourName(e.target.value)}
                  className="input-base"
                  placeholder="Enter full name"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="phone"
                  className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5"
                >
                  {t('your_mobile')}
                </label>
                <input
                  id="phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                  maxLength={10}
                  className="input-base font-mono"
                  placeholder="9876543210"
                  required
                />
              </div>
            </div>

            <div className="pt-3 border-t border-border-primary flex flex-col sm:flex-row gap-3">
              <button type="submit" className="btn-primary flex-grow py-3 text-sm">
                {t('next')} <i className="fas fa-arrow-right ml-1.5 text-xs" />
              </button>
              <button type="button" onClick={onBack} className="btn-secondary sm:w-32 py-3 text-sm">
                {t('back')}
              </button>
            </div>
          </form>
        );

      case 'hospital':
        return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-grow">
                <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-text-tertiary text-xs pointer-events-none" />
                <input
                  type="text"
                  placeholder={t('search_hospital_placeholder')}
                  value={hospitalSearchQuery}
                  onChange={(e) => setHospitalSearchQuery(e.target.value)}
                  className="input-base pl-9 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={handleDetectLocation}
                disabled={isDetectingLocation || hospitals.length === 0}
                className="btn-secondary px-4 py-2.5 text-xs inline-flex items-center justify-center gap-2 whitespace-nowrap text-brand-primary border-brand-primary/30"
              >
                {isDetectingLocation ? (
                  <LoadingSpinner />
                ) : (
                  <i className="fas fa-location-crosshairs" />
                )}
                <span>{isDetectingLocation ? t('detecting') : t('use_my_location')}</span>
              </button>
            </div>

            {locationError && (
              <p className="text-red-600 dark:text-red-400 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 px-3 py-2 rounded-lg">
                {locationError}
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div
                ref={mapContainerRef}
                className="h-64 md:h-[360px] w-full rounded-xl z-0 bg-bg-tertiary border border-border-primary overflow-hidden md:col-span-7"
              />
              <div className="h-[360px] w-full overflow-y-auto bg-bg-primary rounded-xl border border-border-primary flex flex-col md:col-span-5">
                <div className="px-3.5 py-2.5 bg-bg-secondary border-b border-border-primary sticky top-0 z-10 flex items-center justify-between">
                  <p className="font-bold text-text-primary text-xs uppercase tracking-wider">
                    {t('nearby_hospitals')}
                  </p>
                  <span className="font-mono text-[11px] text-text-tertiary">
                    {filteredHospitals.length}
                  </span>
                </div>
                <div className="p-2 space-y-1.5">
                  {isLoadingHospitals ? (
                    <div className="py-12 flex justify-center">
                      <LoadingSpinner />
                    </div>
                  ) : filteredHospitals.length > 0 ? (
                    filteredHospitals.map((h) => {
                      const active = selectedHospital === h.name;
                      return (
                        <button
                          type="button"
                          key={h.name}
                          onClick={() => handleSelectHospital(h.name)}
                          className={`w-full text-left p-3 rounded-lg transition-colors border ${
                            active
                              ? 'bg-brand-primary text-white border-brand-primary'
                              : 'bg-bg-secondary border-border-primary hover:border-brand-primary/50'
                          }`}
                        >
                          <p className={`font-bold text-sm ${active ? 'text-white' : 'text-text-primary'}`}>
                            {h.name.split(',')[0]}
                          </p>
                          <p className={`text-xs mt-0.5 ${active ? 'text-white/80' : 'text-text-secondary'}`}>
                            {h.city} • {h.doctors.length} clinicians
                          </p>
                        </button>
                      );
                    })
                  ) : (
                    <div className="text-center py-10 px-4">
                      <i className="fas fa-hospital text-text-tertiary text-2xl mb-2" />
                      <p className="text-text-secondary text-xs">{t('no_hospitals_found')}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-border-primary flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleGoToSlotStep}
                disabled={!selectedHospital}
                className="btn-primary flex-grow py-3 text-sm"
              >
                {t('next')} <i className="fas fa-arrow-right ml-1.5 text-xs" />
              </button>
              <button
                type="button"
                onClick={() => changeStep('details', 'backward')}
                className="btn-secondary sm:w-32 py-3 text-sm"
              >
                {t('back')}
              </button>
            </div>
          </div>
        );

      case 'slot':
        return (
          <form onSubmit={handleGoToConfirmStep} className="space-y-6">
            {hospitalDetails && hospitalDetails.doctors.length > 0 && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                      {t('filter_by_specialty')}
                    </label>
                    <select
                      value={selectedSpecialty}
                      onChange={(e) => {
                        setSelectedSpecialty(e.target.value);
                        setSelectedDoctor('');
                      }}
                      className="input-base text-sm"
                    >
                      {availableSpecialties.map((spec) => (
                        <option key={spec} value={spec}>
                          {spec}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                      {t('search_doctor_placeholder')}
                    </label>
                    <input
                      type="text"
                      value={doctorSearchQuery}
                      onChange={(e) => {
                        setDoctorSearchQuery(e.target.value);
                        setSelectedDoctor('');
                      }}
                      className="input-base text-sm"
                      placeholder="Dr. Name"
                    />
                  </div>
                </div>

                <div className="flex gap-2.5 overflow-x-auto pb-1">
                  {filteredDoctors.length > 0 ? (
                    filteredDoctors.map((doc) => {
                      const active = selectedDoctor === doc.name;
                      return (
                        <button
                          type="button"
                          key={doc.name}
                          onClick={() => setSelectedDoctor(doc.name)}
                          className={`flex-shrink-0 w-48 text-left p-3.5 rounded-xl border transition-colors relative ${
                            active
                              ? 'bg-brand-primary border-brand-primary text-white'
                              : 'bg-bg-primary border-border-primary hover:border-brand-primary/60'
                          }`}
                        >
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center mb-2.5 ${
                              active
                                ? 'bg-white/20 text-white'
                                : 'bg-brand-tint text-brand-primary'
                            }`}
                          >
                            <i className="fas fa-user-md text-sm" />
                          </div>
                          <p
                            className={`font-bold text-sm truncate ${
                              active ? 'text-white' : 'text-text-primary'
                            }`}
                          >
                            {doc.name}
                          </p>
                          <p
                            className={`text-xs truncate mt-0.5 ${
                              active ? 'text-white/80' : 'text-text-secondary'
                            }`}
                          >
                            {doc.specialty}
                          </p>
                          {active && (
                            <i className="fas fa-check-circle absolute top-3 right-3 text-white text-xs" />
                          )}
                        </button>
                      );
                    })
                  ) : (
                    <p className="text-text-secondary text-xs py-2">{t('no_doctors_found')}</p>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-2">
                  {t('select_date')}
                </label>
                {renderCalendar()}
              </div>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider">
                    {t('select_time_slot')}
                  </label>
                  {isCheckingSlots && (
                    <span className="text-[11px] text-text-tertiary">Checking capacity...</span>
                  )}
                </div>
                <div className="space-y-2.5">
                  {TIME_SLOTS.map((slot) => {
                    const active = selectedTime === slot;
                    const info = slotAvailability.find((s) => s.time === slot);
                    const isFull = Boolean(info && !info.available);
                    return (
                      <button
                        type="button"
                        key={slot}
                        disabled={isFull}
                        onClick={() => !isFull && setSelectedTime(slot)}
                        className={`w-full px-4 py-3 rounded-lg border text-sm font-semibold transition-colors flex items-center justify-between gap-2 ${
                          isFull
                            ? 'bg-bg-tertiary border-border-primary text-text-tertiary opacity-50 cursor-not-allowed'
                            : active
                              ? 'bg-brand-primary border-brand-primary text-white'
                              : 'bg-bg-primary border-border-primary text-text-primary hover:border-brand-primary/60'
                        }`}
                      >
                        <span className="font-mono text-xs sm:text-sm">{slot}</span>
                        <div className="flex items-center gap-2">
                          {info && (
                            <span
                              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                                isFull
                                  ? 'bg-red-500/15 text-red-500'
                                  : active
                                    ? 'bg-white/20 text-white'
                                    : 'bg-brand-tint text-brand-primary'
                              }`}
                            >
                              {isFull ? 'FULL' : `${info.remaining}/${info.capacity} left`}
                            </span>
                          )}
                          {active && <i className="fas fa-check-circle text-xs" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-border-primary flex flex-col sm:flex-row gap-3">
              <button type="submit" className="btn-primary flex-grow py-3 text-sm">
                {t('next')} <i className="fas fa-arrow-right ml-1.5 text-xs" />
              </button>
              <button
                type="button"
                onClick={() => changeStep('hospital', 'backward')}
                className="btn-secondary sm:w-32 py-3 text-sm"
              >
                {t('back')}
              </button>
            </div>
          </form>
        );

      case 'confirm':
        return (
          <form onSubmit={handleConfirmBooking} className="space-y-5">
            <div className="rounded-xl p-5 bg-bg-primary border border-border-primary space-y-3.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-brand-primary pb-3 border-b border-border-primary flex items-center gap-2">
                <i className="fas fa-clipboard-list" />
                Appointment Summary
              </h3>
              <SummaryRow
                label={t('patient_name')}
                value={bookingFor === 'self' ? yourName : patientName}
              />
              <SummaryRow label={t('hospital_label')} value={selectedHospital} />
              <SummaryRow
                label={t('date_time_label')}
                value={`${selectedDate?.toLocaleDateString(i18n.language, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}, ${selectedTime}`}
              />
              {selectedDoctor && (
                <SummaryRow label={t('preferred_doctor_label')} value={selectedDoctor} highlight />
              )}
            </div>

            <p className="text-text-tertiary text-center text-xs">{t('otp_prompt', { phone })}</p>

            <div className="pt-2 flex flex-col sm:flex-row gap-3">
              <button
                type="submit"
                disabled={isSubmittingBooking}
                className="btn-primary flex-grow py-3.5 text-sm inline-flex items-center justify-center gap-2"
              >
                {isSubmittingBooking ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>{t('confirming_appointment')}</span>
                  </>
                ) : error ? (
                  <>
                    <i className="fas fa-redo" />
                    <span>{t('retry_booking')}</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-calendar-check" />
                    <span>{t('confirm_booking')}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  changeStep('slot', 'backward');
                }}
                className="btn-secondary sm:w-32 py-3 text-sm"
              >
                {t('back')}
              </button>
            </div>
          </form>
        );

      case 'loading':
        return (
          <div className="flex flex-col items-center justify-center text-center py-16 gap-4">
            <div className="w-10 h-10 border-[3px] border-border-primary border-t-brand-primary rounded-full animate-spin" />
            <h3 className="text-base font-bold text-text-primary">{t('confirming_appointment')}</h3>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="clinical-card overflow-hidden">
      <div className="px-6 py-5 border-b border-border-primary bg-bg-secondary space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
              Outpatient Department Registration
            </p>
            <h2 className="text-xl font-extrabold text-text-primary mt-0.5">
              {t('book_appointment_title')}
            </h2>
          </div>
          {suggestedSpecialty && (
            <span className="hidden sm:inline-flex clinical-badge bg-brand-tint text-brand-primary">
              <i className="fas fa-stethoscope text-[10px]" />
              Recommended: {suggestedSpecialty}
            </span>
          )}
        </div>
        {step !== 'loading' && <Stepper />}
      </div>

      <div className="p-6 sm:p-8">
        {error && (
          <div
            role="alert"
            className="mb-5 px-4 py-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 rounded-lg text-xs font-medium flex items-center gap-2.5"
          >
            <i className="fas fa-circle-exclamation flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div key={step} className={animationClass}>
          {renderStep()}
        </div>
      </div>
    </div>
  );
};

const SummaryRow = ({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) => (
  <div className="flex justify-between items-start gap-4 text-sm">
    <span className="text-text-secondary flex-shrink-0">{label}</span>
    <span
      className={`font-bold text-right ${highlight ? 'text-brand-primary' : 'text-text-primary'}`}
    >
      {value}
    </span>
  </div>
);

export default Booking;
