import { useEffect, useState } from "react";
import { Callout, MediaPanel } from "@renderer/components/ui";
import { MediaTrackRow } from "@renderer/components/shared/media-track-row";
import { PlaylistSongs } from "@renderer/components/shared/playlist-songs";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { clearPreview } from "@renderer/lib/actions/preview";
import { readPlaylistSongs } from "@renderer/lib/actions/playlist";
import { usePreviewStore } from "@renderer/stores/preview.store";
import type { MediaAsset } from "@shared/types/media";

/**
 * A folder previewed as a playlist (owner, 2026-12-18): its songs as they will play, each with its tick. Untick the
 * ones to skip, then GO LIVE. The folder is read again when it goes live, so a file added meanwhile plays too.
 */
export function PlaylistPreview({ folderPath, name }: { folderPath: string; name: string }) {
  const t = useT();
  const off = usePreviewStore((s) => s.playlistOff);
  const [songs, setSongs] = useState<MediaAsset[] | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let current = true;
    // Another folder previewed: every song ticked again (owner: «reset»).
    usePreviewStore.setState({ playlistOff: [] });
    setSongs(null);
    readPlaylistSongs(folderPath).then(
      (loaded) => {
        if (!current) return;
        setSongs(loaded);
        setMissing(false);
      },
      () => {
        if (current) setMissing(true);
      },
    );
    return () => {
      current = false;
    };
  }, [folderPath]);

  const count = songs?.length ?? 0;
  return (
    <MediaPanel className="w-full">
      <MediaTrackRow
        kind="audio"
        label={name}
        onDelete={clearPreview}
        readout={songs ? t("playlist.count", { count }) : undefined}
        readoutTone="muted"
      />
      <div className="px-1.5 pb-1.5" data-testid="playlist-preview">
        {missing ? (
          <Callout className="py-2" role="status" tone="warning">
            {t("playlist.folderMissing")}
          </Callout>
        ) : songs && count === 0 ? (
          <Callout className="py-2" role="status" tone="info">
            {t("playlist.empty")}
          </Callout>
        ) : songs ? (
          <PlaylistSongs
            current={null}
            onToggle={(index) => {
              const song = songs[index];
              if (song) usePreviewStore.getState().togglePlaylistSong(song.id);
            }}
            songs={songs.map((song) => ({ assetId: song.id, name: song.name, enabled: !off.includes(song.id) }))}
          />
        ) : null}
      </div>
    </MediaPanel>
  );
}
