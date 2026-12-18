import { useEffect, useState } from "react";
import type { TeamRequest } from "@shared/types/team";

/**
 * A Worship Team phone's line to the PC (owner, 2026-12-18): its own key, from the Team QR code's `#t=…`, kept apart
 * from the remote's, and requests to `POST /api/team` only — it can reach nothing that moves the projector. A request
 * whose line broke is sent once more under the same id, as the remote's are (`client.ts`).
 */

const TEAM_KEY_STORAGE = "altpresenter.team.key";
const REMOTE_KEY_STORAGE = "altpresenter.remote.key";

export class TeamUnpairedError extends Error {}

function read(name: string): string | null {
  try {
    return window.localStorage.getItem(name);
  } catch {
    return null;
  }
}

function write(name: string, value: string | null): void {
  try {
    if (value) window.localStorage.setItem(name, value);
    else window.localStorage.removeItem(name);
  } catch {
    // A private window keeps no storage: the key lives as long as the page.
  }
}

let teamKey: string | null = null;

/** Whether this page is the Worship Team's: its address carries the Team QR code's key, or it carries none and this
 *  phone was only ever paired as a team phone. A phone paired both ways opens the remote unless the Team code says. */
export function isTeamPage(): boolean {
  const hash = window.location.hash;
  const team = /(?:^#|&)t=([0-9a-f]{32,128})/.exec(hash)?.[1];
  if (team) {
    write(TEAM_KEY_STORAGE, team);
    teamKey = team;
    return true;
  }
  if (/(?:^#|&)k=/.test(hash)) return false;
  teamKey = read(TEAM_KEY_STORAGE);
  return teamKey !== null && read(REMOTE_KEY_STORAGE) === null;
}

export function forgetTeamKey(): void {
  teamKey = null;
  write(TEAM_KEY_STORAGE, null);
}

function requestId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

class LineError extends Error {}

async function post(request: TeamRequest, id: string, waitMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), waitMs);
  try {
    return await fetch("/api/team", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Team-Key": teamKey ?? "", "X-Request-Id": id },
      body: JSON.stringify(request),
      cache: "no-store",
      signal: controller.signal,
    });
  } catch {
    throw new LineError("The phone lost its connection to AltPresenter. Check the Wi-Fi and try again.");
  } finally {
    clearTimeout(timer);
  }
}

export async function teamRpc<T>(request: TeamRequest): Promise<T> {
  if (!teamKey) throw new TeamUnpairedError("Not paired");
  const id = requestId();
  let res: Response;
  try {
    res = await post(request, id, 5000);
  } catch (error) {
    if (!(error instanceof LineError)) throw error;
    await new Promise((resolve) => setTimeout(resolve, 300));
    res = await post(request, id, 12_000);
  }
  if (res.status === 401) {
    forgetTeamKey();
    throw new TeamUnpairedError("Not paired");
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as { ok: true; data: T } | { ok: false; error: string };
  if (!body.ok) throw new Error(body.error);
  return body.data;
}

/** The PC pings every 10 s; this long without a word, the line is dead even if the browser has not noticed. */
const STALE_MS = 25_000;

/**
 * The team page's open line to the PC (owner, 2026-12-18): it is what Settings ▸ Remote counts as a team phone, and
 * — watched for the PC's pings, opened again when they stop or the phone comes back to the page — how the page knows
 * it is still connected. A new Team QR code ends it (`unpaired`).
 */
export function useTeamLine(): { online: boolean; unpaired: boolean } {
  const [online, setOnline] = useState(false);
  const [unpaired, setUnpaired] = useState(false);
  useEffect(() => {
    if (!teamKey) return;
    let closed = false;
    let source: EventSource | null = null;
    let lastHeard = Date.now();
    const heard = () => {
      lastHeard = Date.now();
      setOnline(true);
    };
    const open = () => {
      source?.close();
      lastHeard = Date.now();
      const next = new EventSource(`/api/team/events?t=${teamKey ?? ""}`);
      source = next;
      next.addEventListener("hello", heard);
      next.addEventListener("ping", heard);
      next.addEventListener("revoked", () => {
        forgetTeamKey();
        next.close();
        if (!closed) setUnpaired(true);
      });
      next.onerror = () => {
        if (!closed && source === next) setOnline(false);
      };
    };
    open();
    const watch = setInterval(() => {
      if (Date.now() - lastHeard > STALE_MS) open();
    }, 5000);
    const onBack = () => {
      if (document.visibilityState === "visible" && Date.now() - lastHeard > 12_000) open();
    };
    document.addEventListener("visibilitychange", onBack);
    window.addEventListener("online", open);
    return () => {
      closed = true;
      clearInterval(watch);
      document.removeEventListener("visibilitychange", onBack);
      window.removeEventListener("online", open);
      source?.close();
    };
  }, []);
  return { online, unpaired };
}
