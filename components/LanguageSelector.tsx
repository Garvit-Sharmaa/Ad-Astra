import { useState, useRef, useEffect } from 'react';
import { LANGUAGES } from '../constants';
import { useTranslation } from 'react-i18next';

type LanguageCode = 'en' | 'hi' | 'bn' | 'ta' | 'te' | 'mr' | 'gu' | 'kn' | 'ml';

interface LanguageSelectorProps {
  onSelect: (languageCode: LanguageCode) => void;
}

const LanguageSelector = ({ onSelect }: LanguageSelectorProps) => {
  const { t } = useTranslation();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const primaryLanguages = LANGUAGES.filter((lang) => lang.code === 'en' || lang.code === 'hi');
  const regionalLanguages = LANGUAGES.filter((lang) => lang.code !== 'en' && lang.code !== 'hi');

  useEffect(() => {
    const handleClickOutside = (event: globalThis.MouseEvent) => {
      if (isDropdownOpen && dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isDropdownOpen]);

  const handleRegionalSelect = (languageCode: LanguageCode) => {
    onSelect(languageCode);
    setIsDropdownOpen(false);
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[82vh] py-6">
      <div className="w-full clinical-card overflow-hidden">
        {/* Clinical Masthead */}
        <div className="px-6 py-7 sm:px-8 border-b border-border-primary bg-bg-secondary text-center">
          <div className="w-12 h-12 rounded-xl bg-brand-primary text-white flex items-center justify-center mx-auto mb-4 shadow-clinical">
            <i className="fas fa-staff-snake text-xl" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brand-tint text-brand-primary text-[11px] font-bold uppercase tracking-wider mb-2">
            <span className="w-1.5 h-1.5 rounded-full bg-brand-primary" />
            Clinical Triage &amp; OPD Portal
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-text-primary">
            Ad Astra
          </h1>
          <p className="text-text-secondary mt-1.5 text-sm font-medium">
            {t('your_health_companion')}
          </p>
        </div>

        {/* Language Selection Body */}
        <div className="p-6 sm:p-8 space-y-5">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-tertiary mb-3">
              {t('choose_your_language')}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {primaryLanguages.map((lang) => (
                <button
                  key={lang.code}
                  onClick={() => onSelect(lang.code as LanguageCode)}
                  className="group flex items-center justify-between p-4 rounded-xl border border-border-primary bg-bg-secondary hover:border-brand-primary hover:bg-brand-tint/40 transition-all text-left"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-lg bg-bg-tertiary border border-border-primary flex items-center justify-center font-mono text-xs font-bold text-text-secondary uppercase group-hover:border-brand-primary/40 group-hover:text-brand-primary">
                      {lang.code}
                    </span>
                    <div>
                      <span className="block text-base font-bold text-text-primary">{lang.name}</span>
                      <span className="block text-[11px] text-text-tertiary">Primary</span>
                    </div>
                  </div>
                  <i className="fas fa-chevron-right text-xs text-text-tertiary group-hover:text-brand-primary transition-colors" />
                </button>
              ))}
            </div>
          </div>

          {regionalLanguages.length > 0 && (
            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                aria-haspopup="true"
                aria-expanded={isDropdownOpen}
                className={`w-full flex items-center justify-between px-4 py-3.5 rounded-xl border bg-bg-primary hover:border-brand-primary transition-all ${
                  isDropdownOpen ? 'border-brand-primary ring-2 ring-brand-primary/15' : 'border-border-primary'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-bg-secondary border border-border-primary flex items-center justify-center text-brand-primary">
                    <i className="fas fa-language text-base" />
                  </div>
                  <div className="text-left">
                    <span className="block text-sm font-bold text-text-primary">Regional Languages</span>
                    <span className="block text-xs text-text-tertiary">
                      Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam
                    </span>
                  </div>
                </div>
                <i
                  className={`fas fa-chevron-down text-xs text-text-tertiary transition-transform duration-200 ${
                    isDropdownOpen ? 'rotate-180 text-brand-primary' : ''
                  }`}
                />
              </button>

              {isDropdownOpen && (
                <div className="mt-2 p-2 rounded-xl bg-bg-secondary border border-border-primary shadow-clinical-md grid grid-cols-1 sm:grid-cols-2 gap-1.5 animate-fade-in">
                  {regionalLanguages.map((lang) => (
                    <button
                      key={lang.code}
                      onClick={() => handleRegionalSelect(lang.code as LanguageCode)}
                      className="w-full text-left flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-bg-tertiary transition-colors text-text-primary group"
                    >
                      <span className="font-semibold text-sm group-hover:text-brand-primary">
                        {lang.name}
                      </span>
                      <span className="font-mono text-[10px] uppercase font-bold text-text-tertiary px-1.5 py-0.5 rounded bg-bg-primary border border-border-primary">
                        {lang.code}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Clinical Trust Footer */}
        <div className="px-6 py-3.5 bg-bg-primary border-t border-border-primary flex items-center justify-between text-[11px] text-text-tertiary">
          <span className="flex items-center gap-1.5">
            <i className="fas fa-shield-halved text-brand-primary" />
            Secure OPD Intake
          </span>
          <span>9 Indian Languages</span>
        </div>
      </div>
    </div>
  );
};

export default LanguageSelector;
