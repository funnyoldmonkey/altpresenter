/**
 * `settings["inputs.list"]`: main refuses a write that is not a whole, valid list, and a stored list is read back field
 * by field — whatever comes out passes the validator. And the BG can name an input.
 */
import { describe, expect, test } from "vitest";
import { inputFeed, isVideoInputList, normalizeVideoInputs, type VideoInput } from "../../src/shared/types/inputs";
import { isActiveBackground } from "../../src/shared/types/backgrounds";
import { SETTINGS_NORMALIZERS, SETTINGS_VALIDATORS } from "../../src/shared/types/settings";

const CAMERA: VideoInput = {
  id: "cam-1",
  name: "Camera 1",
  deviceId: "dev-1",
  deviceLabel: "USB Capture HDMI",
  fit: "cover",
  quality: "best",
  audio: { kind: "auto" },
  useAsBackground: true,
};

describe("inputs.list", () => {
  test("a whole list is accepted, and is what the settings key validates with", () => {
    expect(isVideoInputList([CAMERA, { ...CAMERA, id: "cam-2", audio: { kind: "device", deviceId: "a", label: "Mixer" } }])).toBe(true);
    expect(SETTINGS_VALIDATORS["inputs.list"]([CAMERA])).toBe(true);
  });

  test("a bad field, a missing one or two inputs with one id are refused", () => {
    expect(isVideoInputList([{ ...CAMERA, fit: "stretch" }])).toBe(false);
    expect(isVideoInputList([{ ...CAMERA, quality: "4k" }])).toBe(false);
    const { useAsBackground: _dropped, ...partial } = CAMERA;
    expect(isVideoInputList([partial])).toBe(false);
    expect(isVideoInputList([CAMERA, CAMERA])).toBe(false);
  });

  test("a stored list keeps what parses, field by field, and what comes out passes", () => {
    const read = normalizeVideoInputs([
      { ...CAMERA, fit: "stretch", quality: 5, audio: null, useAsBackground: "yes" },
      { id: "", deviceId: "x", deviceLabel: "y" },
      "nope",
      { ...CAMERA },
    ]);
    expect(read).toHaveLength(1);
    expect(read[0]).toEqual({ ...CAMERA, fit: "cover", quality: "best", audio: { kind: "auto" }, useAsBackground: true });
    expect(isVideoInputList(read)).toBe(true);
    expect(SETTINGS_NORMALIZERS["inputs.list"]?.("garbage")).toEqual([]);
  });

  test("the BG can be an input", () => {
    expect(isActiveBackground({ kind: "input", inputId: "cam-1" })).toBe(true);
    expect(isActiveBackground({ kind: "input", inputId: "" })).toBe(false);
  });

  test("a feed carries the sound only when asked, and never «none»", () => {
    expect(inputFeed(CAMERA, true).audio).toEqual({ kind: "auto" });
    expect(inputFeed(CAMERA, false).audio).toBeNull();
    expect(inputFeed({ ...CAMERA, audio: { kind: "none" } }, true).audio).toBeNull();
  });
});
