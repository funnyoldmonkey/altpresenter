import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { inputVideoSize, type InputAudio, type InputFeed, type InputQuality } from "@shared/types/inputs";

/**
 * The cameras and capture devices this window has open (owner, 2026-12-17): each device once per window, shared by
 * everything that draws it here — the PREVIEW and LIVE monitors, the BG popup's tiles, the Inputs list — and closed a
 * moment after the last one lets it go, so a layer that remounts never reopens it.
 *
 * A device unplugged ends its stream; every holder gets `null` (black) and the stream opens again by itself when the
 * system says a device came back (`devicechange`). A stream that ends while its device is still there — a capture
 * card's hiccup — is opened again after a short pause that grows while it keeps failing. (The 41 ms «end» first seen
 * here was the level meter stopping the camera's own tracks: `level-tap.ts` measures a live stream from clones now.)
 *
 * A device another program holds (OBS, Zoom, the card's own software) refuses to open — Windows lets one program use a
 * capture device at a time; every window of this app shares one connection, so the app is one program. It is tried
 * again every few seconds, quietly, so closing the other program brings the picture back by itself; its state
 * (`useInputState`) is what the control window warns the operator with (`effects/input-devices.ts`), never the room. Nothing here ever reports to the room: the control window watches
 * the devices and tells the operator (`effects/input-devices.ts`).
 */

export type InputDevice = { deviceId: string; label: string; groupId: string };

/** Where an input's device stands in this window: opening, showing, refused (another program holds it), or not
 *  connected. */
export type InputStreamState = "opening" | "live" | "busy" | "missing";

/** Close a device this long after its last holder let it go. */
const RELEASE_DELAY_MS = 2_000;
/** The pauses before opening again a stream that ended with its device still there; the last one repeats. */
const RETRY_DELAYS_MS = [250, 1_000, 3_000, 10_000];
/** A stream that lived this long was not failing: the next end starts the pauses over. */
const STABLE_MS = 5_000;
/** How often a device another program holds is tried again. */
const BUSY_RETRY_MS = 3_000;
/** A device that has not answered by then is taken as held elsewhere and tried again: a driver that never answers
 *  must not leave an input «opening» for good. */
const OPEN_TIMEOUT_MS = 10_000;

type Entry = {
  /** The picture, or the sound: two streams, so a microphone that will not open, or hangs, never costs the picture
   *  (owner, 2026-12-17: a camera's sound broke its picture). */
  kind: "video" | "audio";
  feed: InputFeed;
  stream: MediaStream | null;
  holders: Set<(stream: MediaStream | null) => void>;
  opening: boolean;
  releaseTimer: ReturnType<typeof setTimeout> | null;
  retryTimer: ReturnType<typeof setTimeout> | null;
  retries: number;
  openedAt: number;
  state: InputStreamState;
};

const entries = new Map<string, Entry>();
let watching = false;
const stateListeners = new Set<() => void>();

function setState(entry: Entry, state: InputStreamState): void {
  if (entry.state === state) return;
  entry.state = state;
  for (const listener of stateListeners) listener();
}

/** The state of `inputId`'s device in this window, over everything that holds it: showing if any stream of it shows,
 *  else refused, else not connected, else opening. `null` while nothing here holds it. */
export function inputState(inputId: string): InputStreamState | null {
  let found: InputStreamState | null = null;
  const rank: Record<InputStreamState, number> = { live: 3, busy: 2, missing: 1, opening: 0 };
  for (const entry of entries.values()) {
    // The picture's state: a camera without sound is still showing.
    if (entry.kind !== "video" || entry.feed.inputId !== inputId || entry.holders.size === 0) continue;
    if (found === null || rank[entry.state] > rank[found]) found = entry.state;
  }
  return found;
}

/** Called whenever any input's state changes in this window. Returns the unsubscribe. */
export function subscribeInputStates(listener: () => void): () => void {
  stateListeners.add(listener);
  return () => stateListeners.delete(listener);
}

/** `inputState`, kept current while the component is mounted. */
export function useInputState(inputId: string | null): InputStreamState | null {
  return useSyncExternalStore(subscribeInputStates, () => (inputId === null ? null : inputState(inputId)));
}

/** A refusal that means another program has the device, rather than no device at all. */
function isBusyError(error: unknown): boolean {
  const name = typeof error === "object" && error !== null && "name" in error ? String(error.name) : "";
  return name !== "NotFoundError" && name !== "OverconstrainedError";
}

