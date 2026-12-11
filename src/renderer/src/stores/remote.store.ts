import { create } from "zustand";
import type { RemoteStatus } from "@shared/types/remote";

/** The phone remote's status from main (`remote-status`): Settings ▸ Remote and the top bar's mark read it. */
type RemoteStoreState = {
  status: RemoteStatus | null;
  setStatus: (status: RemoteStatus) => void;
};

export const useRemoteStore = create<RemoteStoreState>()((set) => ({
  status: null,
  setStatus: (status) => set({ status }),
}));
