/**
 * The phone's taps after it idled on Wi-Fi (v1.0.27): one whose line broke is sent once more under the same request
 * id — the PC runs it once whichever arrives (`answer-once.ts`) — instead of being lost, as three taps for one slide
 * showed.
 */
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function client() {
  window.location.hash = `#k=${"a".repeat(32)}`;
  return import("../../src/renderer/src/remote/client");
}

test("a request whose line broke is sent again, under the same id", async () => {
  const ids: (string | null)[] = [];
  const fetchMock = vi.fn((_url: string, init: RequestInit) => {
    ids.push(new Headers(init.headers).get("X-Request-Id"));
    if (ids.length === 1) return Promise.reject(new TypeError("Failed to fetch"));
    return Promise.resolve(new Response(JSON.stringify({ ok: true, data: { moved: true } }), { status: 200 }));
  });
  vi.stubGlobal("fetch", fetchMock);
  const { rpc } = await client();
  await expect(rpc({ op: "step", direction: 1 })).resolves.toEqual({ moved: true });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(ids[0]).toMatch(/^[0-9a-f]{24}$/);
  expect(ids[1]).toBe(ids[0]);
});

test("the PC saying no is not retried", async () => {
  const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ok: false, error: "Nothing live" }), { status: 200 })));
  vi.stubGlobal("fetch", fetchMock);
  const { rpc } = await client();
  await expect(rpc({ op: "step", direction: 1 })).rejects.toThrow("Nothing live");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("a line still broken the second time says so in words", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
  const { LineError, rpc } = await client();
  await expect(rpc({ op: "state" })).rejects.toBeInstanceOf(LineError);
});