function audioKey(audio: InputAudio | null): string {
  if (audio === null) return "silent";
  return audio.kind === "device" ? `device:${audio.deviceId}:${audio.label}` : audio.kind;
}

function keyOf(kind: Entry["kind"], feed: InputFeed): string {
  return kind === "video"
    ? ["video", feed.deviceId, feed.deviceLabel, feed.quality].join("|")
    : ["audio", feed.deviceId, feed.deviceLabel, audioKey(feed.audio)].join("|");
}

function mediaDevices(): MediaDevices | null {
  return typeof navigator !== "undefined" && navigator.mediaDevices ? navigator.mediaDevices : null;
}

/** The input's device among `devices`: by its id, else by its name (a USB port change gives a device a new id). */
export function findInputDevice<T extends { deviceId: string; label: string }>(
  input: { deviceId: string; deviceLabel: string },
  devices: readonly T[],
): T | undefined {
  return (
    devices.find((device) => device.deviceId === input.deviceId) ??
    (input.deviceLabel ? devices.find((device) => device.label === input.deviceLabel) : undefined)
  );
}

/** The video and sound devices connected now. Empty where the window has no media devices (tests). */
export async function listInputDevices(): Promise<{ video: InputDevice[]; audio: InputDevice[] }> {
  const media = mediaDevices();
  if (!media) return { video: [], audio: [] };
  const all = await media.enumerateDevices();
  const pick = (kind: MediaDeviceKind): InputDevice[] =>
    all
      .filter((device) => device.kind === kind && device.deviceId !== "" && device.deviceId !== "default")
      .map((device) => ({ deviceId: device.deviceId, label: device.label, groupId: device.groupId }));
  return { video: pick("videoinput"), audio: pick("audioinput") };
}

/** The picture: the closest size and the fastest rate the device offers for its quality. */
function videoConstraints(videoId: string, quality: InputQuality): MediaStreamConstraints {
  const { width, height } = inputVideoSize(quality);
  return {
    video: { deviceId: { exact: videoId }, width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: 60 } },
    audio: false,
  };
}

/** The sound, passed through as it is: a browser's voice processing (echo cancelling, noise suppression, automatic
 *  level) ruins music. */
function audioConstraints(audioId: string): MediaStreamConstraints {
  return {
    video: false,
    audio: {
      deviceId: { exact: audioId },
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { ideal: 2 },
    },
  };
}

function notify(entry: Entry): void {
  for (const holder of entry.holders) holder(entry.stream);
}

