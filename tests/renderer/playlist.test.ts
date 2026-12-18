/**
 * A folder played as a playlist (v1.0.27): the songs unticked are skipped, and the effect's crossfade, end and «Next»
 * rules read the next ticked song from here.
 */
import { expect, test } from "vitest";
import { nextEnabledSong, previousEnabledSong, type PlaylistSong } from "../../src/renderer/src/stores/playlist.store";
import { toAudioTrackPush } from "../../src/renderer/src/effects/projection-sync";
import type { LiveAudioTrack } from "../../src/renderer/src/stores/audio.store";

const song = (assetId: number, enabled = true): PlaylistSong => ({ assetId, name: `Song ${assetId}`, enabled });

test("the next and previous ticked songs, nothing past either end", () => {
  const songs = [song(1), song(2, false), song(3), song(4, false)];
  expect(nextEnabledSong(songs, -1)).toBe(0);
  expect(nextEnabledSong(songs, 0)).toBe(2);
  expect(nextEnabledSong(songs, 2)).toBeNull();
  expect(previousEnabledSong(songs, 2)).toBe(0);
  expect(previousEnabledSong(songs, 0)).toBeNull();
  expect(nextEnabledSong([song(1, false)], -1)).toBeNull();
});

const track = (patch: Partial<LiveAudioTrack>): LiveAudioTrack => ({
  trackId: "asset:1:1",
  source: "asset",
  assetId: 1,
  label: "Song 1",
  url: "worship://asset/1",
  epoch: 1,
  paused: false,
  startAtSeconds: 0,
  volume: 0.8,
  loop: false,
  ...patch,
});

test("a playlist's song never loops on its own, and its crossfade scales its level", () => {
  expect(toAudioTrackPush(track({}), false, true, 1).loop).toBe(true);
  expect(toAudioTrackPush(track({ playlist: true }), false, true, 1).loop).toBe(false);
  expect(toAudioTrackPush(track({ playlist: true, fade: 0.5 }), false, false, 1).volume).toBeCloseTo(
    toAudioTrackPush(track({ volume: 0.4 }), false, false, 1).volume,
  );
});
