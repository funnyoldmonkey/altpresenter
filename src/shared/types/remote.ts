import type { AssetKind } from "../constants";
import type { OverlayState } from "./projection";
import type { TimerClock, TimerFormat } from "./timer";

/**
 * The phone remote (owner, 2026-12-11): a page the control window's own app serves on the church's network, for
 * the MM Team to run the projection from a phone. Every action it asks for is run by the CONTROL WINDOW through the
 * same functions its own buttons call (`effects/remote-bridge.ts`), so the phone can never put something on the
 * projector any other way than the booth would. Main only carries messages (`main/remote/`).
 */

/** What Settings ▸ Remote shows, pushed as `remote-status`. */
export type RemoteStatus = {
  enabled: boolean;
  /** Listening right now. */
  running: boolean;
  port: number;
  /** Why it is not running though enabled (the port taken, most often). */
  error: string | null;
  /** `http://<this computer's address>:<port>/remote.html#k=<key>`, one per network the computer is on. */
  urls: string[];
  /** Phones connected right now. */
  clients: number;
  /** The Worship Team's QR code: `…/remote.html#t=<team key>`, one per network (owner, 2026-12-18). */
  teamUrls: string[];
  /** Worship Team phones with the team's page open right now. */
  teamClients: number;
};

export const REMOTE_DEFAULT_PORT = 9999;

/** What is on the projector, as the phone needs it to drive it. */
export type RemoteLive =
  | { kind: "none" }
  /** The shared background on its own (owner, 2026-12-16). */
  | { kind: "background"; name: string }
  /** A camera or capture device full screen (owner, 2026-12-17). */
  | { kind: "input"; name: string }
  | {
      kind: "song";
      songId: number;
      title: string;
      /** 1-based. */
      slideIndex: number;
      /** Every slide with all its lines: on a phone the lyrics are what the operator reads and taps (owner, 2026-12-11). */
      slides: { sectionKey: string; short: string; lines: string[] }[];
      lyricsHidden: boolean;
    }
  | {
      kind: "bible";
      reference: string;
      versionLabel: string | null;
      textHidden: boolean;
      /** The chapter loaded in the Bible tab, for walking it from the phone. */
      chapter: { label: string; verses: { verse: number; text: string }[]; startIndex: number | null; endIndex: number | null } | null;
    }
  | { kind: "deck"; assetId: number; name: string; slideIndex: number; total: number; autoAdvance: boolean }
  | { kind: "video"; assetId: number; name: string }
  | { kind: "image"; assetId: number; name: string }
  | { kind: "timer"; sceneId: number; name: string; clock: TimerClock; format: TimerFormat };

export type RemoteMedia = {
  /** The live video's own transport, when a video is on the projector. */
  video: { positionSeconds: number; durationSeconds: number | null; paused: boolean; volume: number } | null;
  /** Every audio sounding live: library tracks and a deck's music. */
  audio: { trackId: string; name: string; positionSeconds: number; durationSeconds: number | null; paused: boolean; volume: number }[];
};

/** Pushed to every phone whenever any of it changes. */
export type RemoteState = {
  live: RemoteLive;
  overlay: OverlayState;
  projectorOpen: boolean;
  /** Something is under BLACK/LOGO (LIVE uncovers it), as the PC's LIVE button reads it. */
  hasBase: boolean;
  media: RemoteMedia;
  /** Which schedule row is on air (the PC's red rail), and a counter that moves whenever the schedule changes. */
  schedule: { activeIndex: number | null; version: number };
  /** Overlay plates up right now. */
  platesUp: number[];
  /** The armed or running timer, by scene. */
  timerRun: { sceneId: number; clock: TimerClock } | null;
};

/** What the phone's GO LIVE sends: always through the PC's own PREVIEW → GO LIVE path. */
export type RemoteSendTarget =
  | { kind: "schedule"; index: number; itemId: number }
  | { kind: "song"; songId: number }
  | { kind: "bible"; bookId: number; chapter: number; verseFrom: number; verseTo: number }
  | { kind: "asset"; assetId: number; assetKind: AssetKind }
  | { kind: "timer"; sceneId: number }
  | { kind: "plate"; plateId: number };

/** Everything the phone may ask for — reads, and the live controls. Nothing here edits anything. */
export type RemoteRequest =
  | { op: "state" }
  | { op: "schedule" }
  | { op: "songs" }
  | { op: "bible.versions" }
  | { op: "bible.books"; versionId: number }
  | { op: "bible.chapter"; bookId: number; chapter: number }
  | { op: "media.list"; kind: AssetKind; folder: string | null; query?: string }
  | { op: "media.folders"; kind: AssetKind }
  | { op: "media.delete"; kind: AssetKind; folder: string | null; assetIds: number[]; folderPaths: string[] }
  | { op: "deck.slides"; assetId: number }
  | { op: "timers" }
  | { op: "plates" }
  | { op: "send"; target: RemoteSendTarget }
  | { op: "step"; direction: 1 | -1 }
  | { op: "overlay"; overlay: "black" | "logo" }
  | { op: "uncover" }
  | { op: "stop" }
  | { op: "song.slide"; index: number }
  | { op: "song.lyrics" }
  | { op: "bible.verse"; startIndex: number; endIndex: number }
  | { op: "bible.text" }
  | { op: "deck.slide"; index: number }
  | { op: "video.toggle" }
  | { op: "video.seek"; seconds: number }
  | { op: "video.volume"; volume: number }
  | { op: "audio.toggle"; trackId: string }
  | { op: "audio.stop"; trackId: string }
  | { op: "audio.volume"; trackId: string; volume: number }
  | { op: "timer.toggle"; sceneId: number }
  | { op: "timer.reset"; sceneId: number }
  | { op: "plate.hide"; plateId: number };

export type RemoteResponse = { ok: true; data: unknown } | { ok: false; error: string };

/** One row of the phone's lists. */
export type RemoteScheduleRow = { index: number; itemId: number; kind: string; label: string; detail: string | null };
export type RemoteSongRow = { id: number; title: string; number: string | null; authors: string | null };
export type RemoteMediaFolder = { name: string; path: string; subpath?: string | null };
export type RemoteMediaRow = {
  id: number;
  name: string;
  missing: boolean;
  hasThumb: boolean;
  thumbSlide: string | null;
  modelSlide: string | null;
  sizeBytes: number | null;
  subpath?: string | null;
};
export type RemoteMediaListing = { folders: RemoteMediaFolder[]; rows: RemoteMediaRow[] };
export type RemoteDeckSlide = { index: number; image: string | null; model: string | null };
export type RemoteTimerRow = { id: number; name: string; tool: string };
export type RemotePlateRow = { id: number; name: string; kind: string };