function stop(stream: MediaStream | null): void {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

/** `getUserMedia`, given up on after `OPEN_TIMEOUT_MS`; a stream that arrives after that is stopped at once. */
function getMedia(media: MediaDevices, constraints: MediaStreamConstraints): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      reject(Object.assign(new Error("The device did not answer"), { name: "TimeoutError" }));
    }, OPEN_TIMEOUT_MS);
    media.getUserMedia(constraints).then(
      (stream) => {
        clearTimeout(timer);
        if (late) stop(stream);
        else resolve(stream);
      },
      (error: unknown) => {
        clearTimeout(timer);
        if (!late) reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

async function open(key: string, entry: Entry): Promise<void> {
  const media = mediaDevices();
  if (!media || entry.opening) return;
  entry.opening = true;
  if (entry.state !== "busy") setState(entry, "opening");
  let stream: MediaStream | null = null;
  let outcome: InputStreamState = "missing";
  try {
    const devices = await listInputDevices();
    const video = findInputDevice(entry.feed, devices.video);
    if (entry.kind === "video") {
      if (video) {
        stream = await getMedia(media, videoConstraints(video.deviceId, entry.feed.quality));
        outcome = "live";
      }
    } else {
      const audio = entry.feed.audio;
      const sound =
        audio === null
          ? undefined
          : audio.kind === "auto"
            ? // The camera's own: the sound device the system puts in the same group (a webcam's microphone, a capture
              // card's HDMI audio).
              video
              ? devices.audio.find((device) => device.groupId !== "" && device.groupId === video.groupId)
              : undefined
            : audio.kind === "device"
              ? findInputDevice({ deviceId: audio.deviceId, deviceLabel: audio.label }, devices.audio)
              : undefined;
      if (sound) {
        stream = await getMedia(media, audioConstraints(sound.deviceId));
        outcome = "live";
      }
    }
  } catch (error) {
    console.warn(`[inputs] could not open ${entry.feed.deviceLabel || entry.feed.deviceId}`, error);
    stream = null;
    outcome = isBusyError(error) ? "busy" : "missing";
  } finally {
    entry.opening = false;
  }
  // Let go of meanwhile, or replaced: not kept.
  if (entries.get(key) !== entry || entry.holders.size === 0) {
    stop(stream);
    return;
  }
  entry.stream = stream;
  entry.openedAt = Date.now();
  setState(entry, stream ? "live" : outcome);
  // Refused: another program has it. Tried again quietly until it lets go (or nobody holds it any more).
  if (!stream && outcome === "busy") scheduleRetry(key, entry, BUSY_RETRY_MS);
  for (const track of stream?.getTracks() ?? []) {
    track.addEventListener("ended", () => {
      if (entry.stream !== stream) return;
      stop(stream);
      entry.stream = null;
      setState(entry, "opening");
      notify(entry);
      scheduleRetry(key, entry);
    });
  }
  notify(entry);
}

/** Opens `entry` again after a pause, while someone still holds it. Unplugged, the open finds no device and stays
 *  closed: the system's `devicechange` opens it when it is back. */
function scheduleRetry(key: string, entry: Entry, fixedDelay?: number): void {
  if (entry.retryTimer !== null) return;
  if (Date.now() - entry.openedAt > STABLE_MS) entry.retries = 0;
  const delay = fixedDelay ?? RETRY_DELAYS_MS[Math.min(entry.retries, RETRY_DELAYS_MS.length - 1)]!;
  entry.retries += 1;
  entry.retryTimer = setTimeout(() => {
    entry.retryTimer = null;
    if (entries.get(key) === entry && entry.holders.size > 0 && entry.stream === null) void open(key, entry);
  }, delay);
}

/** A device came or went: every stream someone still holds and that is not open tries again. */
function watchDevices(): void {
  const media = mediaDevices();
  if (watching || !media) return;
  watching = true;
  media.addEventListener("devicechange", () => {
    for (const [key, entry] of entries) {
      const ended = entry.stream?.getTracks().every((track) => track.readyState === "ended") ?? true;
      if (entry.holders.size > 0 && ended) {
        entry.stream = null;
        void open(key, entry);
      }
    }
  });
}

/** Holds `feed`'s picture (or, `kind: "audio"`, its sound) open for `holder`, which gets the stream now and at every
 *  change. Returns the release. */
export function holdInputStream(
  feed: InputFeed,
  holder: (stream: MediaStream | null) => void,
  kind: Entry["kind"] = "video",
): () => void {
  watchDevices();
  const key = keyOf(kind, feed);
  let entry = entries.get(key);
  if (!entry) {
    entry = {
      kind,
      feed,
      stream: null,
      holders: new Set(),
      opening: false,
      releaseTimer: null,
      retryTimer: null,
      retries: 0,
      openedAt: 0,
      state: "opening",
    };
    entries.set(key, entry);
  }
  if (entry.releaseTimer !== null) {
    clearTimeout(entry.releaseTimer);
    entry.releaseTimer = null;
  }
  entry.holders.add(holder);
  for (const listener of stateListeners) listener();
  holder(entry.stream);
  if (entry.stream === null) void open(key, entry);
  const held = entry;
  return () => {
    held.holders.delete(holder);
    if (held.holders.size === 0) for (const listener of stateListeners) listener();
    if (held.holders.size > 0 || held.releaseTimer !== null) return;
    held.releaseTimer = setTimeout(() => {
      held.releaseTimer = null;
      if (held.holders.size > 0) return;
      if (held.retryTimer !== null) clearTimeout(held.retryTimer);
      held.retryTimer = null;
      stop(held.stream);
      held.stream = null;
      if (entries.get(key) === held) entries.delete(key);
      for (const listener of stateListeners) listener();
    }, RELEASE_DELAY_MS);
  };
}

/** The picture of `feed`'s device while the component is mounted: `null` while opening, unplugged or without a feed. */
export function useInputStream(feed: InputFeed | null | undefined): MediaStream | null {
  return useHeldStream(feed ?? null, "video");
}

/** The sound of `feed` while the component is mounted, when it has one to send: `null` otherwise. */
export function useInputSound(feed: InputFeed | null | undefined): MediaStream | null {
  return useHeldStream(feed?.audio ? feed : null, "audio");
}

function useHeldStream(feed: InputFeed | null, kind: Entry["kind"]): MediaStream | null {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const key = feed ? keyOf(kind, feed) : null;
  const feedRef = useRef(feed);
  feedRef.current = feed;
  useEffect(() => {
    const current = feedRef.current;
    if (!current || key === null) {
      setStream(null);
      return;
    }
    return holdInputStream(current, setStream, kind);
    // `kind` is in `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return stream;
}
