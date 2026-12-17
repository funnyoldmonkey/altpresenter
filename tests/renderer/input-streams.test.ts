/**
 * A capture device another program holds (owner, 2026-12-17): Windows lets one program use it at a time, so the open
 * is refused. It is tried again every few seconds, quietly, and the picture comes back by itself once the other
 * program lets go; its state says «busy» meanwhile — what the control window warns the operator with.
 */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { holdInputStream, inputState } from "@renderer/lib/input-streams";
import type { InputFeed } from "@shared/types/inputs";

const FEED: InputFeed = {
  inputId: "cam-1",
  deviceId: "dev-1",
  deviceLabel: "USB Capture HDMI",
  fit: "cover",
  quality: "best",
  audio: null,
};

function fakeStream(): MediaStream {
  const track = { readyState: "live", stop: vi.fn(), addEventListener: vi.fn() };
  return { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
}

let refusals = 0;
const getUserMedia = vi.fn(() => {
  if (refusals > 0) {
    refusals -= 1;
    return Promise.reject(Object.assign(new Error("Could not start video source"), { name: "NotReadableError" }));
  }
  return Promise.resolve(fakeStream());
});

beforeEach(() => {
  vi.useFakeTimers();
  refusals = 0;
  getUserMedia.mockClear();
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      enumerateDevices: () =>
        Promise.resolve([{ kind: "videoinput", deviceId: "dev-1", label: "USB Capture HDMI", groupId: "g" }]),
      getUserMedia,
      addEventListener: vi.fn(),
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

test("refused while another program holds it: «busy», tried again, and showing once it lets go", async () => {
  refusals = 2;
  const seen: (MediaStream | null)[] = [];
  const release = holdInputStream(FEED, (stream) => seen.push(stream));
  await vi.advanceTimersByTimeAsync(0);
  expect(inputState("cam-1")).toBe("busy");
  expect(seen.at(-1)).toBeNull();
  await vi.advanceTimersByTimeAsync(3_000);
  expect(getUserMedia).toHaveBeenCalledTimes(2);
  expect(inputState("cam-1")).toBe("busy");
  await vi.advanceTimersByTimeAsync(3_000);
  expect(inputState("cam-1")).toBe("live");
  expect(seen.at(-1)).not.toBeNull();
  release();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(inputState("cam-1")).toBeNull();
});

test("let go while refused, it stops trying", async () => {
  refusals = 10;
  const release = holdInputStream({ ...FEED, inputId: "cam-2", deviceLabel: "Other" }, () => undefined);
  await vi.advanceTimersByTimeAsync(0);
  release();
  const calls = getUserMedia.mock.calls.length;
  await vi.advanceTimersByTimeAsync(20_000);
  expect(getUserMedia.mock.calls.length).toBe(calls);
});
