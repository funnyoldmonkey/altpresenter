import { useEffect, useMemo, useState } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Input } from "@renderer/components/ui";
import { normalizeForSearch } from "@renderer/lib/utils";
import type { RemoteSongRow } from "@shared/types/remote";
import { rpc } from "../client";
import { PickRow, TabSection, type RemoteContext } from "../RemoteApp";

export function SongsTab({ context }: { context: RemoteContext }) {
  const t = useT();
  const [songs, setSongs] = useState<RemoteSongRow[] | null>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    let alive = true;
    void rpc<RemoteSongRow[]>({ op: "songs" })
      .then((list) => {
        if (alive) setSongs(list);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const shown = useMemo(() => {
    const needle = normalizeForSearch(query.trim());
    if (!songs || !needle) return songs ?? [];
    return songs.filter((song) => normalizeForSearch(`${song.number ?? ""} ${song.title} ${song.authors ?? ""}`).includes(needle));
  }, [query, songs]);
  const liveId = context.state.live.kind === "song" ? context.state.live.songId : null;
  const picked = context.ready?.target.kind === "song" ? context.ready.target.songId : null;
  return (
    <TabSection title={t("remote.tabs.songs")}>
      <Input
        aria-label={t("remote.searchSongs")}
        className="h-12 text-base"
        data-testid="remote-song-search"
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("remote.searchSongs")}
        type="search"
        value={query}
      />
      {songs === null ? <p className="text-sm text-muted-foreground">{t("remote.loading")}</p> : null}
      {songs !== null && shown.length === 0 ? <p className="text-sm text-muted-foreground">{t("remote.noSongs")}</p> : null}
      <div className="flex flex-col gap-1">
        {shown.map((song) => (
          <PickRow
            detail={song.authors}
            key={song.id}
            leading={song.number ? <span className="w-8 text-xs text-muted-foreground tabular-nums">{song.number}</span> : undefined}
            live={liveId === song.id}
            onPick={() => context.pick({ label: song.title, target: { kind: "song", songId: song.id } })}
            picked={picked === song.id}
            testId="remote-song-row"
          >
            {song.title}
          </PickRow>
        ))}
      </div>
    </TabSection>
  );
}
