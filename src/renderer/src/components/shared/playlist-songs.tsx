import { Icon, ListRow } from "@renderer/components/ui";
import { SelectionCheckbox } from "@renderer/components/shared/select-delete-bar";
import { useT } from "@renderer/lib/i18n/i18n-provider";

type Song = { assetId: number; name: string; enabled: boolean };

/**
 * A playlist's songs (owner, 2026-12-18), in PREVIEW and in LIVE: each with its tick — an unticked one is skipped when
 * its turn comes — and, in LIVE, the one sounding marked and a double-click to play another now.
 */
export function PlaylistSongs({
  current,
  onPlay,
  onToggle,
  songs,
}: {
  current: number | null;
  onPlay?: ((index: number) => void) | undefined;
  onToggle: (index: number) => void;
  songs: readonly Song[];
}) {
  const t = useT();
  return (
    <ul aria-label={t("playlist.songs")} className="flex flex-col gap-0.5" data-testid="playlist-songs">
      {songs.map((song, index) => (
        <ListRow
          active={index === current}
          className="py-1"
          data-current={index === current}
          data-enabled={song.enabled}
          data-playlist-song={song.name}
          index={index + 1}
          key={`${song.assetId}-${index}`}
          leading={
            <button
              aria-checked={song.enabled}
              aria-label={t("playlist.include", { name: song.name })}
              className="focus-ring rounded-sm"
              onClick={(event) => {
                event.stopPropagation();
                onToggle(index);
              }}
              role="checkbox"
              type="button"
            >
              <SelectionCheckbox checked={song.enabled} />
            </button>
          }
          onDoubleClick={onPlay ? () => onPlay(index) : undefined}
          // Sound is never on the projector: no on-air rail, the pulsing note the schedule uses instead.
          rail={false}
          trailing={
            index === current ? <Icon className="size-3.5 text-badge-audio-ink motion-safe:animate-pulse" name="audio" /> : undefined
          }
        >
          <span className={song.enabled ? undefined : "text-subtle line-through"}>{song.name}</span>
        </ListRow>
      ))}
    </ul>
  );
}
