import { useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Badge, Icon, ListRow } from "@renderer/components/ui";
import { SelectionCheckbox } from "@renderer/components/shared/select-delete-bar";
import { isPointerFocused } from "@renderer/lib/focus-modality";
import { useAudioStore } from "@renderer/stores/audio.store";
import { searchLocationLabel } from "@shared/folder-path";
import type { MediaAsset, MediaSubfolder } from "@shared/types/media";

type AudioListProps = {
  assets: readonly MediaAsset[];
  folders?: readonly MediaSubfolder[] | undefined;
  label: string;
  onOpenFolder?: ((folderPath: string) => void) | undefined;
  onPreview: (asset: MediaAsset) => void;
  onGoLive: (asset: MediaAsset) => void;
  onDragStart: (event: DragEvent<HTMLLIElement>, asset: MediaAsset) => void;
  onToggleKey?: ((key: string) => void) | undefined;
  rootFolder?: string | null | undefined;
  selectMode?: boolean | undefined;
  selectedId: number | null;
  selectedKeys?: ReadonlySet<string> | undefined;
};

/**
 * Media › Audio as rows instead of tiles (owner, 2026-12-11): an audio file has
 * no picture, so a tile was a note icon over a name cut at 112 px, and a row
 * shows the whole name across the panel. Same `ListRow` as the Songs tab, the
 * same on-air rail on what is sounding live, and the grid's keyboard contract:
 * reached with Tab, ↑/↓/Home/End walk the rows; on a row the mouse clicked the
 * arrows stay the operator's shortcuts (↑/↓ move PREVIEW, ←/→ move LIVE).
 */
