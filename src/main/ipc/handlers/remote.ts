import type { Handlers } from "../register";
import { answerFromControlWindow } from "../../remote/bridge";
import { newRemoteKey, publishRemoteState, remoteStatus } from "../../remote/server";

export const remoteHandlers: Pick<Handlers, "remote:status" | "remote:newKey" | "remote:respond" | "remote:publish"> = {
  "remote:status": () => remoteStatus(),
  "remote:newKey": () => {
    newRemoteKey();
    return remoteStatus();
  },
  "remote:respond": ({ id, response }) => answerFromControlWindow(id, response),
  "remote:publish": (state) => publishRemoteState(state),
};
