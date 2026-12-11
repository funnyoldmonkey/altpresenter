import type { BrowserWindow, BrowserWindowConstructorOptions } from "electron";
import type { Theme } from "@shared/types/settings";
import { controlWindows } from "../services/broadcast";

/**
 * The control window has no title bar of the OS's own (owner, 2026-12-11): its top bar IS the title bar. On
 * Windows and Linux the system's minimize/maximize/close are drawn over the window's top-right corner
 * (`titleBarOverlay`) in the top bar's own colours; on macOS the traffic lights sit at its left. The renderer keeps
 * clear of them through the Window Controls Overlay's CSS `env(titlebar-area-*)` variables (`titlebar-insets` in
 * `globals.css`) and makes the empty parts of every top bar the window's drag handle (`app-drag`).
 *
 * 40 px and not the top bar's 41: the bar's last pixel is its bottom border, and an overlay over it would cut the
 * line under the window buttons.
 */
export const TITLE_BAR_HEIGHT = 40;

/** The top bar's `bg-surface` and `text-foreground` in each theme (`--wa-bg-secondary`, `--wa-text-primary`). */
const COLORS: Record<Theme, { color: string; symbolColor: string }> = {
  dark: { color: "#162231", symbolColor: "#eef2f6" },
  light: { color: "#ffffff", symbolColor: "#182a40" },
};

export function titleBarOptions(theme: Theme): BrowserWindowConstructorOptions {
  if (process.platform === "darwin") {
    // `true` on macOS only turns the overlay's CSS variables on, so the bar knows where the traffic lights end.
    return { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 14, y: 14 }, titleBarOverlay: true };
  }
  return { titleBarStyle: "hidden", titleBarOverlay: { ...COLORS[theme], height: TITLE_BAR_HEIGHT } };
}

/** Repaints the window buttons when the theme changes (macOS draws its own). */
export function applyTitleBarTheme(theme: Theme, wins: readonly BrowserWindow[] = controlWindows()): void {
  if (process.platform === "darwin") return;
  for (const win of wins) {
    if (win.isDestroyed()) continue;
    try {
      win.setTitleBarOverlay({ ...COLORS[theme], height: TITLE_BAR_HEIGHT });
    } catch (error) {
      console.warn("[title-bar] could not recolour the window buttons:", error);
    }
  }
}
