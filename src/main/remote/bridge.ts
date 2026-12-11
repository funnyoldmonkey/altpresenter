import type { RemoteRequest, RemoteResponse } from "@shared/types/remote";
import { broadcast, controlWindows } from "../services/broadcast";

/**
 * Carries a phone's request to the control window and its answer back. Main decides nothing about what is live
 * (CLAUDE.md: «Main doesn't know what's live either»): the control window runs every request through the same
 * functions its own buttons call (`effects/remote-bridge.ts`) and answers with `remote:respond`.
 */
const TIMEOUT_MS = 10_000;
let nextId = 1;
const pending = new Map<number, { resolve: (response: RemoteResponse) => void; timer: NodeJS.Timeout }>();

export function askControlWindow(request: RemoteRequest): Promise<RemoteResponse> {
  if (controlWindows().length === 0) return Promise.resolve({ ok: false, error: "AltPresenter is starting. Try again in a moment." });
  const id = nextId++;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve({ ok: false, error: "AltPresenter did not answer. Try again." });
    }, TIMEOUT_MS);
    pending.set(id, { resolve, timer });
    broadcast("remote-request", { id, request });
  });
}

export function answerFromControlWindow(id: number, response: RemoteResponse): void {
  const entry = pending.get(id);
  if (!entry) return;
  pending.delete(id);
  clearTimeout(entry.timer);
  entry.resolve(response);
}
