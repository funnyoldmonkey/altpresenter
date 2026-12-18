import { create } from "zustand";

/** One song of a live playlist: a file of its folder, ticked or not. */
export type PlaylistSong = { assetId: number; name: string; enabled: boolean };

/**
 * The playlist on the speakers (owner, 2026-12-18): a folder of Media › Audio, its songs played one after another with
 * a short crossfade. Each song is an ordinary live audio track (`audio.store.ts`, marked `playlist`), so the projector,
 * the engine and the LIVE strips know nothing new; what plays next, and when, is decided here and in
 * `effects/playlist.ts`. One playlist at a time: sending another replaces it.
 */
export type LivePlaylist = {
  folderPath: string;
  name: string;
  songs: PlaylistSong[];
  /** The song sounding — during a crossfade, the one coming in. */
  index: number;
  trackId: string;
  /** The song going out during a crossfade. */
  fadingTrackId: string | null;
  /** The schedule row it was sent from: «Next» at its end goes to the row after it. */
  fromItemId?: number;
};

type PlaylistStoreState = {
  live: LivePlaylist | null;
  setLive: (live: LivePlaylist | null) => void;
  patchLive: (patch: Partial<LivePlaylist>) => void;
};

export const usePlaylistStore = create<PlaylistStoreState>((set) => ({
  live: null,
  setLive: (live) => set({ live }),
  patchLive: (patch) => set((state) => (state.live ? { live: { ...state.live, ...patch } } : state)),
}));

/** The next ticked song after `from`, or null past the last. */
export function nextEnabledSong(songs: readonly PlaylistSong[], from: number): number | null {
  for (let index = from + 1; index < songs.length; index += 1) if (songs[index]?.enabled) return index;
  return null;
}

/** The first ticked song before `from`, going back, or null. */
export function previousEnabledSong(songs: readonly PlaylistSong[], from: number): number | null {
  for (let index = from - 1; index >= 0; index -= 1) if (songs[index]?.enabled) return index;
  return null;
}
