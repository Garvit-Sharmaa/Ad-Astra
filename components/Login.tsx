import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { User, UserRole } from '../types';
import LoadingSpinner from './LoadingSpinner';
import { BACKEND_URL } from '../constants';

interface LoginProps {
  onLoginSuccess: (data: { user: User; token: string }) => void;
  onBack: () => void;
}

type LoginStep = 'role_select' | 'credentials' | 'otp_verify';

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'ngrok-skip-browser-warning': 'true',
};

const Login = ({ onLoginSuccess, onBack }: LoginProps) => {
  const [step, setStep] = useState<LoginStep>('role_select');
  const [role, setRole] = useState<UserRole>('PATIENT');
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  const { t } = useTranslation();

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const resetState = () => {
    setStep('role_select');
    setError(null);
    setInfoMessage(null);
    setIdentifier('');
    setName('');
    setPassword('');
    setOtp('');
  };

  const handleRoleSelect = (selectedRole: UserRole) => {
    setRole(selectedRole);
    setError(null);
    setInfoMessage(null);
    setStep('credentials');
  };

  const handleGuestLogin = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(`${BACKEND_URL}/api/auth/guest`, {
        method: 'POST',
        headers: JSON_HEADERS,
      });
      const data = await response.json();
      if (response.ok) {
        onLoginSuccess(data);
      } else {
        setError(data.message || 'Guest login failed.');
      }
    } catch {
      setError('Unable to reach the server. Please check your connection.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(`${BACKEND_URL}/api/auth/login-staff`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ email: identifier.trim(), password, role }),
      });
      const data = await response.json();
      if (response.ok) {
        onLoginSuccess(data);
      } else {
        setError(data.message || 'Invalid credentials. Please check your ID and Password.');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const requestOtpCode = async () => {
    setIsLoading(true);
    setError(null);
    setInfoMessage(null);
    try {
      const response = await fetch(`${BACKEND_URL}/api/auth/request-otp`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ phone: identifier.trim() }),
      });

      if (response.ok) {
        setStep('otp_verify');
        setResendCooldown(30);
        setInfoMessage('Verification code sent.');
      } else {
        const data = await response.json().catch(() => ({}));
        setError(data.message || 'Failed to send OTP.');
      }
    } catch {
      setError('Failed to reach server.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequestOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = identifier.trim();
    if (!/^\d{10}$/.test(cleanPhone)) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    await requestOtpCode();
  };

  const handleResendOTP = async () => {
    if (resendCooldown > 0 || isLoading) return;
    await requestOtpCode();
  };

  const handleVerifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError('Please enter the 6-digit code.');
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(`${BACKEND_URL}/api/auth/login-patient`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ phone: identifier.trim(), otp: cleanOtp, name: name.trim() }),
      });
      const data = await response.json();
      if (response.ok) {
        onLoginSuccess(data);
      } else {
        setError(data.message || 'Invalid OTP code.');
      }
    } catch {
      setError('Verification failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const roleTitle =
    role === 'PATIENT' ? 'Patient Login' : role === 'DOCTOR' ? 'Doctor Login' : 'Hospital Login';

  return (
    <div className="flex flex-col min-h-[82vh] justify-center items-center py-4">
      <div className="w-full clinical-card overflow-hidden">
        {/* Top Header */}
        <div className="px-6 py-6 sm:px-8 border-b border-border-primary bg-bg-secondary">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-brand-tint border border-brand-primary/20 flex items-center justify-center text-brand-primary flex-shrink-0">
              <i
                className={`fas ${
                  step === 'role_select'
                    ? 'fa-hospital-user'
                    : role === 'PATIENT'
                      ? 'fa-user-check'
                      : role === 'DOCTOR'
                        ? 'fa-user-md'
                        : 'fa-hospital'
                } text-lg`}
              />
            </div>
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-text-primary">
                {step === 'role_select'
                  ? t('login_title')
                  : step === 'otp_verify'
                    ? 'Verify Identity'
                    : roleTitle}
              </h2>
              <p className="text-text-secondary text-xs sm:text-sm mt-0.5">
                {step === 'role_select'
                  ? 'Select your clinical portal access level'
                  : step === 'otp_verify'
                    ? `Enter the 6-digit code sent to +91 ${identifier}`
                    : role === 'PATIENT'
                      ? 'Register or sign in with your mobile number'
                      : 'Sign in with your facility credentials'}
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-5">
          {error && (
            <div
              role="alert"
              className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 text-xs font-medium px-3.5 py-3 rounded-lg flex items-center gap-2.5"
            >
              <i className="fas fa-circle-exclamation flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {infoMessage && !error && (
            <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-xs font-medium px-3.5 py-3 rounded-lg flex items-center gap-2.5">
              <i className="fas fa-check-circle flex-shrink-0" />
              <span>{infoMessage}</span>
            </div>
          )}

          {/* Step 1: Role Selection */}
          {step === 'role_select' && (
            <div className="space-y-3">
              <RoleButton
                icon="fa-user-injured"
                title="As a Patient"
                desc="Symptom triage, skin review & OPD booking"
                accent="text-brand-primary bg-brand-tint"
                onClick={() => handleRoleSelect('PATIENT')}
              />
              <RoleButton
                icon="fa-user-md"
                title="As a Doctor"
                desc="Review patient queue & AI triage summaries"
                accent="text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50"
                onClick={() => handleRoleSelect('DOCTOR')}
              />
              <RoleButton
                icon="fa-hospital"
                title="As Admin / Hospital"
                desc="Manage OPD throughput, roster & analytics"
                accent="text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50"
                onClick={() => handleRoleSelect('HOSPITAL')}
              />

              <div className="relative py-2">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-border-primary" />
                </div>
                <div className="relative flex justify-center text-[11px] uppercase font-bold text-text-tertiary tracking-wider">
                  <span className="bg-bg-secondary px-3">Quick Access</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGuestLogin}
                disabled={isLoading}
                className="btn-secondary w-full py-3 text-sm flex items-center justify-center gap-2.5"
              >
                {isLoading ? (
                  <LoadingSpinner />
                ) : (
                  <>
                    <i className="fas fa-user text-text-tertiary" />
                    Continue as Guest
                  </>
                )}
              </button>
            </div>
          )}

          {/* Step 2: Credentials */}
          {step === 'credentials' && (
            <form
              onSubmit={role === 'PATIENT' ? handleRequestOTP : handleStaffLogin}
              noValidate={role === 'PATIENT'}
              className="space-y-5"
            >
              <div className="space-y-4">
                {role === 'PATIENT' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-full-name"
                      className="block text-xs font-bold text-text-secondary uppercase tracking-wider"
                    >
                      Full Name
                    </label>
                    <input
                      id="login-full-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="input-pro"
                      placeholder="John Doe"
                      required
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-identifier"
                    className="block text-xs font-bold text-text-secondary uppercase tracking-wider"
                  >
                    {role === 'PATIENT' ? 'Mobile Number' : 'Staff Email / ID'}
                  </label>
                  <input
                    id="login-identifier"
                    type={role === 'PATIENT' ? 'tel' : 'email'}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    maxLength={role === 'PATIENT' ? 10 : undefined}
                    className="input-pro"
                    placeholder={role === 'PATIENT' ? '9876543210' : 'rohan@delhi.gh'}
                    required
                  />
                </div>

                {role !== 'PATIENT' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-bold text-text-secondary uppercase tracking-wider"
                    >
                      Password
                    </label>
                    <input
                      id="login-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="input-pro"
                      placeholder="Enter your password"
                      required
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2.5 pt-1">
                <button
                  type="submit"
                  className="btn-primary w-full py-3.5 text-sm flex items-center justify-center gap-2"
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <LoadingSpinner />
                  ) : (
                    <>
                      <i className={`fas ${role === 'PATIENT' ? 'fa-paper-plane' : 'fa-right-to-bracket'}`} />
                      {role === 'PATIENT' ? 'Get OTP Code' : 'Sign In to Portal'}
                    </>
                  )}
                </button>
                <button type="button" onClick={resetState} className="btn-secondary w-full py-3 text-sm">
                  {t('back')}
                </button>
              </div>
            </form>
          )}

          {/* Step 3: OTP Verification */}
          {step === 'otp_verify' && (
            <form onSubmit={handleVerifyOTP} className="space-y-5 animate-fade-in">
              <div className="space-y-3">
                <label
                  htmlFor="login-otp"
                  className="block text-xs font-bold text-text-secondary uppercase tracking-wider text-center"
                >
                  6-Digit Verification Code
                </label>
                <input
                  id="login-otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                  className="input-pro text-center text-2xl font-mono tracking-[0.45em] py-3.5"
                  placeholder="000000"
                  autoFocus
                  required
                />
                <p className="text-center text-xs text-text-secondary">
                  Didn&apos;t receive a code?{' '}
                  <button
                    type="button"
                    onClick={handleResendOTP}
                    disabled={resendCooldown > 0 || isLoading}
                    className="text-brand-primary font-bold hover:underline disabled:opacity-50 disabled:no-underline"
                  >
                    {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend'}
                  </button>
                </p>
              </div>

              <div className="flex flex-col gap-2.5 pt-1">
                <button type="submit" className="btn-primary w-full py-3.5 text-sm" disabled={isLoading}>
                  {isLoading ? <LoadingSpinner /> : 'Verify & Start Triage'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfoMessage(null);
                    setStep('credentials');
                  }}
                  className="btn-secondary w-full py-3 text-sm"
                >
                  Change Details
                </button>
              </div>

              {import.meta.env.DEV && (
                <div className="p-3 rounded-lg bg-bg-primary border border-border-primary text-center">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary">
                    Development Demo Mode
                  </p>
                  <p className="text-xs text-text-secondary mt-0.5">
                    For unverified test numbers, use code <span className="font-mono font-bold text-brand-primary">123456</span>
                  </p>
                </div>
              )}
            </form>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={onBack}
        className="mt-5 inline-flex items-center gap-2 text-text-secondary hover:text-brand-primary font-semibold text-xs transition-colors"
      >
        <i className="fas fa-globe" />
        Change Language
      </button>
    </div>
  );
};

interface RoleBtnProps {
  icon: string;
  title: string;
  desc: string;
  accent: string;
  onClick: () => void;
}

const RoleButton = ({ icon, title, desc, accent, onClick }: RoleBtnProps) => (
  <button
    type="button"
    onClick={onClick}
    className="group w-full flex items-center gap-3.5 p-4 rounded-xl bg-bg-primary border border-border-primary hover:border-brand-primary hover:bg-brand-tint/30 transition-all text-left"
  >
    <div className={`w-11 h-11 rounded-lg ${accent} flex items-center justify-center flex-shrink-0`}>
      <i className={`fas ${icon} text-lg`} />
    </div>
    <div className="flex-grow min-w-0">
      <p className="font-bold text-text-primary text-sm">{title}</p>
      <p className="text-xs text-text-secondary truncate">{desc}</p>
    </div>
    <i className="fas fa-chevron-right text-xs text-text-tertiary group-hover:text-brand-primary transition-colors" />
  </button>
);

export default Login;
