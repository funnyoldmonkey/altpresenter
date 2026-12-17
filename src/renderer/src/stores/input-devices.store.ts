import { create } from "zustand";
import type { InputDevice } from "@renderer/lib/input-streams";

/** The cameras, capture devices and sound devices connected now, as the control window last listed them
 *  (`effects/input-devices.ts`). `ready` once the first list came back: before it, every input reads as connected,
 *  so nothing is said about devices nobody has looked for yet. */
type InputDevicesState = {
  ready: boolean;
  video: InputDevice[];
  audio: InputDevice[];
  setDevices: (devices: { video: InputDevice[]; audio: InputDevice[] }) => void;
};

export const useInputDevicesStore = create<InputDevicesState>((set) => ({
  ready: false,
  video: [],
  audio: [],
  setDevices: ({ video, audio }) => set({ ready: true, video, audio }),
}));
