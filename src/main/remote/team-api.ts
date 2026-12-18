import { TEAM_SET_NAME_MAX, TEAM_SET_SONGS_MAX, TRANSPOSE_LIMIT, type TeamRequest, type TeamResponse } from "@shared/types/team";
import type { TeamRepo } from "../db/repositories/team.repo";

/**
 * The Worship Team's phones' requests (owner, 2026-12-18), answered here in main: they only read and write the team's
 * own tables, never anything live, so the control window is not asked. Everything that arrives is checked — it comes
 * from a phone on the church's network.
 */

const isId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;
const isIds = (v: unknown): v is number[] | "all" => v === "all" || (Array.isArray(v) && v.length <= 5000 && v.every(isId));
const isTranspose = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= TRANSPOSE_LIMIT;

export function isTeamRequest(value: unknown): value is TeamRequest {
  if (typeof value !== "object" || value === null) return false;
  const request = value as Record<string, unknown>;
  switch (request["op"]) {
    case "sheets":
    case "sets":
      return true;
    case "sheet":
    case "set":
      return isId(request["id"]);
    case "sheets.delete":
    case "sets.delete":
      return isIds(request["ids"]);
    case "set.transpose":
      return isId(request["itemId"]) && isTranspose(request["transpose"]);
    case "set.add":
      return isId(request["id"]) && Array.isArray(request["sheetIds"]) && request["sheetIds"].length <= TEAM_SET_SONGS_MAX && request["sheetIds"].every(isId);
    case "set.save": {
      const { id, name, items } = request;
      return (
        (id === undefined || isId(id)) &&
        typeof name === "string" &&
        name.trim().length > 0 &&
        name.length <= TEAM_SET_NAME_MAX &&
        Array.isArray(items) &&
        items.length <= TEAM_SET_SONGS_MAX &&
        items.every(
          (item: unknown) =>
            typeof item === "object" &&
            item !== null &&
            isId((item as Record<string, unknown>)["sheetId"]) &&
            isTranspose((item as Record<string, unknown>)["transpose"]),
        )
      );
    }
    default:
      return false;
  }
}

export function answerTeamRequest(repo: TeamRepo, request: TeamRequest): TeamResponse {
  try {
    switch (request.op) {
      case "sheets":
        return { ok: true, data: repo.listSheets() };
      case "sheet": {
        const sheet = repo.getSheet(request.id);
        return sheet ? { ok: true, data: sheet } : { ok: false, error: "That song is no longer there." };
      }
      case "sheets.delete":
        return { ok: true, data: repo.deleteSheets(request.ids) };
      case "sets":
        return { ok: true, data: repo.listSets() };
      case "set": {
        const set = repo.getSet(request.id);
        return set ? { ok: true, data: set } : { ok: false, error: "That set is no longer there." };
      }
      case "set.save":
        return {
          ok: true,
          data: repo.saveSet({
            ...(request.id !== undefined ? { id: request.id } : {}),
            name: request.name.trim(),
            items: request.items,
          }),
        };
      case "set.transpose":
        repo.setTranspose(request.itemId, request.transpose);
        return { ok: true, data: null };
      case "set.add":
        return { ok: true, data: repo.addToSet(request.id, request.sheetIds) };
      case "sets.delete":
        return { ok: true, data: repo.deleteSets(request.ids) };
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
