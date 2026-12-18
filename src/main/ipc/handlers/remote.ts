import type { Handlers } from "../register";
import { answerFromControlWindow } from "../../remote/bridge";
import { newRemoteKey, newTeamKey, publishRemoteState, remoteStatus } from "../../remote/server";
import { getTeamRepo } from "../../services/repos";
import { IpcError } from "@shared/ipc/result";

export const remoteHandlers: Pick<
  Handlers,
  "remote:status" | "remote:newKey" | "remote:newTeamKey" | "remote:respond" | "remote:publish" | "team:saveSheet"
> = {
  "remote:status": () => remoteStatus(),
  "remote:newKey": () => {
    newRemoteKey();
    return remoteStatus();
  },
  "remote:newTeamKey": () => {
    newTeamKey();
    return remoteStatus();
  },
  "team:saveSheet": ({ title, artist, sheet, sourceUrl }) => {
    if (typeof title !== "string" || !title.trim() || typeof sheet !== "string" || !sheet.trim() || sheet.length > 200_000) {
      throw new IpcError({ code: "INVALID_ARGUMENT", message: "Not a chord sheet." });
    }
    return getTeamRepo().saveSheet({
      title: title.trim().slice(0, 300),
      artist: typeof artist === "string" && artist.trim() ? artist.trim().slice(0, 300) : null,
      sheet,
      sourceUrl: typeof sourceUrl === "string" && /^https?:\/\//.test(sourceUrl) ? sourceUrl.slice(0, 2000) : null,
    });
  },
  "remote:respond": ({ id, response }) => answerFromControlWindow(id, response),
  "remote:publish": (state) => publishRemoteState(state),
};
