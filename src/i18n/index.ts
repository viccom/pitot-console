import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import resources from "./resources.json";
import { extra } from "./extra";
import { readStorage, writeStorage } from "@/lib/storage";

export type Language = "zh" | "en";

const base = resources as { zh: Record<string, string>; en: Record<string, string> };
const zh = { ...base.zh, ...extra.zh };
const en = { ...base.en, ...extra.en };

const stored = readStorage("pitot.console.lang");
const initialLanguage: Language = stored === "en" || stored === "zh" ? stored : "zh";

void i18n.use(initReactI18next).init({
  resources: {
    zh: { translation: zh },
    en: { translation: en },
  },
  lng: initialLanguage,
  fallbackLng: "zh",
  supportedLngs: ["zh", "en"],
  keySeparator: false,
  interpolation: { escapeValue: false },
  returnNull: false,
});

if (typeof document !== "undefined") {
  document.documentElement.lang = initialLanguage === "zh" ? "zh-CN" : "en";
}

export function setLanguage(language: Language) {
  void i18n.changeLanguage(language);
  writeStorage("pitot.console.lang", language);
  if (typeof document !== "undefined") {
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
  }
}

export function currentLanguage(): Language {
  return i18n.resolvedLanguage === "en" ? "en" : "zh";
}

export default i18n;
