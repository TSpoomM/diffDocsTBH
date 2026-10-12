"use client";

import type { LanguageMode } from "@/lib/navigation";

import { useCallback, useEffect, useSyncExternalStore } from "react";

const languageStorageKey = "rmss-language";
const languageChangeEvent = "rmss-language-change";
const defaultLanguage: LanguageMode = "th";

function readLanguage(): LanguageMode {
  const savedLanguage = window.localStorage.getItem(languageStorageKey);
  return savedLanguage === "th" || savedLanguage === "en" ? savedLanguage : defaultLanguage;
}

function subscribeToLanguageChange(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(languageChangeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(languageChangeEvent, onChange);
  };
}

export function useLanguagePreference() {
  const language = useSyncExternalStore(subscribeToLanguageChange, readLanguage, () => defaultLanguage);

  const setLanguage = useCallback((nextLanguage: LanguageMode) => {
    window.localStorage.setItem(languageStorageKey, nextLanguage);
    window.dispatchEvent(new Event(languageChangeEvent));
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  return {
    language,
    setLanguage,
  };
}
