import type Database from "better-sqlite3";
import { chordMatchKey, sheetKey } from "@shared/chord-sheet";
import type { ChordSheet, ChordSheetRow, ChordSheetSave, TeamSet, TeamSetRow } from "@shared/types/team";

type SheetRow = { id: number; title: string; artist: string | null; sheet: string; updated_at: number };

/** The Worship Team's chord sheets and sets (`drizzle/0028_worship_team.sql`). Plain statements: four small tables. */
export class TeamRepo {
  constructor(private readonly sqlite: Database.Database) {}

  /** The same song (title and artist) saved again replaces its sheet (owner, 2026-12-18). */
  saveSheet(input: ChordSheetSave, now = Date.now()): number {
    const matchKey = chordMatchKey(input.title, input.artist);
    const existing = this.sqlite.prepare("SELECT id FROM chord_sheets WHERE match_key = ?").get(matchKey) as { id: number } | undefined;
    if (existing) {
      this.sqlite
        .prepare("UPDATE chord_sheets SET title = ?, artist = ?, sheet = ?, source_url = ?, updated_at = ? WHERE id = ?")
        .run(input.title, input.artist, input.sheet, input.sourceUrl, now, existing.id);
      return existing.id;
    }
    const result = this.sqlite
      .prepare(
        "INSERT INTO chord_sheets (title, artist, match_key, sheet, source_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(input.title, input.artist, matchKey, input.sheet, input.sourceUrl, now, now);
    return Number(result.lastInsertRowid);
  }

  listSheets(): ChordSheetRow[] {
    const rows = this.sqlite
      .prepare("SELECT id, title, artist, sheet, updated_at FROM chord_sheets ORDER BY title COLLATE NOCASE, artist COLLATE NOCASE")
      .all() as SheetRow[];
    return rows.map((row) => ({ id: row.id, title: row.title, artist: row.artist, key: sheetKey(row.sheet), updatedAt: row.updated_at }));
  }

  getSheet(id: number): ChordSheet | null {
    const row = this.sqlite.prepare("SELECT id, title, artist, sheet, updated_at FROM chord_sheets WHERE id = ?").get(id) as
      | SheetRow
      | undefined;
    return row
      ? { id: row.id, title: row.title, artist: row.artist, key: sheetKey(row.sheet), sheet: row.sheet, updatedAt: row.updated_at }
      : null;
  }

  /** Gone from every set too. */
  deleteSheets(ids: readonly number[] | "all"): number {
    if (ids === "all") return this.sqlite.prepare("DELETE FROM chord_sheets").run().changes;
    const remove = this.sqlite.prepare("DELETE FROM chord_sheets WHERE id = ?");
    return this.sqlite.transaction(() => ids.reduce((count, id) => count + remove.run(id).changes, 0))();
  }

  listSets(): TeamSetRow[] {
    return (
      this.sqlite
        .prepare(
          `SELECT s.id, s.name, s.updated_at AS updatedAt, COUNT(i.id) AS count
           FROM team_sets s LEFT JOIN team_set_items i ON i.set_id = s.id
           GROUP BY s.id ORDER BY s.updated_at DESC, s.id DESC`,
        )
        .all() as TeamSetRow[]
    ).map((row) => ({ id: row.id, name: row.name, count: Number(row.count), updatedAt: row.updatedAt }));
  }

  getSet(id: number): TeamSet | null {
    const set = this.sqlite.prepare("SELECT id, name FROM team_sets WHERE id = ?").get(id) as { id: number; name: string } | undefined;
    if (!set) return null;
    const items = this.sqlite
      .prepare(
        `SELECT i.id AS itemId, c.id AS sheetId, c.title, c.artist, c.sheet, i.transpose
         FROM team_set_items i JOIN chord_sheets c ON c.id = i.sheet_id
         WHERE i.set_id = ? ORDER BY i.position, i.id`,
      )
      .all(id) as { itemId: number; sheetId: number; title: string; artist: string | null; sheet: string; transpose: number }[];
    return { id: set.id, name: set.name, items: items.map((item) => ({ ...item, key: sheetKey(item.sheet) })) };
  }

  /** A new set, or one changed whole: its name and its songs in this order (sheets that are gone left out). */
  saveSet(input: { id?: number; name: string; items: readonly { sheetId: number; transpose: number }[] }, now = Date.now()): number {
    return this.sqlite.transaction(() => {
      let id = input.id;
      if (id !== undefined) {
        const changed = this.sqlite.prepare("UPDATE team_sets SET name = ?, updated_at = ? WHERE id = ?").run(input.name, now, id).changes;
        if (changed === 0) throw new Error("That set is gone.");
        this.sqlite.prepare("DELETE FROM team_set_items WHERE set_id = ?").run(id);
      } else {
        id = Number(this.sqlite.prepare("INSERT INTO team_sets (name, created_at, updated_at) VALUES (?, ?, ?)").run(input.name, now, now).lastInsertRowid);
      }
      const exists = this.sqlite.prepare("SELECT 1 FROM chord_sheets WHERE id = ?");
      const add = this.sqlite.prepare("INSERT INTO team_set_items (set_id, sheet_id, position, transpose) VALUES (?, ?, ?, ?)");
      let position = 0;
      for (const item of input.items) {
        if (!exists.get(item.sheetId)) continue;
        add.run(id, item.sheetId, position, item.transpose);
        position += 1;
      }
      return id;
    })();
  }

  /** Appends sheets to a set, in the order given; one already in it, or gone, is skipped. Says how many were added. */
  addToSet(setId: number, sheetIds: readonly number[], now = Date.now()): number {
    return this.sqlite.transaction(() => {
      const changed = this.sqlite.prepare("UPDATE team_sets SET updated_at = ? WHERE id = ?").run(now, setId).changes;
      if (changed === 0) throw new Error("That set is gone.");
      const inSet = new Set(
        (this.sqlite.prepare("SELECT sheet_id FROM team_set_items WHERE set_id = ?").all(setId) as { sheet_id: number }[]).map((row) => row.sheet_id),
      );
      const last = this.sqlite.prepare("SELECT COALESCE(MAX(position), -1) AS last FROM team_set_items WHERE set_id = ?").get(setId) as { last: number };
      const exists = this.sqlite.prepare("SELECT 1 FROM chord_sheets WHERE id = ?");
      const add = this.sqlite.prepare("INSERT INTO team_set_items (set_id, sheet_id, position, transpose) VALUES (?, ?, ?, 0)");
      let position = last.last + 1;
      let added = 0;
      for (const sheetId of sheetIds) {
        if (inSet.has(sheetId) || !exists.get(sheetId)) continue;
        inSet.add(sheetId);
        add.run(setId, sheetId, position);
        position += 1;
        added += 1;
      }
      return added;
    })();
  }

  setTranspose(itemId: number, transpose: number, now = Date.now()): void {
    this.sqlite.transaction(() => {
      const row = this.sqlite.prepare("SELECT set_id FROM team_set_items WHERE id = ?").get(itemId) as { set_id: number } | undefined;
      if (!row) throw new Error("That song is no longer in the set.");
      this.sqlite.prepare("UPDATE team_set_items SET transpose = ? WHERE id = ?").run(transpose, itemId);
      this.sqlite.prepare("UPDATE team_sets SET updated_at = ? WHERE id = ?").run(now, row.set_id);
    })();
  }

  deleteSets(ids: readonly number[] | "all"): number {
    if (ids === "all") return this.sqlite.prepare("DELETE FROM team_sets").run().changes;
    const remove = this.sqlite.prepare("DELETE FROM team_sets WHERE id = ?");
    return this.sqlite.transaction(() => ids.reduce((count, id) => count + remove.run(id).changes, 0))();
  }
}
