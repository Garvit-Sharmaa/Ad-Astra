import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { resources } from './translations';
import { LANGUAGES } from './constants';

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',
    supportedLngs: LANGUAGES.map((l) => l.code),
    debug: false,
    detection: {
      order: ['localStorage', 'navigator'],
      // Do not auto-cache into healthAppLang before user explicitly chooses a language
      caches: [],
      lookupLocalStorage: 'healthAppLang',
    },
    interpolation: {
      escapeValue: false,
    },
  });

export default i18n;
