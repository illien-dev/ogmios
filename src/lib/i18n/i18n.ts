import { createInstance } from "i18next";
import type { BackendModule, ReadCallback } from "i18next";
import { initReactI18next } from "react-i18next";
import type { UiLang } from "@shared/domain";
import { en } from "./en";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: { translation: typeof en };
  }
}

/** Hands Spanish over once it has been fetched, or says why it was not. */
async function fetchSpanish(callback: ReadCallback): Promise<void> {
  try {
    const { es } = await import("./es");
    callback(null, es);
  } catch (error) {
    callback(error instanceof Error ? error : new Error(String(error)), null);
  }
}

/**
 * English opens the app and stands in for a missing string, so it comes with
 * it. Spanish is fetched the first time a learner asks for it.
 */
const onDemand: BackendModule = {
  type: "backend",
  init: () => {},
  read: (language, _namespace, callback) => {
    if (language === "es") {
      void fetchSpanish(callback);
    } else {
      callback(new Error(`No interface strings for ${language}.`), null);
    }
  },
};

/**
 * One i18next instance for the app. Starts in English; `setUiLang` switches
 * it once the profile says otherwise.
 */
export const i18n = createInstance();

void i18n
  .use(onDemand)
  .use(initReactI18next)
  .init({
    lng: "en",
    fallbackLng: "en",
    resources: { en: { translation: en } },
    partialBundledLanguages: true,
    interpolation: { escapeValue: false },
    initAsync: false,
  });

/** Settles once the app speaks that language: at once, but the first Spanish. */
export async function setUiLang(lang: UiLang): Promise<void> {
  document.documentElement.lang = lang;
  if (i18n.language !== lang) {
    await i18n.changeLanguage(lang);
  }
}
