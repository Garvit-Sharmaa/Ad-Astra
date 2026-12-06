import { useState, useCallback, useEffect, lazy, Suspense } from 'react';
import { View, TriageResultData, BookingDetails, User } from './types';
import { useTranslation } from 'react-i18next';
import { BACKEND_URL } from './constants';
import {
  processAnalysisQueue,
  logoutSession,
  getOfflineResults,
  setOfflineResults as persistOfflineResults,
} from './services/AIService';

const LanguageSelector = lazy(() => import('./components/LanguageSelector'));
const Login = lazy(() => import('./components/Login'));
const Home = lazy(() => import('./components/Home'));
const SkinDetector = lazy(() => import('./components/SkinDetector'));
const SymptomChecker = lazy(() => import('./components/SymptomChecker'));
const LabReportAnalyzer = lazy(() => import('./components/LabReportAnalyzer'));
const TriageResult = lazy(() => import('./components/TriageResult'));
const TriageHistory = lazy(() => import('./components/TriageHistory'));
const Booking = lazy(() => import('./components/Booking'));
const Confirmation = lazy(() => import('./components/Confirmation'));
const Header = lazy(() => import('./components/Header'));
const BookingHistory = lazy(() => import('./components/BookingHistory'));
const Profile = lazy(() => import('./components/Profile'));
const Feedback = lazy(() => import('./components/Feedback'));
const Dashboard = lazy(() => import('./components/Dashboard'));

const LoadingComponent = () => (
  <div className="flex flex-col justify-center items-center min-h-[60vh] w-full gap-3">
    <div className="w-9 h-9 border-[3px] border-t-brand-primary border-border-primary rounded-full animate-spin" />
    <span className="text-xs font-semibold uppercase tracking-wider text-text-tertiary">Loading</span>
  </div>
);

const SPECIALTY_PATTERNS: Array<{ pattern: RegExp; specialty: string }> = [
  { pattern: /\bdermatolog/i, specialty: 'Dermatology' },
  { pattern: /\bcardiolog/i, specialty: 'Cardiology' },
  { pattern: /\borthoped/i, specialty: 'Orthopedics' },
  { pattern: /\bneurolog/i, specialty: 'Neurology' },
  { pattern: /\bgastroenterolog/i, specialty: 'Gastroenterology' },
  { pattern: /\bpsychiatr/i, specialty: 'Psychiatry' },
  { pattern: /\bpulmonolog/i, specialty: 'Pulmonology' },
  { pattern: /\bendocrinolog/i, specialty: 'Endocrinology' },
  { pattern: /\bophthalmolog/i, specialty: 'Ophthalmology' },
  {
    pattern: /\b(general physician|general medicine|general practitioner|primary care)\b/i,
    specialty: 'General Medicine',
  },
  { pattern: /\bent\b|\botolaryngolog/i, specialty: 'ENT' },
  { pattern: /\bpediatr/i, specialty: 'Pediatrics' },
  { pattern: /\bgynecolog/i, specialty: 'Gynecology' },
  { pattern: /\boncolog/i, specialty: 'Oncology' },
  { pattern: /\bnephrolog/i, specialty: 'Nephrology' },
  { pattern: /\burolog/i, specialty: 'Urology' },
];

const extractSpecialty = (suggestion?: string): string | null => {
  if (!suggestion) return null;
  for (const { pattern, specialty } of SPECIALTY_PATTERNS) {
    if (pattern.test(suggestion)) return specialty;
  }
  return null;
};

const formatTriageSummary = (res: TriageResultData | null): string | undefined => {
  if (!res) return undefined;
  const condition = res.likelyCondition || 'Clinical Assessment';
  return `[${res.conclusion}] ${condition}: ${res.explanation}`.slice(0, 1500);
};

