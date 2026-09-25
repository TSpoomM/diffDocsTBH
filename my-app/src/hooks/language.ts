"use client";

import { useCallback, useEffect, useState } from "react";
import type { LanguageMode } from "@/src/lib/navigation";

const languageStorageKey = "compile-docs-language";
const defaultLanguage: LanguageMode = "th";

export function useLanguagePreference() {
  const [language, setLanguageState] = useState<LanguageMode>(defaultLanguage);

  const setLanguage = useCallback((nextLanguage: LanguageMode) => {
    document.documentElement.lang = nextLanguage;
    window.localStorage.setItem(languageStorageKey, nextLanguage);
    setLanguageState(nextLanguage);
  }, []);

  useEffect(() => {
    const savedLanguage = window.localStorage.getItem(languageStorageKey);

    if (savedLanguage === "th" || savedLanguage === "en") {
      setLanguage(savedLanguage);
      return;
    }

    document.documentElement.lang = defaultLanguage;
  }, [setLanguage]);

  return {
    language,
    setLanguage,
  };
}
