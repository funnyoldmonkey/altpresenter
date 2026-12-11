/**
 * The shared background (BG layer) under a live song follows its file when the engine gives it back to Chromium
 * (owner, 2026-12-11): before, `rearmLive` re-pointed live videos, song backgrounds, clips and audio, but not the
 * shared background, so an engine failing on it left the stage black for the rest of the run.
 */
import { beforeEach, expect, test } from "vitest";
import { rearmLive } from "@renderer/effects/engine-assets-sync";
import { useEngineAssetsStore } from "@renderer/stores/engine-assets.store";
import { useProjectionStore } from "@renderer/stores/projection.store";
import { resolveSong } from "@renderer/stores/song.store";
import { parseLyrics } from "@shared/song-text";
import { DEFAULT_SONG_THEME } from "@shared/types/song";
import { assetUrl, engineAssetUrl } from "@shared/urls";

const initialProjection = useProjectionStore.getState();

beforeEach(() => {
  useProjectionStore.setState(initialProjection, true);
});

function liveSong(): void {
  const song = {
    id: 7,
    title: "Amazing Grace",
    number: null,
    authors: null,
    copyright: null,
    ccliNumber: null,
    notes: null,
    sections: parseLyrics("[Verse 1]\none\n\ntwo", "en").sections,
    order: [],
    themeId: null,
    sourceFolder: null,
    file: null,
    updatedAt: 1,
  };
  const projection = useProjectionStore.getState();
  projection.beginScene();
  projection.setBase({
    kind: "song",
    songId: 7,
    song: resolveSong(song, DEFAULT_SONG_THEME, null),
    slideIndex: 2,
    detour: null,
    lyricsHidden: false,
    enterSeq: 0,
    theme: DEFAULT_SONG_THEME,
    sizeCqw: 4,
    backgroundVideo: null,
    language: "both",
  });
}

test("the shared video background the engine gave back goes to Chromium in place: same scene, same slide", () => {
  useEngineAssetsStore.getState().reset([5]);
  useProjectionStore.getState().setActiveBackground({ kind: "video", assetId: 5 });
  liveSong();
  const epoch = useProjectionStore.getState().sceneEpoch;
  expect(useProjectionStore.getState().stageBackgroundVideo).toMatchObject({ url: engineAssetUrl(5) });

  useEngineAssetsStore.getState().apply({ assetId: 5, engine: false });
  rearmLive(5);

  expect(useProjectionStore.getState().stageBackgroundVideo).toMatchObject({ url: assetUrl(5) });
  expect(useProjectionStore.getState().base).toMatchObject({ kind: "song", slideIndex: 2 });
  expect(useProjectionStore.getState().sceneEpoch).toBe(epoch);
});

test("another file, or a background already on the right url, is left alone", () => {
  useEngineAssetsStore.getState().reset([5, 6]);
  useProjectionStore.getState().setActiveBackground({ kind: "video", assetId: 5 });
  const before = useProjectionStore.getState().stageBackgroundVideo;

  useEngineAssetsStore.getState().apply({ assetId: 6, engine: false });
  rearmLive(6);
  expect(useProjectionStore.getState().stageBackgroundVideo).toBe(before);

  rearmLive(5);
  expect(useProjectionStore.getState().stageBackgroundVideo).toBe(before);
});
