import i18next, { type i18n } from "i18next";
import arabic from "./translations/ar/common.js";
import english from "./translations/en/common.js";

export const supportedLanguages = ["en", "ar"] as const;
export type AppLanguage = (typeof supportedLanguages)[number];
export type TextDirection = "ltr" | "rtl";

export const defaultLanguage: AppLanguage = "en";
export const languageStorageKey = "apex-pos.language";

const resources = {
  en: { common: english },
  ar: { common: arabic },
} as const;

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: {
      common: typeof english;
    };
  }
}

export interface LanguageStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export interface LanguageControllerOptions {
  storage: LanguageStorage;
  onLanguageChange?: (language: AppLanguage) => void;
}

export interface LanguageController {
  i18n: i18n;
  ready: Promise<void>;
  getLanguage(): AppLanguage;
  setLanguage(language: AppLanguage): Promise<void>;
}

export function isAppLanguage(value: string | null | undefined): value is AppLanguage {
  return value === "en" || value === "ar";
}

export function getTextDirection(language: AppLanguage): TextDirection {
  return language === "ar" ? "rtl" : "ltr";
}

export function getIntlLocale(language: AppLanguage): string {
  return language === "ar" ? "ar-EG-u-ca-gregory-nu-arab" : "en-US";
}

export function createLanguageController(
  options: LanguageControllerOptions,
): LanguageController {
  const instance = i18next.createInstance();
  let currentLanguage = defaultLanguage;

  instance.on("languageChanged", (language) => {
    currentLanguage = isAppLanguage(language) ? language : defaultLanguage;
    options.onLanguageChange?.(currentLanguage);
  });

  const ready = (async () => {
    const savedLanguage = await options.storage.getItem(languageStorageKey);
    const initialLanguage = isAppLanguage(savedLanguage) ? savedLanguage : defaultLanguage;

    await instance.init({
      resources,
      lng: initialLanguage,
      fallbackLng: defaultLanguage,
      defaultNS: "common",
      interpolation: { escapeValue: false },
    });
  })();

  return {
    i18n: instance,
    ready,
    getLanguage: () => currentLanguage,
    async setLanguage(language) {
      await ready;
      await options.storage.setItem(languageStorageKey, language);
      await instance.changeLanguage(language);
    },
  };
}
