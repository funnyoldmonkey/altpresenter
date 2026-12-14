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

export async function rpc<T>(request: RemoteRequest): Promise<T> {
  if (!key) throw new UnpairedError("Not paired");
  const res = await fetch("/api/rpc", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Remote-Key": key },
    body: JSON.stringify(request),
    cache: "no-store",
  });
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

export type Connection = "connecting" | "online" | "offline" | "unpaired";

/** The live state and the picture's version, kept up to date over SSE, which reconnects by itself. */
export function useRemote(): { connection: Connection; state: RemoteState | null; frameVersion: number | null } {
  const [connection, setConnection] = useState<Connection>(key ? "connecting" : "unpaired");
  const [state, setState] = useState<RemoteState | null>(null);
  const [frameVersion, setFrameVersion] = useState<number | null>(null);
  const sourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!key) return;
    let closed = false;
    const source = new EventSource(`/api/events?k=${key}`);
    sourceRef.current = source;
    source.addEventListener("hello", () => setConnection("online"));
    source.addEventListener("state", (event) => {
      setState(JSON.parse((event as MessageEvent<string>).data) as RemoteState);
      setConnection("online");
    });
    source.addEventListener("frame", (event) => {
      setFrameVersion((JSON.parse((event as MessageEvent<string>).data) as { version: number | null }).version);
    });
    source.addEventListener("revoked", () => {
      forgetKey();
      source.close();
      if (!closed) setConnection("unpaired");
    });
    source.onerror = () => {
      if (closed) return;
      setConnection("offline");
      // Is it the network, or a key the PC no longer accepts? Only a request tells.
      void rpc({ op: "state" }).catch((error: unknown) => {
        if (error instanceof UnpairedError && !closed) {
          forgetKey();
          source.close();
          setConnection("unpaired");
        }
      });
    };
    return () => {
      closed = true;
      source.close();
    };
  }, []);

  return { connection, state, frameVersion };
}