export function AudioList({
  assets,
  folders = [],
  label,
  onDragStart,
  onGoLive,
  onOpenFolder,
  onPreview,
  onToggleKey,
  rootFolder = null,
  selectMode = false,
  selectedId,
  selectedKeys,
}: AudioListProps) {
  const t = useT();
  // A string, so the list re-renders when the set of live files changes — not on every volume or position tick.
  const liveKey = useAudioStore((s) =>
    s.tracks
      .map((track) => track.assetId)
      .filter((id): id is number => id !== null)
      .join(","),
  );
  const liveIds = new Set(liveKey ? liveKey.split(",").map(Number) : []);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const totalCount = folders.length + assets.length;
  const rover = Math.min(focusedIndex, Math.max(0, totalCount - 1));

  function focusRow(index: number): void {
    const next = Math.max(0, Math.min(totalCount - 1, index));
    setFocusedIndex(next);
    listRef.current?.querySelector<HTMLElement>(`[data-audio-index="${next}"]`)?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLUListElement>): void {
    if (totalCount === 0 || isPointerFocused(event.target)) return;
    const index = Number((event.target as HTMLElement).dataset["audioIndex"]);
    if (!Number.isInteger(index)) return;
    if (event.key === "Enter" || event.key === " ") {
      if (index < folders.length) {
        const folder = folders[index];
        if (folder) {
          event.preventDefault();
          if (selectMode) onToggleKey?.(`dir:${folder.path}`);
          else onOpenFolder?.(folder.path);
        }
        return;
      }
      const asset = assets[index - folders.length];
      if (asset) {
        event.preventDefault();
        if (selectMode) onToggleKey?.(`asset:${asset.id}`);
        else onPreview(asset);
      }
      return;
    }
    const moves: Record<string, number | undefined> = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: totalCount - 1,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    focusRow(next);
  }

  return (
    /* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions --
       Same delegation as `VirtualGrid`: the tab stop is the focused row, and the
       list catches the keys only because they bubble from it. */
    <ul aria-label={label} className="flex flex-col gap-0.5" onKeyDown={handleKeyDown} ref={listRef}>
      {folders.map((folder, index) => {
        const folderKey = `dir:${folder.path}`;
        const folderChecked = selectMode && (selectedKeys?.has(folderKey) ?? false);
        const folderLocation = rootFolder ? searchLocationLabel(rootFolder, folder.path) : "";
        return (
          <ListRow
            className="focus-ring-inset [contain-intrinsic-size:auto_2rem] [content-visibility:auto]"
            data-audio-index={index}
            data-testid="media-folder-row"
            detail={folderLocation ? `${folderLocation} · ${folder.path}` : folder.path}
            key={folder.path}
            leading={
              selectMode ? (
                <span className="flex items-center gap-1.5">
                  <SelectionCheckbox checked={folderChecked} />
                  <Icon className="text-accent-ink" name="folder" />
                </span>
              ) : (
                <Icon className="text-accent-ink" name="folder" />
              )
            }
            onClick={() => (selectMode ? onToggleKey?.(folderKey) : onOpenFolder?.(folder.path))}
            onFocus={() => setFocusedIndex(index)}
            selected={folderChecked}
            tabIndex={index === rover ? 0 : -1}
            trailing={
              <span className="flex shrink-0 items-center gap-1.5">
                {folderLocation ? (
                  <span
                    className="flex max-w-44 items-center gap-1 text-2xs text-subtle"
                    data-testid="media-row-location"
                    title={folderLocation}
                  >
                    <Icon className="size-3 shrink-0 opacity-75" name="folder" />
                    <span className="truncate">{folderLocation}</span>
                  </span>
                ) : null}
                {selectMode ? null : <Icon className="size-4 text-muted-foreground" name="chevronRight" />}
              </span>
            }
          >
            {folder.name}
          </ListRow>
        );
      })}
      {assets.map((asset, assetIndex) => {
        const index = folders.length + assetIndex;
        const missing = asset.missingSince !== null;
        const assetKey = `asset:${asset.id}`;
        const assetChecked = selectMode && (selectedKeys?.has(assetKey) ?? false);
        const assetLocation = rootFolder ? searchLocationLabel(rootFolder, asset.path) : "";
        return (
          <ListRow
            active={!selectMode && liveIds.has(asset.id)}
            // Every row stays in the list (search, keyboard, a11y), but one off screen is not laid out or painted,
            // like the Songs tab's: a linked folder of a few thousand files stays as quick as the grid was.
            className="focus-ring-inset [contain-intrinsic-size:auto_2rem] [content-visibility:auto]"
            data-audio-index={index}
            data-on-air={liveIds.has(asset.id) || undefined}
            data-testid="audio-row"
            detail={assetLocation ? `${assetLocation} · ${asset.path}` : asset.path}
            draggable={!selectMode}
            key={asset.id}
            leading={
              selectMode ? (
                <span className="flex items-center gap-1.5">
                  <SelectionCheckbox checked={assetChecked} />
                  <Icon className="text-subtle" name="audio" />
                </span>
              ) : (
                <Icon className="text-subtle" name="audio" />
              )
            }
            onClick={() => (selectMode ? onToggleKey?.(assetKey) : onPreview(asset))}
            onDoubleClick={selectMode ? undefined : () => onGoLive(asset)}
            onDragStart={selectMode ? undefined : (e) => onDragStart(e, asset)}
            onFocus={() => setFocusedIndex(index)}
            selected={selectMode ? assetChecked : selectedId === asset.id}
            // Roving tab stop: one Tab enters the list, the arrows walk it.
            tabIndex={index === rover ? 0 : -1}
            trailing={
              assetLocation || missing ? (
                <span className="flex shrink-0 items-center gap-1.5">
                  {assetLocation ? (
                    <span
                      className="flex max-w-44 items-center gap-1 text-2xs text-subtle"
                      data-testid="media-row-location"
                      title={assetLocation}
                    >
                      <Icon className="size-3 shrink-0 opacity-75" name="folder" />
                      <span className="truncate">{assetLocation}</span>
                    </span>
                  ) : null}
                  {missing ? <Badge variant="danger">{t("library.missing")}</Badge> : null}
                </span>
              ) : undefined
            }
          >
            {asset.name}
          </ListRow>
        );
      })}
    </ul>
  );
}
