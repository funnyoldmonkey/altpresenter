import { useEffect, useRef, useState } from "react";
import type { AssetKind } from "@shared/constants";
import type { RemoteRequest, RemoteState } from "@shared/types/remote";

/**
 * The phone's line to the PC: the key the QR code carried, requests (`POST /api/rpc`) and the live stream
 * (`GET /api/events`, Server-Sent Events). Same-origin only — the page talks to the app that served it.
 */

const KEY_STORAGE = "altpresenter.remote.key";

export class UnpairedError extends Error {}

function readStoredKey(): string | null {
  try {
    return window.localStorage.getItem(KEY_STORAGE);
  } catch {
    return null;
  }
}

function storeKey(key: string | null): void {
  try {
    if (key) window.localStorage.setItem(KEY_STORAGE, key);
    else window.localStorage.removeItem(KEY_STORAGE);
  } catch {
    // A private window keeps no storage: the key lives as long as the page.
  }
}

/** The key from the QR code's `#k=…`, also kept in storage. It stays in the address on purpose: a page added to an
 *  iPhone's Home Screen gets storage of its own, apart from Safari's, and only the address it was added from — key
 *  and all — pairs it there. The `#` part never reaches the network. */
function initialKey(): string | null {
  const match = /(?:^#|&)k=([0-9a-f]{32,128})/.exec(window.location.hash);
  if (match?.[1]) {
    storeKey(match[1]);
    return match[1];
  }
  return readStoredKey();
}

let key: string | null = initialKey();

export function remoteKey(): string | null {
  return key;
}

export function forgetKey(): void {
  key = null;
  storeKey(null);
}

/** The phone's line to the PC broke (no answer, or none in time), as opposed to the PC answering «no». */
export class LineError extends Error {}

/** How long a request waits for the PC the first time: a tap on a line that died hangs instead of failing, so it is
 *  cut short and sent again (owner, 2026-12-18: idle for a while, a slide change took three taps). */
const FIRST_TRY_MS = 4000;
/** The second try waits as long as the PC itself may take (`bridge.ts`'s 10 s) and a little more. */
const SECOND_TRY_MS = 12_000;
const RETRY_AFTER_MS = 300;

/** Who wants to know the line broke: `useRemote`, which reconnects the live stream at once. */
const lineListeners = new Set<() => void>();

function requestId(): string {
  // `crypto.randomUUID` needs a secure page, and the phone's is plain http on the church's network.
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function post(request: RemoteRequest, id: string, waitMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), waitMs);
  try {
    return await fetch("/api/rpc", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Remote-Key": key ?? "", "X-Request-Id": id },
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

/** A request to the PC. One whose line broke is sent once more, under the same id: the PC runs it once whichever
 *  arrives (`answer-once.ts`), so a retried tap never moves two slides. */
export async function rpc<T>(request: RemoteRequest): Promise<T> {
  if (!key) throw new UnpairedError("Not paired");
  const id = requestId();
  let res: Response;
  try {
    res = await post(request, id, FIRST_TRY_MS);
  } catch (error) {
    if (!(error instanceof LineError)) throw error;
    for (const listener of lineListeners) listener();
    await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
    res = await post(request, id, SECOND_TRY_MS);
  }
  if (res.status === 401) throw new UnpairedError("Not paired");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as { ok: true; data: T } | { ok: false; error: string };
  if (!body.ok) throw new Error(body.error);
  return body.data;
}

export function frameUrl(version: number): string {
  return `/api/frame.jpg?k=${key ?? ""}&v=${version}`;
}

export function thumbUrl(assetId: number): string {
  return `/api/thumb/${assetId}?k=${key ?? ""}`;
}

export function slideUrl(worshipUrl: string): string {
  return `/api/slide?k=${key ?? ""}&u=${encodeURIComponent(worshipUrl)}`;
}

export function downloadMediaUrl(assetId: number): string {
  return `/api/media/download/${assetId}?k=${key ?? ""}`;
}

export function uploadMediaFile(
  kind: AssetKind,
  folder: string | null,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<{ fileName: string; supported: boolean }> {
  return new Promise((resolve, reject) => {
    if (!key) {
      reject(new UnpairedError("Not paired"));
      return;
    }
    const params = new URLSearchParams({
      kind,
      name: file.name || `upload-${Date.now()}`,
      ...(folder !== null ? { folder } : {}),
    });
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/media/upload?${params.toString()}`);
    xhr.setRequestHeader("X-Remote-Key", key);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status === 401) {
        reject(new UnpairedError("Not paired"));
        return;
      }
      try {
        const body = JSON.parse(xhr.responseText) as
          | { ok: true; data: { fileName: string; supported: boolean } }
          | { ok: false; error: string };
        if (xhr.status >= 200 && xhr.status < 300 && body.ok) {
          resolve(body.data);
        } else {
          reject(new Error(!body.ok ? body.error : `HTTP ${xhr.status}`));
        }
      } catch {
        reject(new Error(`HTTP ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection."));
    xhr.onabort = () => reject(new Error("Upload canceled."));
    xhr.send(file);
  });
}

export type Connection = "connecting" | "online" | "reconnecting" | "offline" | "unpaired";

/** The PC pings every 10 s (`server.ts`); this long without a word from it, the stream is dead even if the phone's
 *  browser has not noticed, and it is opened again. */
const STALE_MS = 25_000;
/** Back on screen after this long, the stream is opened again at once rather than trusted. */
const RESUME_STALE_MS = 12_000;
const WATCH_EVERY_MS = 5000;

/** The live state and the picture's version, kept up to date over SSE. The browser reconnects a stream that fails,
 *  but not one that silently died (a phone idle on Wi-Fi), so this watches for the PC's pings and opens it again
 *  itself — when they stop, when a request finds the line broken, and when the phone comes back to the page. */
export function useRemote(): { connection: Connection; state: RemoteState | null; frameVersion: number | null } {
  const [connection, setConnection] = useState<Connection>(key ? "connecting" : "unpaired");
  const [state, setState] = useState<RemoteState | null>(null);
  const [frameVersion, setFrameVersion] = useState<number | null>(null);
  const sourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!key) return;
    let closed = false;
    let lastHeard = Date.now();
    let everOnline = false;

    const heard = () => {
      lastHeard = Date.now();
      everOnline = true;
      setConnection("online");
    };

    const open = () => {
      sourceRef.current?.close();
      lastHeard = Date.now();
      const source = new EventSource(`/api/events?k=${key}`);
      sourceRef.current = source;
      source.addEventListener("hello", heard);
      source.addEventListener("ping", heard);
      source.addEventListener("state", (event) => {
        setState(JSON.parse((event as MessageEvent<string>).data) as RemoteState);
        heard();
      });
      source.addEventListener("frame", (event) => {
        setFrameVersion((JSON.parse((event as MessageEvent<string>).data) as { version: number | null }).version);
        heard();
      });
      source.addEventListener("revoked", () => {
        forgetKey();
        source.close();
        if (!closed) setConnection("unpaired");
      });
      source.onerror = () => {
        if (closed || sourceRef.current !== source) return;
        setConnection(everOnline ? "reconnecting" : "offline");
        // Is it the network, or a key the PC no longer accepts? Only a request tells.
        void rpc({ op: "state" }).catch((error: unknown) => {
          if (error instanceof UnpairedError && !closed) {
            forgetKey();
            source.close();
            setConnection("unpaired");
          }
        });
      };
    };

    const reopen = () => {
      if (closed || !key) return;
      if (everOnline) setConnection("reconnecting");
      open();
    };

    open();
    const watch = setInterval(() => {
      if (Date.now() - lastHeard > STALE_MS) reopen();
    }, WATCH_EVERY_MS);
    const onBack = () => {
      if (document.visibilityState === "visible" && Date.now() - lastHeard > RESUME_STALE_MS) reopen();
    };
    document.addEventListener("visibilitychange", onBack);
    window.addEventListener("online", reopen);
    window.addEventListener("pageshow", onBack);
    lineListeners.add(reopen);
    return () => {
      closed = true;
      clearInterval(watch);
      document.removeEventListener("visibilitychange", onBack);
      window.removeEventListener("online", reopen);
      window.removeEventListener("pageshow", onBack);
      lineListeners.delete(reopen);
      sourceRef.current?.close();
    };
  }, []);

  return { connection, state, frameVersion };
}
