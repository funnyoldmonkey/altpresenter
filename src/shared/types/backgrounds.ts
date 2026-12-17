export type BackgroundKind = "image" | "video";

export type BackgroundItem = {
  assetId: number;
  name: string;
  path: string;
  kind: BackgroundKind;
  mtimeMs: number;
  sizeBytes: number;
};

export type ActiveBackground =
  | { kind: "none" }
  | { kind: "image"; assetId: number }
  | { kind: "video"; assetId: number }
  /** A camera or capture device (owner, 2026-12-17), by its id in `settings["inputs.list"]`. Kept chosen while its
   *  device is unplugged: the projector shows black under the lyrics and the picture comes back on its own. */
  | { kind: "input"; inputId: string };

export const DEFAULT_ACTIVE_BACKGROUND: ActiveBackground = { kind: "none" };

export type BackgroundsSetupResult = {
  folder: string;
  copiedCount: number;
  totalCount: number;
  activeBackground: ActiveBackground;
  migratedSongStyle: boolean;
};

export function isActiveBackground(value: unknown): value is ActiveBackground {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.kind === "none") return Object.keys(record).length === 1;
  if (record.kind === "input") {
    return (
      Object.keys(record).length === 2 &&
      typeof record.inputId === "string" &&
      record.inputId.length > 0 &&
      record.inputId.length <= 200
    );
  }
  if (record.kind === "image" || record.kind === "video") {
    return (
      Object.keys(record).length === 2 &&
      typeof record.assetId === "number" &&
      Number.isInteger(record.assetId) &&
      record.assetId > 0
    );
  }
  return false;
}

export function normalizeActiveBackground(value: unknown): ActiveBackground {
  return isActiveBackground(value) ? value : DEFAULT_ACTIVE_BACKGROUND;
}
