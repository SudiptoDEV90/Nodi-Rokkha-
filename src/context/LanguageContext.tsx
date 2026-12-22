import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  applySiteLanguage,
  setTranslationStatusListener,
  type SiteLanguage,
} from '../lib/autoTranslator';

const STORAGE_KEY = 'nodi_lang';

interface LanguageContextValue {
  language: SiteLanguage;
  isTranslating: boolean;
  setLanguage: (lang: SiteLanguage) => void;
  toggleLanguage: () => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: 'en',
  isTranslating: false,
  setLanguage: () => {},
  toggleLanguage: () => {},
});

function readStoredLanguage(): SiteLanguage {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'bn' ? 'bn' : 'en';
  } catch {
    return 'en';
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<SiteLanguage>(() => readStoredLanguage());
  const [isTranslating, setIsTranslating] = useState(false);

  useEffect(() => {
    setTranslationStatusListener(setIsTranslating);
    return () => setTranslationStatusListener(null);
  }, []);

  useEffect(() => {
    // Allow React to finish committing the current paint before walking the DOM
    const id = window.requestAnimationFrame(() => {
      applySiteLanguage(language);
    });
    return () => window.cancelAnimationFrame(id);
  }, [language]);

  const setLanguage = useCallback((next: SiteLanguage) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    setLanguageState(next);
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguage(language === 'en' ? 'bn' : 'en');
  }, [language, setLanguage]);

  return (
    <LanguageContext.Provider value={{ language, isTranslating, setLanguage, toggleLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
