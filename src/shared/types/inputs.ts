/**
 * Inputs (owner, 2026-12-17): a camera or capture device connected to this computer, shown on the projector full
 * screen or as the shared background (BG) behind songs, Scripture and timers.
 *
 * An input is a choice the operator made and named — «Camera 1 – Speaker» —, stored in `settings["inputs.list"]`. The
 * device itself is found again in every window by its system id, then by its name: a device's id can change with the
 * USB port it is plugged into, and a capture card's name does not.
 *
 * The picture never crosses a process: each window that draws an input opens the device itself (the projector, the
 * monitors, the NDI® copy, the stage), from the `InputFeed` its `ProjectionOutput` carries.
 */

/** «Fill» crops to the screen; «Fit» keeps the whole picture, with black bars. */
export const INPUT_FITS = ["cover", "contain"] as const;
export type InputFit = (typeof INPUT_FITS)[number];

/** «Best» is the most the device offers (owner, 2026-12-17: nobody wants a pixelated camera); the other two are for an
 *  older computer that struggles. */
export const INPUT_QUALITIES = ["best", "1080p", "720p"] as const;
export type InputQuality = (typeof INPUT_QUALITIES)[number];

/** The sound sent with the picture when the input is live full screen (never as a background, owner 2026-12-17):
 *  the device's own (`auto`, paired by the system's group id), none, or another sound device picked by name. */
export type InputAudio =
  | { kind: "auto" }
  | { kind: "none" }
  | { kind: "device"; deviceId: string; label: string };

export type VideoInput = {
  /** Stable for the input's life, never shown. */
  id: string;
  name: string;
  /** The device as last seen: its id, and its name to find it again when the id changed. */
  deviceId: string;
  deviceLabel: string;
  fit: InputFit;
  quality: InputQuality;
  audio: InputAudio;
  /** Listed in the BG popup (owner, 2026-12-17: on for a new input, and again when its device is plugged back in). */
  useAsBackground: boolean;
};

/** What a window needs to open the input's device and draw it. `audio` is null when it must stay silent. */
export type InputFeed = {
  inputId: string;
  deviceId: string;
  deviceLabel: string;
  fit: InputFit;
  quality: InputQuality;
  audio: InputAudio | null;
};

export const INPUT_NAME_MAX = 60;
export const INPUTS_MAX = 16;
const ID_MAX = 200;
const LABEL_MAX = 300;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText =
  (max: number) =>
  (v: unknown): v is string =>
    typeof v === "string" && v.length <= max;

function isInputAudio(v: unknown): v is InputAudio {
  if (!isRecord(v)) return false;
  if (v.kind === "auto" || v.kind === "none") return Object.keys(v).length === 1;
  return v.kind === "device" && Object.keys(v).length === 3 && isText(ID_MAX)(v.deviceId) && isText(LABEL_MAX)(v.label);
}

const isFit = (v: unknown): v is InputFit => (INPUT_FITS as readonly unknown[]).includes(v);
const isQuality = (v: unknown): v is InputQuality => (INPUT_QUALITIES as readonly unknown[]).includes(v);

export function isVideoInput(v: unknown): v is VideoInput {
  if (!isRecord(v)) return false;
  return (
    Object.keys(v).length === 8 &&
    isText(ID_MAX)(v.id) &&
    v.id.length > 0 &&
    isText(INPUT_NAME_MAX)(v.name) &&
    isText(ID_MAX)(v.deviceId) &&
    isText(LABEL_MAX)(v.deviceLabel) &&
    isFit(v.fit) &&
    isQuality(v.quality) &&
    isInputAudio(v.audio) &&
    typeof v.useAsBackground === "boolean"
  );
}

/** Main validates a write whole: a list with one bad input is refused while the operator still sees the form. */
export function isVideoInputList(v: unknown): v is VideoInput[] {
  if (!Array.isArray(v) || v.length > INPUTS_MAX || !v.every(isVideoInput)) return false;
  return new Set(v.map((input) => input.id)).size === v.length;
}

/** A stored list read back field by field: a broken field costs that field, a broken input that input, never the
 *  launch. Whatever comes out passes `isVideoInputList`. */
export function normalizeVideoInputs(value: unknown): VideoInput[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: VideoInput[] = [];
  for (const raw of value) {
    if (out.length >= INPUTS_MAX || !isRecord(raw)) continue;
    if (!isText(ID_MAX)(raw.id) || raw.id.length === 0 || seen.has(raw.id)) continue;
    if (!isText(ID_MAX)(raw.deviceId) || !isText(LABEL_MAX)(raw.deviceLabel)) continue;
    seen.add(raw.id);
    out.push({
      id: raw.id,
      name: isText(INPUT_NAME_MAX)(raw.name) ? raw.name : raw.deviceLabel.slice(0, INPUT_NAME_MAX),
      deviceId: raw.deviceId,
      deviceLabel: raw.deviceLabel,
      fit: isFit(raw.fit) ? raw.fit : "cover",
      quality: isQuality(raw.quality) ? raw.quality : "best",
      audio: isInputAudio(raw.audio) ? raw.audio : { kind: "auto" },
      useAsBackground: typeof raw.useAsBackground === "boolean" ? raw.useAsBackground : true,
    });
  }
  return out;
}

/** The feed a window opens for `input`: with its sound only when `withSound`. */
export function inputFeed(input: VideoInput, withSound: boolean): InputFeed {
  return {
    inputId: input.id,
    deviceId: input.deviceId,
    deviceLabel: input.deviceLabel,
    fit: input.fit,
    quality: input.quality,
    audio: withSound && input.audio.kind !== "none" ? input.audio : null,
  };
}

/** The size a quality asks the device for: the closest it offers wins (`ideal`, never `exact`, so a device that has
 *  none of them still opens). */
export function inputVideoSize(quality: InputQuality): { width: number; height: number } {
  if (quality === "720p") return { width: 1280, height: 720 };
  if (quality === "1080p") return { width: 1920, height: 1080 };
  return { width: 3840, height: 2160 };
}
