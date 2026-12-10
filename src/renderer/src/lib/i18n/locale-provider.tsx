import { useEffect, type ReactNode } from "react";
import { I18nProvider } from "./i18n-provider";

/** Pins the interface to English and keeps `<html lang="en">` aligned. */
export function LocaleProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    document.documentElement.lang = "en";
  }, []);
  return <I18nProvider locale="en">{children}</I18nProvider>;
}
