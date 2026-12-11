import { useEffect, useMemo, useState } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Badge, Icon, Input, Segmented, type IconName } from "@renderer/components/ui";
import { normalizeForSearch } from "@renderer/lib/utils";
import type { AssetKind } from "@shared/constants";
import type { RemoteMediaRow } from "@shared/types/remote";
import { rpc, thumbUrl } from "../client";
import { PickRow, TabSection, type RemoteContext } from "../RemoteApp";

const KINDS: { kind: AssetKind; icon: IconName }[] = [
  { kind: "video", icon: "video" },
  { kind: "image", icon: "image" },
  { kind: "audio", icon: "audio" },
  { kind: "ppt", icon: "ppt" },
];

/** Videos, Images, Audio and Presentations, from the library or a linked folder, like the PC's Media tab. */
export function MediaTab({ context }: { context: RemoteContext }) {
  const t = useT();
  const [kind, setKind] = useState<AssetKind>("video");
  const [folders, setFolders] = useState<string[]>([]);
  const [folder, setFolder] = useState<string | null>(null);
  const [rows, setRows] = useState<RemoteMediaRow[] | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let alive = true;
    setFolder(null);
    void rpc<string[]>({ op: "media.folders", kind })
      .then((list) => {
        if (alive) setFolders(list);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [kind]);

  useEffect(() => {
    let alive = true;
    setRows(null);
    void rpc<RemoteMediaRow[]>({ op: "media.list", kind, folder })
      .then((list) => {
        if (alive) setRows(list);
      })
      .catch(() => {
        if (alive) setRows([]);
      });
    return () => {
      alive = false;
    };
  }, [kind, folder]);

  const shown = useMemo(() => {
    const needle = normalizeForSearch(query.trim());
    return needle && rows ? rows.filter((row) => normalizeForSearch(row.name).includes(needle)) : (rows ?? []);
  }, [query, rows]);

  const live = context.state.live;
  const liveAsset = live.kind === "video" || live.kind === "image" || live.kind === "deck" ? live.assetId : null;
  const picked = context.ready?.target.kind === "asset" ? context.ready.target.assetId : null;

  return (
    <TabSection>
      <Segmented
        className="w-full"
        label={t("remote.mediaKind")}
        onChange={(next) => {
          setKind(next);
          setQuery("");
        }}
        options={KINDS.map(({ icon, kind: value }) => ({ icon, label: t(`remote.kinds.${value}`), value }))}
        size="sm"
        value={kind}
      />
      {folders.length > 0 ? (
        <select
          aria-label={t("remote.source")}
          className="focus-ring h-12 rounded-md border border-border bg-surface px-3 text-base text-foreground"
          onChange={(e) => setFolder(e.target.value === "" ? null : e.target.value)}
          value={folder ?? ""}
        >
          <option value="">{t("remote.library")}</option>
          {folders.map((path) => (
            <option key={path} value={path}>
              {path.split(/[\\/]/).filter(Boolean).pop() ?? path}
            </option>
          ))}
        </select>
      ) : null}
      <Input
        aria-label={t("remote.searchMedia")}
        className="h-12 text-base"
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("remote.searchMedia")}
        type="search"
        value={query}
      />
      {rows === null ? <p className="text-sm text-muted-foreground">{t("remote.loading")}</p> : null}
      {rows !== null && shown.length === 0 ? <p className="text-sm text-muted-foreground">{t("remote.noMedia")}</p> : null}
      <div className="flex flex-col gap-1">
        {shown.map((row) => (
          <PickRow
            key={row.id}
            leading={
              row.hasThumb && !row.missing ? (
                <img alt="" className="aspect-video h-10 rounded-sm bg-black object-cover" loading="lazy" src={thumbUrl(row.id)} />
              ) : (
                <span className="flex aspect-video h-10 items-center justify-center rounded-sm bg-muted text-muted-foreground">
                  <Icon name={KINDS.find((k) => k.kind === kind)?.icon ?? "file"} />
                </span>
              )
            }
            live={liveAsset === row.id}
            onPick={() => context.pick({ label: row.name, target: { kind: "asset", assetId: row.id, assetKind: kind } })}
            picked={picked === row.id}
            testId="remote-media-row"
          >
            <span className="flex items-center gap-2">
              <span className="truncate">{row.name}</span>
              {row.missing ? <Badge variant="danger">{t("library.missing")}</Badge> : null}
            </span>
          </PickRow>
        ))}
      </div>
    </TabSection>
  );
}
