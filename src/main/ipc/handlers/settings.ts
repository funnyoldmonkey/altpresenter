import type { Handlers } from "../register";
import { getMediaRepo, getSettingsRepo } from "../../services/repos";
import { IpcError } from "@shared/ipc/result";
import { SETTINGS_VALIDATORS, isSettingsKey, type SettingsMap } from "@shared/types/settings";
import { mainMessages, setMainLocale } from "../../i18n";
import { installApplicationMenu } from "../../windows/app-menu";
import { reopenStageWindow, syncStageWindow } from "../../windows/stage-window";
import { reconcileDisplayRoles, syncProjectorFit } from "../../windows/projector-screen";
import { factoryVerseStyle } from "../../db/seed/seed-starter-look";
import { profileBackgroundsDir } from "../../paths";
import { syncNdiOutput } from "../../ndi/ndi-output";
import { applyTitleBarTheme } from "../../windows/title-bar";
import { syncRemoteServer } from "../../remote/server";

/**
 * The IPC contract is a compile-time guarantee, and this is the one channel
 * where that is not enough: it writes durable rows. `registerHandlers` casts
 * `req: unknown` to the declared type and `SettingsRepo.setMany` inserts
 * whatever it is handed — its `if (key in current)` guard protects the
 * in-memory cache, not the table.
 *
 * Rejected as a whole rather than filtered down to the good keys: a caller
 * sending a bad value is a bug, and half-applying its batch would leave the
 * renderer's optimistic state disagreeing with the database in a way nobody
 * ever sees. `settings.store.update` re-reads from main on a rejection, so the
 * UI snaps back to the truth.
 */
function assertValidSettings(partial: Partial<SettingsMap>): void {
  for (const [key, value] of Object.entries(partial)) {
    if (!isSettingsKey(key)) {
      throw new IpcError({ code: "INVALID_SETTING", message: `Unknown setting key: ${key}` });
    }
    if (!SETTINGS_VALIDATORS[key](value)) {
      throw new IpcError({
        code: "INVALID_SETTING",
        message: `Invalid value for setting ${key}: ${JSON.stringify(value)}`,
      });
    }
    // `worship://logo` serves this file: only `files:setLogo`, which decodes the picture the operator chose, picks
    // one. Here it can only be cleared (or left as it is) — any path a renderer wrote was served back to it
    // (2026-11-10 review, agent6-03).
    if (key === "logo.path" && value !== null && value !== getSettingsRepo().get("logo.path")) {
      throw new IpcError({ code: "INVALID_SETTING", message: "logo.path is chosen through files:setLogo" });
    }
  }
}

export const settingsHandlers: Pick<Handlers, "settings:get" | "settings:set" | "settings:factoryVerseStyle"> = {
  "settings:get": () => getSettingsRepo().getAll(),
  "settings:set": (partial) => {
    assertValidSettings(partial);
    const normalized = "ui.locale" in partial ? { ...partial, "ui.locale": "en" as const } : partial;
    getSettingsRepo().setMany(normalized);
    // The chosen screen's print, kept for when Windows renumbers the screens (`reconcileDisplayRoles`).
    if ("stage.displayId" in normalized || "projection.displayId" in normalized) reconcileDisplayRoles();
    // Main speaks English across its menu, dialogs and errors.
    if ("ui.locale" in normalized) {
      setMainLocale("en");
      installApplicationMenu();
    }
    // Choosing the stage's screen undoes the operator's closing it. The projector's screen counts too: the stage
    // never shares it.
    if ("stage.displayId" in normalized) reopenStageWindow();
    if ("stage.displayId" in normalized || "projection.displayId" in normalized) syncStageWindow();
    if (Object.keys(normalized).some((key) => key.startsWith("ndi.output."))) syncNdiOutput();
    if ("projection.fit" in normalized) syncProjectorFit();
    if ("ui.theme" in normalized && normalized["ui.theme"]) applyTitleBarTheme(normalized["ui.theme"]);
    if ("remote.enabled" in normalized || "remote.port" in normalized) syncRemoteServer();
  },
  "settings:factoryVerseStyle": () => factoryVerseStyle(getMediaRepo(), profileBackgroundsDir, mainMessages().look),
};
