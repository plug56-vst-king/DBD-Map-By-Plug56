import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { thai } from './Thai';

export type Language = 'en' | 'th';
const KEY = 'interface-language';
export function readLanguage(): Language {
  try { return localStorage.getItem(KEY) === 'th' ? 'th' : 'en'; } catch { return 'en'; }
}
type LanguageValue = { language: Language; setLanguage: (value: Language) => void; t: (text: string) => string };
const fallback: LanguageValue = { language: 'en', setLanguage: () => {}, t: (text) => text };
const Context = createContext<LanguageValue>(fallback);
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(readLanguage);
  useEffect(() => { try { localStorage.setItem(KEY, language); } catch { /* storage unavailable */ } }, [language]);
  useEffect(() => {
    const update = (event: StorageEvent) => { if (event.key === KEY) setLanguage(event.newValue === 'th' ? 'th' : 'en'); };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);
  const value = useMemo(() => ({ language, setLanguage, t: (text: string) => language === 'th' ? (thai[text] ?? text) : text }), [language]);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useLanguage() { return useContext(Context); }