const App = () => {
  const [currentView, setCurrentView] = useState<View>(View.Language);
  const { t, i18n } = useTranslation();
  const [result, setResult] = useState<TriageResultData | null>(null);
  const [suggestedSpecialty, setSuggestedSpecialty] = useState<string | null>(null);
  const [bookingDetails, setBookingDetails] = useState<BookingDetails | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(
    () => (localStorage.getItem('healthAppTheme') as 'dark' | 'light') || 'light'
  );
  const [user, setUser] = useState<User | null>(null);
  const [isInitialized, setIsInitialized] = useState(false);
  const [offlineResults, setOfflineResults] = useState<TriageResultData[]>([]);

  useEffect(() => {
    import('@capgo/capacitor-updater')
      .then(({ CapacitorUpdater }) => CapacitorUpdater.notifyAppReady())
      .catch(() => {
        // Not running inside Capacitor native shell
      });
  }, []);

  useEffect(() => {
    const savedToken = localStorage.getItem('healthAppToken');
    const savedUser = localStorage.getItem('healthAppUser');
    const savedLang = localStorage.getItem('healthAppLang');

    if (!savedLang) {
      setCurrentView(View.Language);
    } else {
      if (i18n.language !== savedLang) {
        i18n.changeLanguage(savedLang);
      }
      if (savedToken && savedUser) {
        try {
          const parsedUser = JSON.parse(savedUser) as User;
          setUser(parsedUser);
          setCurrentView(View.Home);
        } catch {
          localStorage.removeItem('healthAppUser');
          localStorage.removeItem('healthAppToken');
          setCurrentView(View.Login);
        }
      } else {
        setCurrentView(View.Login);
      }
    }
    setIsInitialized(true);
  }, [i18n]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(theme);
    localStorage.setItem('healthAppTheme', theme);
  }, [theme]);

  useEffect(() => {
    const handleOnline = () => {
      processAnalysisQueue();
    };
    window.addEventListener('online', handleOnline);
    if (navigator.onLine) {
      processAnalysisQueue();
    }
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  useEffect(() => {
    const loadOfflineResults = async () => {
      const results = await getOfflineResults();
      if (results.length > 0) {
        setOfflineResults(results);
      }
    };
    window.addEventListener('queueProcessed', loadOfflineResults);
    loadOfflineResults();
    return () => window.removeEventListener('queueProcessed', loadOfflineResults);
  }, []);

  const incrementAiCheckCount = () => {
    const prev = parseInt(localStorage.getItem('totalAiChecks') || '0', 10);
    localStorage.setItem('totalAiChecks', String(prev + 1));
  };

  const navigateTo = useCallback((view: View) => {
    setCurrentView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleViewOfflineResult = async () => {
    const target = offlineResults[0];
    if (!target) return;
    const remaining = offlineResults.slice(1);
    setOfflineResults(remaining);
    await persistOfflineResults(remaining);
    setResult(target);
    setSuggestedSpecialty(extractSpecialty(target.doctorSuggestion));
    incrementAiCheckCount();
    navigateTo(View.Result);
  };

  const dismissOfflineBanner = async () => {
    setOfflineResults([]);
    await persistOfflineResults([]);
  };

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleLanguageSelect = useCallback(
    (lang: string) => {
      i18n.changeLanguage(lang);
      localStorage.setItem('healthAppLang', lang);
      if (user) {
        navigateTo(View.Home);
      } else {
        navigateTo(View.Login);
      }
    },
    [i18n, user, navigateTo]
  );

  const handleLoginSuccess = useCallback(
    ({ user: loggedInUser, token }: { user: User; token: string }) => {
      setUser(loggedInUser);
      localStorage.setItem('healthAppUser', JSON.stringify(loggedInUser));
      localStorage.setItem('healthAppToken', token);
      navigateTo(View.Home);
    },
    [navigateTo]
  );

  const handleLogout = useCallback(async () => {
    await logoutSession();
    setUser(null);
    setResult(null);
    setSuggestedSpecialty(null);
    setBookingDetails(null);
    setOfflineResults([]);
    await persistOfflineResults([]);
    localStorage.removeItem('healthAppUser');
    localStorage.removeItem('healthAppToken');
    localStorage.removeItem('bookingHistoryCache');
    localStorage.removeItem('totalAiChecks');
    localStorage.removeItem('analysisResults');
    sessionStorage.removeItem('symptomChatSession');
    navigateTo(View.Login);
  }, [navigateTo]);

  const handleAnalysisComplete = useCallback(
    (res: TriageResultData, source: 'skin' | 'symptoms' | 'lab') => {
      incrementAiCheckCount();
      setResult({ ...res, source });
      setSuggestedSpecialty(extractSpecialty(res.doctorSuggestion));
      navigateTo(View.Result);
    },
    [navigateTo]
  );

  const renderView = () => {
    if (!isInitialized) return <LoadingComponent />;

    switch (currentView) {
      case View.Language:
        return <LanguageSelector onSelect={handleLanguageSelect} />;
      case View.Login:
        return <Login onLoginSuccess={handleLoginSuccess} onBack={() => navigateTo(View.Language)} />;
      case View.Home:
        return user ? (
          <Home user={user} onNavigate={navigateTo} />
        ) : (
          <Login onLoginSuccess={handleLoginSuccess} onBack={() => navigateTo(View.Language)} />
        );
      case View.Skin:
        return (
          <SkinDetector
            onBack={() => navigateTo(View.Home)}
            onAnalysisComplete={(res) => handleAnalysisComplete(res, 'skin')}
          />
        );
      case View.Symptoms:
        return (
          <SymptomChecker
            onBack={() => navigateTo(View.Home)}
            onAnalysisComplete={(res) => handleAnalysisComplete(res, 'symptoms')}
            onNavigate={navigateTo}
          />
        );
      case View.LabReport:
        return (
          <LabReportAnalyzer
            onBack={() => navigateTo(View.Home)}
            onAnalysisComplete={(res) => handleAnalysisComplete(res, 'lab')}
          />
        );
      case View.TriageHistory:
        return (
          <TriageHistory
            onBack={() => navigateTo(View.Home)}
            onOpenReport={(rep) => {
              setResult(rep);
              setSuggestedSpecialty(extractSpecialty(rep.doctorSuggestion));
              navigateTo(View.Result);
            }}
            onBookFromReport={(rep) => {
              setResult(rep);
              setSuggestedSpecialty(extractSpecialty(rep.doctorSuggestion));
              navigateTo(View.Booking);
            }}
          />
        );
      case View.Result:
        return result ? (
          <TriageResult
            result={result}
            onNavigate={(view) => {
              if (view === View.Booking) {
                setSuggestedSpecialty(extractSpecialty(result.doctorSuggestion));
              }
              navigateTo(view);
            }}
            onReset={() => navigateTo(View.Home)}
          />
        ) : (
          user && <Home user={user} onNavigate={navigateTo} />
        );
      case View.Booking:
        return (
          user && (
            <Booking
              user={user}
              onBack={() => navigateTo(View.Home)}
              onBookingComplete={async (d) => {
                const authToken = localStorage.getItem('healthAppToken');
                const payload: BookingDetails = {
                  ...d,
                  triageSummary: d.triageSummary || formatTriageSummary(result),
                };
                const response = await fetch(`${BACKEND_URL}/api/bookings`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${authToken}`,
                    'ngrok-skip-browser-warning': 'true',
                  },
                  body: JSON.stringify(payload),
                });
                if (!response.ok) {
                  const err = await response.json().catch(() => ({}));
                  throw new Error(err.message || 'Failed to confirm booking. Please try again.');
                }
                const confirmed = await response.json();
                setBookingDetails(confirmed);
                navigateTo(View.Confirmation);
              }}
              theme={theme}
              suggestedSpecialty={suggestedSpecialty}
            />
          )
        );
      case View.Confirmation:
        return <Confirmation details={bookingDetails} onDone={() => navigateTo(View.Home)} />;
      case View.History:
        return <BookingHistory onBack={() => navigateTo(View.Home)} />;
      case View.Profile:
        return (
          user && (
            <Profile
              user={user}
              onBack={() => navigateTo(View.Home)}
              onUpdateUser={(u, newToken) => {
                setUser(u);
                localStorage.setItem('healthAppUser', JSON.stringify(u));
                if (newToken) {
                  localStorage.setItem('healthAppToken', newToken);
                }
              }}
            />
          )
        );
      case View.Dashboard:
        return (
          user && (
            <Dashboard
              user={user}
              onBack={() => navigateTo(View.Home)}
              onNavigate={navigateTo}
              onLogout={handleLogout}
            />
          )
        );
      case View.Feedback:
        return user && <Feedback onBack={() => navigateTo(View.Home)} />;
      default:
        return <LanguageSelector onSelect={handleLanguageSelect} />;
    }
  };

  const showHeader = Boolean(user && currentView !== View.Language && currentView !== View.Login);

  const containerMaxWidth =
    currentView === View.Dashboard
      ? 'max-w-6xl'
      : currentView === View.Booking ||
          currentView === View.Home ||
          currentView === View.History ||
          currentView === View.TriageHistory
        ? 'max-w-4xl'
        : currentView === View.Language || currentView === View.Login
          ? 'max-w-lg'
          : 'max-w-3xl';

  return (
    <div className="min-h-screen font-sans bg-bg-primary text-text-primary transition-colors duration-200 flex flex-col">
      <Suspense fallback={null}>
        {showHeader && (
          <Header
            onHomeClick={() => navigateTo(View.Home)}
            showHome={currentView !== View.Home}
            currentView={currentView}
            onNavigate={navigateTo}
            onToggleTheme={handleToggleTheme}
            theme={theme}
            onLogout={handleLogout}
            user={user}
          />
        )}
      </Suspense>

      <main className="flex-grow">
        <div className={`container mx-auto ${containerMaxWidth} px-4 sm:px-6 py-6 sm:py-8`}>
          <div key={currentView} className="animate-fade-scale-in">
            <Suspense fallback={<LoadingComponent />}>{renderView()}</Suspense>
          </div>
        </div>
      </main>

      {offlineResults.length > 0 && (
        <div
          role="alert"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md no-print"
          style={{ animation: 'slideUpFade 0.3s ease-out' }}
        >
          <div className="clinical-card border-l-4 border-l-brand-primary p-4 flex items-center gap-3.5 shadow-clinical-lg">
            <div className="w-10 h-10 rounded-lg bg-brand-tint flex items-center justify-center flex-shrink-0 text-brand-primary">
              <i className="fas fa-file-medical text-base" />
            </div>

            <div className="flex-grow min-w-0">
              <p className="font-bold text-text-primary text-sm">
                {offlineResults.length === 1
                  ? t('offline_result_ready')
                  : `${offlineResults.length} offline reports ready`}
              </p>
              <p className="text-text-secondary text-xs mt-0.5 truncate">
                {t('offline_result_desc')}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                id="view-offline-result-btn"
                onClick={handleViewOfflineResult}
                className="px-3 py-1.5 bg-brand-primary text-white text-xs font-semibold rounded-md hover:bg-brand-primary-dark transition-colors"
              >
                {t('view')}
              </button>
              <button
                onClick={dismissOfflineBanner}
                className="w-7 h-7 rounded-md bg-bg-tertiary flex items-center justify-center text-text-secondary hover:text-text-primary transition-colors"
                aria-label="Dismiss"
              >
                <i className="fas fa-times text-xs" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
