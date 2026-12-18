/**
 * The Worship Team (owner, 2026-12-18): chord sheets kept from Lyrics Finder saves and sets of them, seen on the
 * team's phones only — paired with the Team QR code in Settings ▸ Remote, which opens nothing else.
 */
export type ChordSheetRow = { id: number; title: string; artist: string | null; key: string | null; updatedAt: number };
export type ChordSheet = ChordSheetRow & { sheet: string };

export type TeamSetRow = { id: number; name: string; count: number; updatedAt: number };
/** A set's song: the sheet, and the key the set plays it in (`transpose`, semitones, the same on every phone). */
export type TeamSetItem = { itemId: number; sheetId: number; title: string; artist: string | null; key: string | null; sheet: string; transpose: number };
export type TeamSet = { id: number; name: string; items: TeamSetItem[] };

export const TEAM_SET_NAME_MAX = 80;
export const TEAM_SET_SONGS_MAX = 60;
export const TRANSPOSE_LIMIT = 11;

export type TeamRequest =
  | { op: "sheets" }
  | { op: "sheet"; id: number }
  | { op: "sheets.delete"; ids: number[] | "all" }
  | { op: "sets" }
  | { op: "set"; id: number }
  /** A new set (no `id`) or a set changed: its name and its songs in order, with their keys. */
  | { op: "set.save"; id?: number; name: string; items: { sheetId: number; transpose: number }[] }
  | { op: "set.transpose"; itemId: number; transpose: number }
  /** Songs picked in the Songs list added to the end of a set that exists (owner, 2026-12-18); ones already in it are
   *  left where they are. */
  | { op: "set.add"; id: number; sheetIds: number[] }
  | { op: "sets.delete"; ids: number[] | "all" };

export type TeamResponse = { ok: true; data: unknown } | { ok: false; error: string };

/** What the Lyrics Finder hands over with a song it found: kept when that song is saved. */
export type ChordSheetSave = { title: string; artist: string | null; sheet: string; sourceUrl: string | null };
