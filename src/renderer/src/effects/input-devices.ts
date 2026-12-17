import { t } from "@renderer/lib/i18n/i18n-provider";
import { toast } from "@renderer/lib/toast";
import { findInputDevice, inputState, listInputDevices, subscribeInputStates, type InputStreamState } from "@renderer/lib/input-streams";
import { useInputDevicesStore } from "@renderer/stores/input-devices.store";
import { useProjectionStore } from "@renderer/stores/projection.store";
import { useSettingsStore } from "@renderer/stores/settings.store";
import type { VideoInput } from "@shared/types/inputs";

/** Whether `input` is on the projector or chosen as the BG: the ones the operator has to hear about. */
function inUse(input: VideoInput): boolean {
  const { base } = useProjectionStore.getState();
  const bg = useSettingsStore.getState().settings["backgrounds.active"];
  return (base?.kind === "input" && base.inputId === input.id) || (bg.kind === "input" && bg.inputId === input.id);
}

/**
 * Watches the cameras and capture devices from the control window (owner, 2026-12-17):
 *
 * - lists them at launch and whenever the system says one came or went, for the Inputs tab and the BG popup;
 * - an input whose device is unplugged while it is on the projector or chosen as the BG is said once, as a warning —
 *   the projector shows black and the picture comes back by itself;
 * - an input whose device is plugged back in during the session is listed in the BG popup again, whatever its switch
 *   said (owner: «disconnected/reconnected, then it goes to BG by default»); a launch keeps the operator's choice;
 * - an input found again under a new id (another USB port) keeps it, so the next launch finds it at once;
 * - an input on the projector or chosen as the BG that another program holds (refused, `busy`) is said once, and once
 *   more when it shows again: every window of the app shares one connection to a device, so this window's state is
 *   the projector's too.
 */
export function startInputDevicesEffects(): () => void {
  const media = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
  let connected: Map<string, boolean> | null = null;
  let alive = true;

  const refresh = async () => {
    const devices = await listInputDevices().catch(() => ({ video: [], audio: [] }));
    if (!alive) return;
    useInputDevicesStore.getState().setDevices(devices);
    const settings = useSettingsStore.getState();
    const inputs = settings.settings["inputs.list"];
    const now = new Map<string, boolean>();
    let changed = false;
    const next = inputs.map((input) => {
      const device = findInputDevice(input, devices.video);
      now.set(input.id, device !== undefined);
      const before = connected?.get(input.id);
      let updated = input;
      if (device && device.deviceId !== input.deviceId) updated = { ...updated, deviceId: device.deviceId };
      if (device && before === false) {
        if (!updated.useAsBackground) updated = { ...updated, useAsBackground: true };
        if (inUse(input)) toast.info(t("inputs.reconnected", { name: input.name }));
      }
      if (!device && before === true && inUse(input)) toast.warning(t("inputs.disconnected", { name: input.name }));
      if (updated !== input) changed = true;
      return updated;
    });
    connected = now;
    if (changed) {
      void settings.update({ "inputs.list": next }).catch((error: unknown) => console.warn("[inputs] could not save", error));
    }
  };

  // Refused by another program: once when it starts, once when it shows again — never at every retry.
  const lastState = new Map<string, InputStreamState | null>();
  const unsubscribeStates = subscribeInputStates(() => {
    for (const input of useSettingsStore.getState().settings["inputs.list"]) {
      const state = inputState(input.id);
      const before = lastState.get(input.id) ?? null;
      if (state === before) continue;
      lastState.set(input.id, state);
      if (!inUse(input)) continue;
      if (state === "busy") toast.warning(t("inputs.openFailed", { name: input.name }));
      else if (state === "live" && before === "busy") toast.info(t("inputs.backAgain", { name: input.name }));
    }
  });

  void refresh();
  const onChange = () => void refresh();
  media?.addEventListener("devicechange", onChange);
  // An input added or renamed is checked against the devices at once.
  const unsubscribe = useSettingsStore.subscribe((state, previous) => {
    if (state.settings["inputs.list"] !== previous.settings["inputs.list"] && connected !== null) {
      for (const input of state.settings["inputs.list"]) {
        if (!connected.has(input.id)) {
          connected.set(input.id, findInputDevice(input, useInputDevicesStore.getState().video) !== undefined);
        }
      }
    }
  });
  return () => {
    alive = false;
    media?.removeEventListener("devicechange", onChange);
    unsubscribe();
    unsubscribeStates();
  };
}

/** Whether `input`'s device is connected now (true until the first list, so nothing flashes «Not connected»). */
export function useInputConnected(input: VideoInput): boolean {
  return useInputDevicesStore((s) => !s.ready || findInputDevice(input, s.video) !== undefined);
}
