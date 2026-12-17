import { ASSET_EXTENSIONS, ASSET_KINDS, type AssetKind } from "../constants";

/**
 * Canva inside AltPresenter (owner, 2026-12-17, v1.0.26). Its own window, owned by the control window: it minimizes
 * and restores with it, never has a taskbar button, and its own minimize folds it into a pill next to GO LIVE. The
 * page is canva.com in a session of its own (`CANVA_PARTITION`), kept on disk so the sign-in survives restarts and
 * updates; AltPresenter never signs in for the operator and never reads that session.
 */
export const CANVA_PARTITION = "persist:canva";

/** The Canva window's top bar and file panel, in CSS px. Main lays canva.com's view out from these numbers and the
 *  page draws its bar and panel at exactly these sizes, so the two never disagree about where Canva starts. */
export const CANVA_TOP_BAR_PX = 41;
export const CANVA_PANEL_PX = 288;

export type CanvaPageState = "loading" | "ready" | "failed";

export type CanvaWindowState = {
  open: boolean;
  /** Folded into the top bar's pill (hidden, not the OS's minimize). */
  minimized: boolean;
  maximized: boolean;
  /** Whether canva.com has a page to go back to (the bar's Back: a design opened in the window, back to Home). */
  canGoBack: boolean;
  page: CanvaPageState;
};

export const CLOSED_CANVA_WINDOW: CanvaWindowState = {
  open: false,
  minimized: false,
  maximized: false,
  canGoBack: false,
  page: "loading",
};

/** What a downloaded file is for AltPresenter: one of Media's kinds, or something it cannot use. */
export type CanvaFileGroup = AssetKind | "other";

export const CANVA_FILE_GROUPS: readonly CanvaFileGroup[] = ["image", "video", "audio", "ppt", "other"];

export type CanvaFile = { name: string; path: string; kind: AssetKind; sizeBytes: number };

export type CanvaFolderListing = {
  path: string;
  name: string;
  /** The folder above, or null at a drive's root. */
  parent: string | null;
  folders: { name: string; path: string }[];
  files: CanvaFile[];
};

export type CanvaFolderChoice = { path: string; label: string; linked: boolean };

/** A Canva download, unpacked when it was a .zip, waiting in a temporary folder for the operator to say where. */
export type CanvaDownloadReady = {
  id: string;
  /** The file Canva gave, as Canva named it. */
  name: string;
  /** Whether it was a .zip that AltPresenter unpacked. */
  unzipped: boolean;
  groups: {
    group: CanvaFileGroup;
    count: number;
    /** Where it may go, the remembered one first. */
    folders: CanvaFolderChoice[];
  }[];
  /** Files inside a .zip that AltPresenter cannot use, left out. */
  skipped: number;
};

export type CanvaDownloadStatus =
  | { id: string; name: string; state: "downloading" | "unpacking" }
  | { id: string; name: string; state: "failed" };

export type CanvaSaveRequest = { id: string; choices: { group: CanvaFileGroup; folder: string }[] };

export type CanvaSaveResult = { saved: number; folders: string[] };

/** The remembered folder per group (`canva.lastFolders`). */
export function isCanvaLastFolders(v: unknown): boolean {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  return Object.entries(v).every(
    ([key, value]) => (CANVA_FILE_GROUPS as readonly string[]).includes(key) && typeof value === "string" && value.length <= 4096,
  );
}

/** Media's kind for a file name, by its extension; null for what AltPresenter cannot use. */
export function assetKindOfFile(name: string): AssetKind | null {
  const dot = name.lastIndexOf(".");
  const slash = Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\"));
  if (dot <= slash + 1) return null;
  const ext = name.slice(dot + 1).toLowerCase();
  return ASSET_KINDS.find((kind) => ASSET_EXTENSIONS[kind].includes(ext)) ?? null;
}

/** Chromium's own user agent without the app's and Electron's tokens: sites treat an «Electron/…» browser as an
 *  unknown one, and Canva is no exception. */
export function browserUserAgent(userAgent: string): string {
  return userAgent.replace(/ (?!Chrome\/|Safari\/|AppleWebKit\/|Mozilla\/)[A-Za-z][\w.-]*\/[\w.-]+/g, "");
}
