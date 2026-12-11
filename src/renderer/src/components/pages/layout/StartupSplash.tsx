import { useEffect, useState } from "react";
import { BrandMark, Icon, Wordmark, type IconName } from "@renderer/components/ui";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { cn } from "@renderer/lib/utils";
import { useSettingsStore } from "@renderer/stores/settings.store";

export const SPLASH_DURATION_MS = 6000;
export const SPLASH_FADE_MS = 400;

const STARTUP_STEPS = [
  "Loading church settings & styles…",
  "Preparing Bible & song library…",
  "Initializing projection & media engine…",
  "Ready for worship",
] as const;

const CAPABILITY_BADGES: { icon: IconName; label: string }[] = [
  { icon: "display", label: "Live Projection" },
  { icon: "bible", label: "Scripture & Multi-Verse" },
  { icon: "song", label: "Songs & Media" },
  { icon: "broadcast", label: "Stage & NDI®" },
];

/**
 * Full-window startup loading overlay displayed for ~6 seconds on launch,
 * showcasing the AltPresenter mark, wordmark, version pill, stepped status,
 * core highlights, and the free-and-open-source line with the Jall Fiel attribution.
 */
export function StartupSplash({ onDone }: { onDone: () => void }) {
  const t = useT();
  const settingsLoaded = useSettingsStore((s) => s.loaded);
  const [fading, setFading] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    const t1 = window.setTimeout(() => setStepIndex(1), 1400);
    const t2 = window.setTimeout(() => setStepIndex(2), 3000);
    const t3 = window.setTimeout(() => setStepIndex(3), 4600);
    const fadeTimer = window.setTimeout(() => setFading(true), SPLASH_DURATION_MS);
    const doneTimer = window.setTimeout(onDone, SPLASH_DURATION_MS + SPLASH_FADE_MS);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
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
      <div className="pointer-events-none absolute -top-24 left-1/2 size-[28rem] -translate-x-1/2 rounded-full bg-[#ffa92d]/12 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full bg-[#38bdf8]/8 blur-3xl" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#ffa92d]/30 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

      <div className="relative flex max-w-xl flex-col items-center gap-6 px-8 text-center">
        <div className="relative flex size-24 items-center justify-center rounded-3xl border border-[#ffa92d]/30 bg-[#1b2c41] shadow-2xl">
          <div className="pointer-events-none absolute inset-0 rounded-3xl ring-1 ring-inset ring-white/5" />
          <BrandMark className="size-14 text-[#ffa92d]" />
        </div>

        <div className="flex flex-col items-center gap-2">
          <div className="flex items-center gap-3">
            <Wordmark className="text-5xl text-[#eef2f6]" />
            <span className="rounded-full border border-[#ffa92d]/35 bg-[#ffa92d]/12 px-2.5 py-0.5 text-xs font-semibold tracking-wide text-[#ffca7a]">
              v{__APP_VERSION__}
            </span>
          </div>
          <p className="max-w-md text-xs text-[#9aa9b8]">{t("settings.aboutTagline")}</p>
        </div>

        <div className="flex w-72 flex-col items-center gap-2">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div className="wa-splash-progress h-full w-full rounded-full bg-[#ffa92d]" />
          </div>
          <p className="text-[11px] font-medium tracking-wide text-[#c8d4e0] transition-opacity duration-200">
            {STARTUP_STEPS[stepIndex]}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          {CAPABILITY_BADGES.map(({ icon, label }) => (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-[#d5dee8]"
              key={label}
            >
              <Icon className="size-3.5 text-[#ffa92d]" name={icon} />
              {label}
            </span>
          ))}
        </div>

        <div
          className={cn(
            "mt-1 flex w-full max-w-md flex-col items-center gap-1.5 rounded-2xl border border-white/10 bg-[#1b2c41]/70 px-5 py-3.5 transition-opacity duration-300",
            settingsLoaded ? "opacity-100" : "opacity-0",
          )}
        >
          <p className="text-sm font-medium tracking-wide text-[#eef2f6]/95">
            {t("settings.aboutMinistry")}
          </p>
          <p className="text-xs text-[#9aa9b8]">{t("settings.aboutBuiltBy")}</p>
          <p className="mt-1 border-t border-white/10 pt-2 text-[11px] italic text-[#9aa9b8]/85">
            &ldquo;Sing to the Lord a new song; sing to the Lord, all the earth.&rdquo; — Psalm 96:1
          </p>
        </div>
      </div>
    </div>
  );
}
