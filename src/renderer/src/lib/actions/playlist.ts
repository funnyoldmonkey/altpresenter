import { api } from "@renderer/lib/api";
import { sortAssets } from "@renderer/lib/media-view";
import { useAudioStore, nextAssetTrack } from "@renderer/stores/audio.store";
import { playableAssetUrl } from "@renderer/stores/engine-assets.store";
import { nextEnabledSong, previousEnabledSong, usePlaylistStore, type LivePlaylist, type PlaylistSong } from "@renderer/stores/playlist.store";
import { defaultMediaVolume, useSettingsStore } from "@renderer/stores/settings.store";
import type { MediaAsset } from "@shared/types/media";

/** A folder's name, whichever separator the system writes. */
export function playlistName(folderPath: string): string {
  return folderPath.split(/[\\/]/).filter(Boolean).pop() ?? folderPath;
}

/** The audio files directly inside `folderPath` — never its subfolders' — in the Audio tab's own order, so what the
 *  operator sees is what plays (owner, 2026-12-18). Read every time: files added during the week are in. */
export async function readPlaylistSongs(folderPath: string): Promise<MediaAsset[]> {
  const assets = await api.library.listFolder("audio", folderPath);
  const order = useSettingsStore.getState().settings["library.sort"].audio;
  return sortAssets(
    assets.filter((asset) => asset.kind === "audio"),
    order,
    "file",
    "en",
  );
}

/** Puts `songs[index]` on the speakers. `crossfade`: it comes in under the one playing, which `effects/playlist.ts`
 *  fades out; otherwise the one playing stops first. */
export function startPlaylistSong(index: number, crossfade = false, startVolume?: number): boolean {
  const live = usePlaylistStore.getState().live;
  const song = live?.songs[index];
  if (!live || !song) return false;
  const audio = useAudioStore.getState();
  const playing = audio.tracks.find((track) => track.trackId === live.trackId);
  const volume = startVolume ?? playing?.volume ?? defaultMediaVolume();
  const { trackId, epoch } = nextAssetTrack(song.assetId);
  // The playlist names its new track before the old one goes: the effect reads a track that is not the playlist's
  // current one disappearing as the operator stopping it.
  const fading = crossfade && playing ? playing.trackId : null;
  if (live.fadingTrackId && live.fadingTrackId !== fading) audio.removeTrack(live.fadingTrackId);
  usePlaylistStore.getState().patchLive({ index, trackId, fadingTrackId: fading });
  audio.addTrack({
    trackId,
    source: "asset",
    assetId: song.assetId,
    label: song.name,
    url: playableAssetUrl(song.assetId),
    epoch,
    paused: false,
    startAtSeconds: 0,
    volume,
    loop: false,
    playlist: true,
    ...(crossfade ? { fade: 0 } : {}),
    ...(live.fromItemId !== undefined ? { fromItemId: live.fromItemId } : {}),
  });
  if (!fading && playing) useAudioStore.getState().removeTrack(playing.trackId);
  return true;
}

/**
 * GO LIVE on a folder as a playlist: every ticked song in turn from the first (`off`: the ones the operator unticked
 * in PREVIEW). The same folder already playing goes on (or resumes, paused), as one audio file sent twice does.
 * Says whether anything sounds.
 */
export async function goLiveWithPlaylist(
  folderPath: string,
  off: readonly number[] = [],
  fromItemId?: number,
  volume?: number,
): Promise<boolean> {
  const current = usePlaylistStore.getState().live;
  if (current && current.folderPath === folderPath) {
    const track = useAudioStore.getState().tracks.find((candidate) => candidate.trackId === current.trackId);
    if (track?.paused) useAudioStore.getState().setPaused(track.trackId, false);
    return true;
  }
  let assets: MediaAsset[];
  try {
    assets = await readPlaylistSongs(folderPath);
  } catch {
    return false;
  }
  const songs: PlaylistSong[] = assets.map((asset) => ({ assetId: asset.id, name: asset.name, enabled: !off.includes(asset.id) }));
  const first = nextEnabledSong(songs, -1);
  if (first === null) return false;
  stopPlaylist();
  const live: LivePlaylist = {
    folderPath,
    name: playlistName(folderPath),
    songs,
    index: first,
    trackId: "",
    fadingTrackId: null,
    ...(fromItemId !== undefined ? { fromItemId } : {}),
  };
  usePlaylistStore.getState().setLive(live);
  // `volume`: the level of what played before it (a «Next» chain), where the first song starts.
  return startPlaylistSong(first, false, volume);
}

/** Takes the playlist off the speakers: its song, and the one fading out. */
export function stopPlaylist(): void {
  const live = usePlaylistStore.getState().live;
  if (!live) return;
  usePlaylistStore.getState().setLive(null);
  const audio = useAudioStore.getState();
  if (live.fadingTrackId) audio.removeTrack(live.fadingTrackId);
  if (live.trackId) audio.removeTrack(live.trackId);
}

/** LIVE's ⏮ / ⏭: the ticked song before or after, at once (no crossfade: the operator asked for it now). */
export function stepPlaylist(direction: 1 | -1): void {
  const live = usePlaylistStore.getState().live;
  if (!live) return;
  const target = direction === 1 ? nextEnabledSong(live.songs, live.index) : previousEnabledSong(live.songs, live.index);
  if (target !== null) startPlaylistSong(target);
}

/** A song of LIVE's list clicked: it plays now, ticked if it was not. */
export function jumpPlaylist(index: number): void {
  const live = usePlaylistStore.getState().live;
  if (!live?.songs[index]) return;
  if (!live.songs[index].enabled) togglePlaylistSong(index);
  startPlaylistSong(index);
}

/** A song's tick in LIVE: an unticked one is skipped when its turn comes; the one playing plays on. */
export function togglePlaylistSong(index: number): void {
  const live = usePlaylistStore.getState().live;
  if (!live?.songs[index]) return;
  usePlaylistStore.getState().patchLive({
    songs: live.songs.map((song, at) => (at === index ? { ...song, enabled: !song.enabled } : song)),
  });
}
