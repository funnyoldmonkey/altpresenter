import { useEffect, useMemo, useState } from "react";
import { Callout, Caption, EmptyState, Icon, IconButton, LinearLoader, Select, ThumbTile, type IconName, type SelectOption } from "@renderer/components/ui";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { api } from "@renderer/lib/api";
import { ASSET_KINDS, type AssetKind } from "@shared/constants";
import type { CanvaFile, CanvaFolderListing } from "@shared/types/canva";
import type { SettingsMap } from "@shared/types/settings";

const KIND_ICONS: Record<AssetKind, IconName> = { image: "image", video: "video", audio: "audio", ppt: "ppt" };

function folderName(folder: string): string {
  return folder.split(/[\\/]/).filter(Boolean).pop() ?? folder;
}

/**
 * The Canva window's files (owner, 2026-12-17): the folders connected to AltPresenter (Media's, by kind) or any other
 * one, switched at any time, browsed one level at a time. A file is dragged out of here into Canva as a real file drag
 * (`canva:startDrag`), so Canva uploads it as it would from Explorer.
 */
export function CanvaFilePanel({ refreshKey, settings, width }: { refreshKey: number; settings: SettingsMap; width: number }) {
  const t = useT();
  const [root, setRoot] = useState<string | null>(() => {
    const saved = settings["canva.panelFolder"];
    if (saved) return saved;
    for (const kind of ASSET_KINDS) {
      const first = settings["library.linkedFolders"][kind][0];
      if (first) return first;
    }
    return null;
  });
  const [current, setCurrent] = useState<string | null>(root);
  const [listing, setListing] = useState<CanvaFolderListing | null>(null);
  const [missing, setMissing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [others, setOthers] = useState<string[]>(() => {
    const saved = settings["canva.panelFolder"];
    const linked = Object.values(settings["library.linkedFolders"]).flat();
    return saved && !linked.includes(saved) ? [saved] : [];
  });

  useEffect(() => {
    if (!current) return;
    let live = true;
    setLoading(true);
    api.canva
      .listFolder(current)
      .then((next) => {
        if (!live) return;
        setListing(next);
        setMissing(false);
      })
      .catch(() => {
        if (!live) return;
        setListing(null);
        setMissing(true);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [current, refreshKey]);

  const options = useMemo(() => {
    const seen = new Set<string>();
    const list: SelectOption[] = [];
    for (const kind of ASSET_KINDS) {
      for (const folder of settings["library.linkedFolders"][kind]) {
        if (seen.has(folder)) continue;
        seen.add(folder);
        list.push({ value: folder, label: folderName(folder), description: folder, group: t(`canva.kinds.${kind}`) });
      }
    }
    for (const folder of others) {
      if (seen.has(folder)) continue;
      seen.add(folder);
      list.push({ value: folder, label: folderName(folder), description: folder, group: t("canva.otherGroup") });
    }
    return list;
  }, [others, settings, t]);

  function choose(folder: string): void {
    setRoot(folder);
    setCurrent(folder);
    void api.settings.set({ "canva.panelFolder": folder }).catch(() => undefined);
  }

  async function chooseOther(): Promise<void> {
    const picked = await api.files.pickFolder(current ?? undefined).catch(() => null);
    if (!picked) return;
    if (!options.some((option) => option.value === picked)) setOthers((previous) => [...previous, picked]);
    choose(picked);
  }

  const atRoot = current === null || root === null || current === root;
  const files = listing?.files ?? [];
  const folders = listing?.folders ?? [];

  return (
    <aside
      aria-label={t("canva.folder")}
      className="flex shrink-0 flex-col border-r border-border bg-surface"
      data-testid="canva-files"
      style={{ width }}
    >
      <div className="flex flex-col gap-1.5 border-b border-border p-1.5">
        <Select
          action={{ label: t("canva.otherFolder"), onSelect: () => void chooseOther() }}
          aria-label={t("canva.folder")}
          data-testid="canva-folder-select"
          onChange={(value) => choose(value)}
          options={options}
          placeholder={t("canva.otherFolder")}
          size="sm"
          value={root ?? ""}
        />
        {current && !atRoot ? (
          <div className="flex min-w-0 items-center gap-1">
            <IconButton
              aria-label={t("canva.up")}
              data-testid="canva-folder-up"
              onClick={() => setCurrent(listing?.parent ?? root)}
              size="xs"
              title={t("canva.up")}
              variant="ghost"
            >
              <Icon name="arrowLeft" />
            </IconButton>
            <Caption className="min-w-0 truncate">{folderName(current)}</Caption>
          </div>
        ) : null}
      </div>
      {loading ? <LinearLoader /> : null}
      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {root === null ? (
          <EmptyState description={t("canva.noFolder")} icon="folder" title={t("canva.folder")} />
        ) : missing ? (
          <Callout role="status" tone="warning">
            {t("canva.folderMissing")}
          </Callout>
        ) : (
          <>
            {folders.length > 0 ? (
              <ul className="mb-1.5 flex flex-col gap-0.5">
                {folders.map((folder) => (
                  <li key={folder.path}>
                    <button
                      className="focus-ring flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                      data-testid="canva-subfolder"
                      onClick={() => setCurrent(folder.path)}
                      type="button"
                    >
                      <Icon className="text-muted-foreground" name="folder" />
                      <span className="truncate">{folder.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {files.length > 0 ? (
              <>
                <Caption className="mb-1.5 block px-0.5">{t("canva.dragHint")}</Caption>
                <ul className="grid grid-cols-2 gap-1.5">
                  {files.map((file) => (
                    <CanvaFileTile file={file} key={file.path} />
                  ))}
                </ul>
              </>
            ) : folders.length === 0 && listing ? (
              <EmptyState description={t("canva.empty")} icon="folderOpen" title={listing.name} />
            ) : null}
          </>
        )}
      </div>
    </aside>
  );
}

function CanvaFileTile({ file }: { file: CanvaFile }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void api.canva
      .thumbnail(file.path)
      .then((url) => {
        if (live) setSrc(url);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [file.path]);
  return (
    <li className="min-w-0" data-canva-file={file.name}>
      <ThumbTile
        draggable
        icon={KIND_ICONS[file.kind]}
        label={file.name}
        onDragStart={(event) => {
          // The OS's drag, not the page's: that is what Canva takes as a file from the computer.
          event.preventDefault();
          void api.canva.startDrag([file.path]);
        }}
        src={src}
        testId="canva-file"
        title={file.name}
      />
    </li>
  );
}
