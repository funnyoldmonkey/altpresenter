import { useEffect, useState } from "react";
import { BrandMark, Wordmark } from "@renderer/components/ui";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { cn } from "@renderer/lib/utils";
import { useSettingsStore } from "@renderer/stores/settings.store";

export const SPLASH_DURATION_MS = 6000;
export const SPLASH_FADE_MS = 400;

/**
 * Full-window startup loading overlay displayed for ~6 seconds on launch,
 * showcasing the AltPresenter mark, wordmark, and Revival Christian Ministry /
 * Jall Fiel attribution before fading out into the main workspace.
 */
export function StartupSplash({ onDone }: { onDone: () => void }) {
  const t = useT();
  const settingsLoaded = useSettingsStore((s) => s.loaded);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFading(true), SPLASH_DURATION_MS);
    const doneTimer = window.setTimeout(onDone, SPLASH_DURATION_MS + SPLASH_FADE_MS);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onDone]);

  return (
    <div
      aria-label="AltPresenter"
      className={cn(
        "fixed inset-0 z-[var(--z-splash)] flex flex-col items-center justify-center overflow-hidden bg-[#162231] text-[#eef2f6] select-none transition-opacity duration-400",
        fading ? "pointer-events-none opacity-0" : "opacity-100",
      )}
      data-testid="startup-splash"
      role="status"
    >
      <div className="pointer-events-none absolute size-96 rounded-full bg-[#ffa92d]/10 blur-3xl" />
      <div className="relative flex flex-col items-center gap-6 px-8 text-center">
        <div className="flex size-24 items-center justify-center rounded-3xl border border-[#ffa92d]/25 bg-[#1b2c41] shadow-2xl">
          <BrandMark className="size-14 text-[#ffa92d]" />
        </div>
        <Wordmark className="text-5xl text-[#eef2f6]" />
        <div className="mt-1 h-1 w-64 overflow-hidden rounded-full bg-white/10">
          <div className="wa-splash-progress h-full w-full rounded-full bg-[#ffa92d]" />
        </div>
        <div
          className={cn(
            "mt-2 flex flex-col items-center gap-1.5 transition-opacity duration-300",
            settingsLoaded ? "opacity-100" : "opacity-0",
          )}
        >
          <p className="text-sm font-medium tracking-wide text-[#eef2f6]/90">
            {t("settings.aboutMinistry")}
          </p>
          <p className="text-xs text-[#9aa9b8]">{t("settings.aboutBuiltBy")}</p>
        </div>
      </div>
    </div>
  );
}
