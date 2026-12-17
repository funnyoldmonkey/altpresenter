import { useSettingsStore } from "@renderer/stores/settings.store";
import { usePreviewStore } from "@renderer/stores/preview.store";
import { useProgramStore } from "@renderer/stores/program.store";
import { useLibraryStore } from "@renderer/stores/library.store";
import { setArrowFocus } from "@renderer/lib/arrow-focus";
import { toast } from "@renderer/lib/toast";
import { t } from "@renderer/lib/i18n/i18n-provider";
import { clearPreview } from "@renderer/lib/actions/preview";
import type { VideoInput } from "@shared/types/inputs";

/** A camera or capture device in PREVIEW. Sending it is `goLive()`'s job, like everything else. */
export function previewInput(inputId: string): void {
  setArrowFocus("preview");
  useProgramStore.getState().select(null);
  useLibraryStore.getState().select(null);
  usePreviewStore.getState().setTarget({ kind: "input", inputId });
}

async function saveInputs(next: VideoInput[]): Promise<boolean> {
  try {
    await useSettingsStore.getState().update({ "inputs.list": next });
    return true;
  } catch (error) {
    console.warn("[inputs] could not save", error);
    toast.danger(t("app.unexpectedError"));
    return false;
  }
}

/** Adds `input`, or replaces the one with its id. */
export async function saveInput(input: VideoInput): Promise<boolean> {
  const list = useSettingsStore.getState().settings["inputs.list"];
  const at = list.findIndex((candidate) => candidate.id === input.id);
  return saveInputs(at < 0 ? [...list, input] : list.map((candidate) => (candidate.id === input.id ? input : candidate)));
}

/** Lists an input in the BG popup or takes it out. Taken out while it is the BG, the BG goes back to none: the popup
 *  no longer offers it, so nothing could pick it again. */
export async function setInputAsBackground(inputId: string, useAsBackground: boolean): Promise<void> {
  const settings = useSettingsStore.getState();
  const list = settings.settings["inputs.list"];
  const saved = await saveInputs(list.map((input) => (input.id === inputId ? { ...input, useAsBackground } : input)));
  const active = useSettingsStore.getState().settings["backgrounds.active"];
  if (saved && !useAsBackground && active.kind === "input" && active.inputId === inputId) {
    await settings.update({ "backgrounds.active": { kind: "none" } }).catch(() => undefined);
  }
}

/** Deletes an input. Its schedule rows stay, shown as missing; the BG goes back to none if it was it; PREVIEW lets it go. */
export async function deleteInput(inputId: string): Promise<void> {
  const settings = useSettingsStore.getState();
  const saved = await saveInputs(settings.settings["inputs.list"].filter((input) => input.id !== inputId));
  if (!saved) return;
  const active = useSettingsStore.getState().settings["backgrounds.active"];
  if (active.kind === "input" && active.inputId === inputId) {
    await settings.update({ "backgrounds.active": { kind: "none" } }).catch(() => undefined);
  }
  const target = usePreviewStore.getState().target;
  if (target?.kind === "input" && target.inputId === inputId) clearPreview();
}

/** A new input's id: unique enough for a list of sixteen, and never shown. */
export function newInputId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `input-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
