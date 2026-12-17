/**
 * Inputs (owner, 2026-12-17): a camera or capture device live full screen — with its sound, covered and never closed
 * under BLACK and LOGO — or as the shared BG behind songs, Scripture and timers, always silent. The projector draws
 * what `selectOutput` hands it, so these are its rules.
 */
import { beforeEach, describe, expect, test } from "vitest";
import { selectOutput, useProjectionStore } from "@renderer/stores/projection.store";
import { resolveSong } from "@renderer/stores/song.store";
import { parseLyrics } from "@shared/song-text";
import { DEFAULT_SONG_THEME, type Song } from "@shared/types/song";
import type { VideoInput } from "@shared/types/inputs";

const initial = useProjectionStore.getState();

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

const SONG: Song = {
  id: 1,
  title: "Song",
  number: null,
  authors: null,
  copyright: null,
  ccliNumber: null,
  notes: null,
  sections: parseLyrics("[Verse 1]\nline", "en").sections,
  order: [],
  themeId: null,
  sourceFolder: null,
  file: null,
  updatedAt: 1,
};

function songLive(): void {
  const store = useProjectionStore.getState();
  store.beginScene();
  store.setBase({
    kind: "song",
    songId: 1,
    song: resolveSong(SONG, DEFAULT_SONG_THEME, null),
    slideIndex: 1,
    detour: null,
    lyricsHidden: false,
    enterSeq: 0,
    theme: DEFAULT_SONG_THEME,
    sizeCqw: 4,
    backgroundVideo: null,
    language: "original",
  });
}

const output = () => selectOutput(useProjectionStore.getState());

beforeEach(() => {
  useProjectionStore.setState(initial, true);
  useProjectionStore.getState().setInputs([CAMERA]);
});

describe("an input live full screen", () => {
  test("is its own kind, with its feed, its sound and LIVE's master in its level", () => {
    const store = useProjectionStore.getState();
    store.setLiveMasterVolume(0.5);
    store.setBase({ kind: "input", inputId: "cam-1" });
    store.setInputVolume(0.8);
    const out = output();
    expect(out.kind).toBe("input");
    expect(out.inputFeed?.role).toBe("main");
    expect(out.inputFeed?.feed).toMatchObject({ inputId: "cam-1", deviceId: "dev-1", audio: { kind: "auto" } });
    expect(out.inputFeed?.volume).toBeGreaterThan(0);
    expect(out.inputFeed?.volume).toBeLessThan(0.8);
  });

  test("is only covered under BLACK and LOGO: the feed stays, so the device is never closed", () => {
    const store = useProjectionStore.getState();
    store.setBase({ kind: "input", inputId: "cam-1" });
    store.setOverlay("black");
    expect(output().kind).toBe("black");
    expect(output().inputFeed?.role).toBe("main");
    store.setOverlay("logo");
    expect(output().kind).toBe("logo");
    expect(output().inputFeed?.role).toBe("main");
  });

  test("a new GO LIVE brings its level back to full", () => {
    const store = useProjectionStore.getState();
    store.setBase({ kind: "input", inputId: "cam-1" });
    store.setInputVolume(0);
    expect(useProjectionStore.getState().inputVolume).toBe(0);
    store.setBase({ kind: "input", inputId: "cam-1" });
    expect(useProjectionStore.getState().inputVolume).toBe(1);
  });

  test("an input whose row is gone draws nothing", () => {
    useProjectionStore.getState().setBase({ kind: "input", inputId: "gone" });
    expect(output().inputFeed).toBeUndefined();
  });

  test("with its sound set to none, it travels silent", () => {
    useProjectionStore.getState().setInputs([{ ...CAMERA, audio: { kind: "none" } }]);
    useProjectionStore.getState().setBase({ kind: "input", inputId: "cam-1" });
    expect(output().inputFeed?.feed.audio).toBeNull();
  });
});

describe("an input as the BG", () => {
  test("goes under a song, silent, and replaces any image or video BG", () => {
    const store = useProjectionStore.getState();
    store.setActiveBackground({ kind: "image", assetId: 3 });
    store.setActiveBackground({ kind: "input", inputId: "cam-1" });
    songLive();
    const out = output();
    expect(out.kind).toBe("song");
    expect(out.inputFeed).toMatchObject({ role: "background", volume: 0 });
    expect(out.inputFeed?.feed.audio).toBeNull();
    expect(out.stageBackgroundImage).toBeUndefined();
    expect(out.songVideo).toBeUndefined();
  });

  test("on its own (the BG double-clicked), and kept under BLACK like the BG's video", () => {
    const store = useProjectionStore.getState();
    store.setActiveBackground({ kind: "input", inputId: "cam-1" });
    store.setBase({ kind: "background" });
    expect(output().inputFeed?.role).toBe("background");
    store.setOverlay("black");
    expect(output().inputFeed?.role).toBe("background");
  });

  test("is nobody's with nothing live: the LOGO", () => {
    useProjectionStore.getState().setActiveBackground({ kind: "input", inputId: "cam-1" });
    expect(output().kind).toBe("logo");
    expect(output().inputFeed).toBeUndefined();
  });
});
