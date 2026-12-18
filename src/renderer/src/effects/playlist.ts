import { useAudioStore } from "@renderer/stores/audio.store";
import { nextEnabledSong, usePlaylistStore, type LivePlaylist } from "@renderer/stores/playlist.store";
import { useProjectionStore } from "@renderer/stores/projection.store";
import { useSettingsStore } from "@renderer/stores/settings.store";
import { startPlaylistSong, stopPlaylist } from "@renderer/lib/actions/playlist";
import { goLiveWithNextScheduleAudio } from "@renderer/lib/actions/playback";
import { mediaTargetKey } from "@shared/types/projection";

/** The crossfade between two songs of a playlist (owner, 2026-12-18: «1-2 seconds»). */
export const PLAYLIST_CROSSFADE_MS = 1500;
const STEP_MS = 50;
/** Started this much before the end, for the status that says so arriving a little late. */
const LEAD_SECONDS = 0.25;

/**
 * What a live playlist does on its own (`stores/playlist.store.ts`): near a song's end the next ticked one comes in
 * under it and the two cross over in `PLAYLIST_CROSSFADE_MS`; past the last, `projection.audioEnd` decides — «Loop»
 * the first again, «Stop» silence, «Next» the schedule row after the one it was sent from (silence when it was sent
 * from Media). A song too short to cross, or one paused at its end, just hands over when it ends. Its song taken off
 * the speakers any other way (its ✕, STOP, CLEAR) ends the playlist.
 */
export function startPlaylistEffects(): () => void {
  let ramp: ReturnType<typeof setInterval> | null = null;
  /** The song whose end was already handled, or whose crossfade already started: a status repeats. */
  let handled: string | null = null;

  const audioEnd = () => useSettingsStore.getState().settings["projection.audioEnd"];

  /** The song after the one playing, or null when the playlist ends with it. */
  const following = (live: LivePlaylist): number | null =>
    nextEnabledSong(live.songs, live.index) ?? (audioEnd() === "loop" ? nextEnabledSong(live.songs, -1) : null);

  const finishFade = () => {
    if (ramp) clearInterval(ramp);
    ramp = null;
    const live = usePlaylistStore.getState().live;
    if (!live) return;
    useAudioStore.getState().setFades(new Map([[live.trackId, 1]]));
    if (live.fadingTrackId) {
      const out = live.fadingTrackId;
      usePlaylistStore.getState().patchLive({ fadingTrackId: null });
      useAudioStore.getState().removeTrack(out);
    }
  };

  const beginFade = () => {
    const start = Date.now();
    if (ramp) clearInterval(ramp);
    ramp = setInterval(() => {
      const live = usePlaylistStore.getState().live;
      if (!live?.fadingTrackId) return finishFade();
      const progress = Math.min(1, (Date.now() - start) / PLAYLIST_CROSSFADE_MS);
      useAudioStore.getState().setFades(
        new Map([
          [live.fadingTrackId, 1 - progress],
          [live.trackId, progress],
        ]),
      );
      if (progress >= 1) finishFade();
    }, STEP_MS);
  };

  const songEnded = (live: LivePlaylist) => {
    const next = following(live);
    if (next !== null) {
      startPlaylistSong(next);
      return;
    }
    const volume = useAudioStore.getState().tracks.find((track) => track.trackId === live.trackId)?.volume;
    stopPlaylist();
    if (audioEnd() === "next" && live.fromItemId !== undefined && volume !== undefined) {
      void goLiveWithNextScheduleAudio({ fromItemId: live.fromItemId, assetId: null, volume });
    }
  };

  const unsubscribeStatus = useProjectionStore.subscribe(
    (state) => state.mediaStatus,
    (statuses) => {
      const live = usePlaylistStore.getState().live;
      if (!live?.trackId) return;
      if (live.fadingTrackId && statuses[mediaTargetKey({ kind: "audio", trackId: live.fadingTrackId })]?.ended) finishFade();
      const status = statuses[mediaTargetKey({ kind: "audio", trackId: live.trackId })];
      if (!status || handled === live.trackId) return;
      if (status.ended) {
        handled = live.trackId;
        songEnded(live);
        return;
      }
      const remaining = status.durationSeconds - status.currentTimeSeconds;
      const crossable = status.durationSeconds * 1000 > 2 * PLAYLIST_CROSSFADE_MS;
      if (!status.paused && crossable && !live.fadingTrackId && remaining > 0 && remaining <= PLAYLIST_CROSSFADE_MS / 1000 + LEAD_SECONDS) {
        const next = following(live);
        // Nothing after it: it plays to its end, and `songEnded` ends the playlist.
        if (next === null) return;
        handled = live.trackId;
        startPlaylistSong(next, true);
        beginFade();
      }
    },
  );

  const unsubscribeTracks = useAudioStore.subscribe(
    (state) => state.tracks,
    (tracks) => {
      const live = usePlaylistStore.getState().live;
      if (!live?.trackId) return;
      const current = tracks.find((track) => track.trackId === live.trackId);
      if (!current) {
        // Its song was taken off another way: the playlist goes with it.
        if (ramp) clearInterval(ramp);
        ramp = null;
        usePlaylistStore.getState().setLive(null);
        if (live.fadingTrackId) useAudioStore.getState().removeTrack(live.fadingTrackId);
        return;
      }
      // Paused mid-crossfade: the one going out goes now, the one coming in waits at full level.
      if (current.paused && live.fadingTrackId) finishFade();
    },
  );

  return () => {
    if (ramp) clearInterval(ramp);
    unsubscribeStatus();
    unsubscribeTracks();
  };
}
