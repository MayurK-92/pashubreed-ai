import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import hi from "./ui-hi.json";
import mr from "./ui-mr.json";

export type Language = "en" | "hi" | "mr";

export function languageOf(value: string | null | undefined): Language {
  return value === "hi" || value === "mr" ? value : "en";
}

function initialLanguage(): Language {
  try {
    return languageOf(localStorage.getItem("language") || navigator.language.split("-")[0]);
  } catch {
    return "en";
  }
}

const LanguageContext = createContext<{lang: Language; setLang: (value: Language) => void}>({
  lang: "en",
  setLang: () => {},
});

export function LanguageProvider({children}: {children: ReactNode}) {
  const [lang, setLang] = useState(initialLanguage);
  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem("language", lang);
    } catch {
      // Language remains available in memory when storage is disabled.
    }
  }, [lang]);
  return <LanguageContext.Provider value={{lang, setLang}}>{children}</LanguageContext.Provider>;
}

export function translator(lang: Language) {
  const messages: Record<string, string> = lang === "hi" ? hi : lang === "mr" ? mr : {};
  return (text: string, values: Record<string, string | number> = {}) =>
    (Object.hasOwn(messages, text) ? messages[text] : text).replace(
      /\{(\w+)\}/g, (match, key: string) => Object.hasOwn(values, key) ? String(values[key]) : match,
    );
}

export function useLanguage() {
  const settings = useContext(LanguageContext);
  return {...settings, l: translator(settings.lang)};
}

export function LanguageSelect({id}: {id: string}) {
  const {lang, setLang, l} = useLanguage();
  return <select id={id} aria-label={l("Language")} value={lang} onChange={event => setLang(languageOf(event.target.value))}>
    <option value="en" lang="en">English</option>
    <option value="hi" lang="hi">हिन्दी</option>
    <option value="mr" lang="mr">मराठी</option>
  </select>;
}
