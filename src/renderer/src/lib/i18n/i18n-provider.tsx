import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Locale } from "@shared/types/settings";
import { interpolate, resolveKey, type MessagePaths, type TParams } from "@shared/i18n";
import en from "./messages/en";
import type { Messages } from "./messages/es";

const dictionaries = { en };

/** AltPresenter supports English only in the UI. */
export const availableLocales: Locale[] = ["en"];

/** Every key of the dictionary — see `MessagePaths`. */
export type MessageKey = MessagePaths<Messages>;

export type { TParams };

export type Translate = (key: MessageKey, params?: TParams) => string;

type I18nContextValue = { locale: Locale; t: Translate };
const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode; locale?: Locale }) {
  const value = useMemo<I18nContextValue>(() => {
    const messages = dictionaries.en;
    return {
      locale: "en",
      t: (key: MessageKey, params?: TParams) => interpolate(resolveKey(messages, key), params, "en"),
    };
  }, []);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}

export function useT(): Translate {
  return useI18n().t;
}

/** Non-hook translator for `lib/actions/*`. */
export function t(key: MessageKey, params?: TParams): string {
  return interpolate(resolveKey(dictionaries.en, key), params, "en");
}
