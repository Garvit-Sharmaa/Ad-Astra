import { useState, useEffect, useRef, memo, useCallback } from 'react';
import { View, User } from '../types';
import { useTranslation } from 'react-i18next';

interface HeaderProps {
  onHomeClick: () => void;
  showHome: boolean;
  currentView: View;
  onNavigate: (view: View) => void;
  onToggleTheme: () => void;
  theme: 'dark' | 'light';
  onLogout: () => void;
  user: User | null;
}

const Header = ({
  onHomeClick,
  showHome,
  currentView,
  onNavigate,
  onToggleTheme,
  theme,
  onLogout,
  user,
}: HeaderProps) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { t } = useTranslation();

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (isMenuOpen && menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMenuOpen]);

  const handleMenuNavigate = useCallback(
    (view: View) => {
      onNavigate(view);
      setIsMenuOpen(false);
    },
    [onNavigate]
  );

  const handleLogoutClick = useCallback(() => {
    setIsMenuOpen(false);
    onLogout();
  }, [onLogout]);

  const themeToggleText =
    theme === 'dark' ? t('switch_to_light_mode') : t('switch_to_dark_mode');

  const isPatient = user?.role === 'PATIENT';

  return (
    <header className="sticky top-0 z-40 bg-bg-secondary/95 backdrop-blur-md border-b border-border-primary no-print">
      <div className="container mx-auto max-w-6xl flex justify-between items-center px-4 sm:px-6 h-16">
        {/* Brand Lockup */}
        <button
          type="button"
          onClick={onHomeClick}
          className="flex items-center gap-2.5 text-left group focus:outline-none"
        >
          <div className="w-9 h-9 rounded-lg bg-brand-primary text-white flex items-center justify-center shadow-sm">
            <i className="fas fa-staff-snake text-base" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-base font-extrabold tracking-tight text-text-primary">
                Ad Astra
              </span>
              <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-brand-tint text-brand-primary font-mono text-[10px] font-bold uppercase tracking-wider">
                Clinical
              </span>
            </div>
            {user?.hospitalName && (
              <p className="hidden md:block text-[11px] text-text-tertiary truncate max-w-[240px]">
                {user.hospitalName}
              </p>
            )}
          </div>
        </button>

        {/* Primary Clinical Nav (Desktop) */}
        <nav className="hidden md:flex items-center gap-1">
          <NavPill
            active={currentView === View.Home}
            icon="fa-house-medical"
            label={t('go_to_home')}
            onClick={onHomeClick}
          />
          {isPatient && (
            <>
              <NavPill
                active={currentView === View.History}
                icon="fa-calendar-check"
                label={t('appointment_history')}
                onClick={() => onNavigate(View.History)}
              />
              <NavPill
                active={currentView === View.TriageHistory}
                icon="fa-folder-open"
                label={t('triage_history_title')}
                onClick={() => onNavigate(View.TriageHistory)}
              />
            </>
          )}
          <NavPill
            active={currentView === View.Dashboard}
            icon="fa-chart-line"
            label={t('my_dashboard')}
            onClick={() => onNavigate(View.Dashboard)}
          />
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5">
          {showHome && (
            <button
              type="button"
              onClick={onHomeClick}
              className="md:hidden w-9 h-9 rounded-lg border border-border-primary bg-bg-primary hover:bg-bg-tertiary transition-colors flex items-center justify-center text-text-secondary"
              aria-label={t('go_to_home')}
            >
              <i className="fas fa-home text-sm" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            className="w-9 h-9 rounded-lg border border-border-primary bg-bg-primary hover:bg-bg-tertiary transition-colors flex items-center justify-center text-text-secondary"
            aria-label={themeToggleText}
            title={themeToggleText}
          >
            <i className={`fas ${theme === 'dark' ? 'fa-sun' : 'fa-moon'} text-sm`} />
          </button>

          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="flex items-center gap-2 h-9 px-2.5 rounded-lg border border-border-primary bg-bg-primary hover:bg-bg-tertiary transition-colors text-text-primary"
              aria-label="Open account menu"
              aria-expanded={isMenuOpen}
            >
              <span className="w-6 h-6 rounded-md bg-brand-primary text-white text-[11px] font-bold flex items-center justify-center">
                {(user?.name || 'U').charAt(0).toUpperCase()}
              </span>
              <span className="hidden sm:inline text-xs font-semibold max-w-[110px] truncate">
                {user?.name}
              </span>
              <i className="fas fa-chevron-down text-[10px] text-text-tertiary" />
            </button>

            {isMenuOpen && (
              <div className="absolute top-12 right-0 clinical-card w-60 p-1.5 shadow-clinical-lg z-50 animate-fade-in">
                <div className="px-3 py-2.5 border-b border-border-primary mb-1">
                  <p className="text-xs font-bold text-text-primary truncate">{user?.name}</p>
                  <p className="text-[11px] text-text-tertiary font-mono mt-0.5">
                    {user?.role} {user?.isGuest ? '• GUEST' : ''}
                  </p>
                </div>

                <ul className="space-y-0.5">
                  <li>
                    <button
                      type="button"
                      onClick={() => handleMenuNavigate(View.Dashboard)}
                      className="w-full text-left flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-bg-tertiary transition-colors text-text-primary text-sm font-medium"
                    >
                      <i className="fas fa-chart-line w-4 text-center text-brand-primary" />
                      <span>{t('my_dashboard')}</span>
                    </button>
                  </li>
                  {isPatient && (
                    <>
                      <li>
                        <button
                          type="button"
                          onClick={() => handleMenuNavigate(View.History)}
                          className="w-full text-left flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-bg-tertiary transition-colors text-text-primary text-sm font-medium"
                        >
                          <i className="fas fa-calendar-check w-4 text-center text-brand-primary" />
                          <span>{t('appointment_history')}</span>
                        </button>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => handleMenuNavigate(View.TriageHistory)}
                          className="w-full text-left flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-bg-tertiary transition-colors text-text-primary text-sm font-medium"
                        >
                          <i className="fas fa-folder-open w-4 text-center text-brand-primary" />
                          <span>{t('triage_history_title')}</span>
                        </button>
                      </li>
                    </>
                  )}
                  <li>
                    <button
                      type="button"
                      onClick={() => handleMenuNavigate(View.Language)}
                      className="w-full text-left flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-bg-tertiary transition-colors text-text-primary text-sm"
                    >
                      <i className="fas fa-language w-4 text-center text-text-secondary" />
                      <span>{t('change_language')}</span>
                    </button>
                  </li>

                  <li className="border-t border-border-primary my-1" />

                  {user?.isGuest ? (
                    <li>
                      <button
                        type="button"
                        onClick={handleLogoutClick}
                        className="w-full text-left flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-brand-tint transition-colors text-brand-primary text-sm font-semibold"
                      >
                        <i className="fas fa-user-plus w-4 text-center" />
                        <span>{t('register_login')}</span>
                      </button>
                    </li>
                  ) : (
                    <>
                      <li>
                        <button
                          type="button"
                          onClick={() => handleMenuNavigate(View.Profile)}
                          className="w-full text-left flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-bg-tertiary transition-colors text-text-primary text-sm"
                        >
                          <i className="fas fa-user-circle w-4 text-center text-text-secondary" />
                          <span>{t('user_profile')}</span>
                        </button>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => handleMenuNavigate(View.Feedback)}
                          className="w-full text-left flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-bg-tertiary transition-colors text-text-primary text-sm"
                        >
                          <i className="fas fa-comment-medical w-4 text-center text-text-secondary" />
                          <span>{t('feedback')}</span>
                        </button>
                      </li>
                      <li className="border-t border-border-primary my-1" />
                      <li>
                        <button
                          type="button"
                          onClick={handleLogoutClick}
                          className="w-full text-left flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors text-red-600 dark:text-red-400 text-sm font-medium"
                        >
                          <i className="fas fa-right-from-bracket w-4 text-center" />
                          <span>{t('logout')}</span>
                        </button>
                      </li>
                    </>
                  )}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

const NavPill = ({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: string;
  label: string;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors ${
      active
        ? 'bg-brand-tint text-brand-primary'
        : 'text-text-secondary hover:text-text-primary hover:bg-bg-tertiary'
    }`}
  >
    <i className={`fas ${icon} text-[11px]`} />
    <span>{label}</span>
  </button>
);

export default memo(Header);
