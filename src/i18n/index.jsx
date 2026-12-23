import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { guDictionary, guMessagePatterns } from './gu/index.js';

const STORAGE_KEY = 'bery-biz:lang';

function readInitialLang() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'gu' ? 'gu' : 'en';
  } catch {
    return 'en';
  }
}

let currentLang = typeof window !== 'undefined' ? readInitialLang() : 'en';

if (typeof document !== 'undefined') {
  document.documentElement.lang = currentLang;
}

function interpolate(template, vars) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, key) => (
    Object.hasOwn(vars, key) ? String(vars[key]) : match
  ));
}

function translateCore(lang, text, vars) {
  if (typeof text !== 'string' || !text) return text ?? '';
  if (lang !== 'gu') return interpolate(text, vars);
  const direct = guDictionary[text];
  if (direct) return interpolate(direct, vars);
  const trimmed = text.trim();
  const trimmedMatch = guDictionary[trimmed];
  if (trimmedMatch) {
    const leading = text.slice(0, text.indexOf(trimmed));
    const trailing = text.slice(text.indexOf(trimmed) + trimmed.length);
    return leading + interpolate(trimmedMatch, vars) + trailing;
  }
  return interpolate(text, vars);
}

export function translateMessageForLang(lang, message) {
  if (typeof message !== 'string' || !message) return message ?? '';
  if (lang !== 'gu') return message;
  const direct = guDictionary[message];
  if (direct) return direct;
  const trimmed = message.trim();
  if (guDictionary[trimmed]) return guDictionary[trimmed];
  for (const [pattern, replacement] of guMessagePatterns) {
    if (pattern.test(trimmed)) {
      return typeof replacement === 'function'
        ? trimmed.replace(pattern, replacement)
        : trimmed.replace(pattern, replacement);
    }
  }
  return message;
}

export function getLanguage() {
  return currentLang;
}

export function trStatic(text, vars) {
  return translateCore(currentLang, text, vars);
}

export function translateMessageStatic(message) {
  return translateMessageForLang(currentLang, message);
}

// Formats common shift descriptions like "9:00 AM – 6:00 PM (next day)" in Gujarati while keeping English digits.
export function translateShiftLabel(lang, shift) {
  if (lang !== 'gu' || typeof shift !== 'string') return shift ?? '';
  return shift
    .replace(/\bAM\b/g, 'સવાર')
    .replace(/\bPM\b/g, 'સાંજ')
    .replace(/\(next day\)/gi, '(બીજા દિવસે)');
}

const LanguageContext = createContext({
  lang: 'en',
  setLang: () => {},
  tr: (text, vars) => translateCore('en', text, vars),
  translateMessage: (message) => message ?? '',
});

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(readInitialLang);

  const setLang = useCallback((next) => {
    const normalized = next === 'gu' ? 'gu' : 'en';
    currentLang = normalized;
    setLangState(normalized);
    try {
      window.localStorage.setItem(STORAGE_KEY, normalized);
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = normalized;
    }
  }, []);

  useEffect(() => {
    currentLang = lang;
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const tr = useCallback((text, vars) => translateCore(lang, text, vars), [lang]);
  const translateMessage = useCallback((message) => translateMessageForLang(lang, message), [lang]);

  const value = useMemo(() => ({ lang, setLang, tr, translateMessage }), [lang, setLang, tr, translateMessage]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function LanguageSwitch({ className = '' }) {
  const { lang, setLang } = useLanguage();
  return (
    <div
      className={className ? `lang-switch ${className}` : 'lang-switch'}
      role="group"
      aria-label="Language"
    >
      <button
        type="button"
        className={lang === 'en' ? 'lang-switch-btn active' : 'lang-switch-btn'}
        aria-pressed={lang === 'en'}
        onClick={() => setLang('en')}
      >
        EN
      </button>
      <button
        type="button"
        className={lang === 'gu' ? 'lang-switch-btn active' : 'lang-switch-btn'}
        aria-pressed={lang === 'gu'}
        onClick={() => setLang('gu')}
      >
        ગુજરાતી
      </button>
    </div>
  );
}
