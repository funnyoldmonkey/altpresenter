import type { Handlers } from "../register";
import { IpcError } from "@shared/ipc/result";
import { getSettingsRepo } from "../../services/repos";
import {
  defaultBackgroundsFolder,
  listBackgroundsInFolder,
  openBackgroundsFolder,
  setupBackgroundsFolder,
} from "../../services/backgrounds";

export const backgroundsHandlers: Pick<
  Handlers,
  "backgrounds:defaultFolder" | "backgrounds:list" | "backgrounds:setup" | "backgrounds:openFolder"
> = {
  "backgrounds:defaultFolder": () => defaultBackgroundsFolder(),
  "backgrounds:list": () => listBackgroundsInFolder(getSettingsRepo().get("backgrounds.folder") ?? defaultBackgroundsFolder()),
  "backgrounds:setup": async ({ folder }) => {
    if (typeof folder !== "string" || folder.trim() === "") {
      throw new IpcError({ code: "INVALID_ARGUMENT", message: "Invalid backgrounds folder." });
    }
    return setupBackgroundsFolder(folder.trim());
  },
  "backgrounds:openFolder": () => openBackgroundsFolder(),
};
