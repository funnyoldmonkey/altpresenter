import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useI18n, type MessageKey } from "@renderer/lib/i18n/i18n-provider";
import {
  Button,
  EmptyState,
  Icon,
  IconButton,
  LoadingState,
  Tooltip,
  VirtualGrid,
  thumbTileHeight,
} from "@renderer/components/ui";
import { PanelBody, PanelFooter } from "@renderer/components/shared/panel";
import { ConfirmModal } from "@renderer/components/shared/modal";
import { folderAssetsKey, useLibraryStore } from "@renderer/stores/library.store";
import { useProgramStore } from "@renderer/stores/program.store";
import { useSettingsStore } from "@renderer/stores/settings.store";
import { useDeckStore } from "@renderer/stores/deck.store";
import { api } from "@renderer/lib/api";
import { setMediaAssetDrag, sortPathsByKind } from "@renderer/lib/dnd";
import { toast } from "@renderer/lib/toast";
import { applySavedDeckToApp, previewAsset, previewPlaylist } from "@renderer/lib/actions/preview";
import { usePreviewStore } from "@renderer/stores/preview.store";
import { useUiStore } from "@renderer/stores/ui.store";
import { goLive } from "@renderer/lib/actions/playback";
import { purgeDeletedMediaAssets } from "@renderer/lib/actions/remove-asset";
import { relocateFolder } from "@renderer/lib/actions/relocate-asset";
import {
  addLinkedFolder,
  openLinkedFolder,
  removeLinkedFolder,
  selectMediaSourceView,
  setMediaSortOrder,
} from "@renderer/lib/actions/library-folders";
import { useDebouncedCallback } from "@renderer/lib/hooks/use-debounced-callback";
import { isSameDir, isSameOrSubfolder, parentFolderOf, relativeSubfolderLabel, searchLocationLabel } from "@shared/folder-path";
import { filterAssetsByName, folderName, sortAssets } from "@renderer/lib/media-view";
import { normalizeForSearch } from "@renderer/lib/utils";
import { AssetTile } from "./asset-tile";
import { AudioList } from "./audio-list";
import { FolderTile } from "./folder-tile";
import { FolderRefreshButton, LibraryFilterBar } from "@renderer/components/shared/library-filter-bar";
import { SelectDeleteFooter, SimpleDeleteConfirm } from "@renderer/components/shared/select-delete-bar";
import { PanelProgressRow } from "./panel-progress-row";
import { PrewarmConfirmModal } from "./prewarm-confirm-modal";
import { PREWARM_VISIBLE_MAX, type AssetKind } from "@shared/constants";
import type { DeckStatusSummary } from "@shared/types/deck";
import { MEDIA_SORT_ORDERS, type MediaAsset, type MediaSortOrder, type MediaSubfolder } from "@shared/types/media";

/** Explicit, because a message key can never be built from a runtime value —
 *  see the note on `MessageKey` in `i18n-provider.tsx`. */
const SORT_LABEL_KEY: Record<MediaSortOrder, MessageKey> = {
  "name-asc": "resources.sortOrders.name-asc",
  "name-desc": "resources.sortOrders.name-desc",
  "date-desc": "resources.sortOrders.date-desc",
  "date-asc": "resources.sortOrders.date-asc",
  "size-desc": "resources.sortOrders.size-desc",
  "size-asc": "resources.sortOrders.size-asc",
};

/** Rough estimate for the "this can take about N minutes" warning: a flat,
 *  slightly conservative per-deck figure. Reading a real deck took 0.2–0.5 s on
 *  the three systems (2026-11-03); the 8 s this was before was the old conversion's. */
const PREWARM_FALLBACK_SECONDS_PER_DECK = 1;

/** Grid geometry, in px, handed to `VirtualGrid` — it has to compute the
 *  column count itself, so these can't stay as Tailwind classes. They are the
 *  exact equivalent of the `repeat(auto-fill, minmax(7rem, 1fr))` + `gap-1.5`
 *  this grid used before it was virtualized. */
const TILE_MIN_WIDTH_PX = 112;
const TILE_GAP_PX = 6;

/** How long to wait before re-reading `deck:statuses` after decks finish
 *  converting. A background batch reports one deck at a time; refetching per
 *  deck would be hundreds of queries for a progress number nobody reads that
 *  precisely. */
const STATUS_REFETCH_DEBOUNCE_MS = 500;

/** Stable fallback for "this folder view hasn't loaded yet" — a fresh `[]`
 *  literal on every render would make effects keyed off `assets` (the visible
 *  prewarm below) re-fire on every render instead of only when the list
 *  actually changes. */
const EMPTY_ASSETS: MediaAsset[] = [];
const EMPTY_SUBFOLDERS: MediaSubfolder[] = [];

type MediaGridEntry =
  | { entryKind: "folder"; folder: MediaSubfolder }
  | { entryKind: "asset"; asset: MediaAsset };

/**
 * The library for one kind of asset, as a thumbnail grid. Click previews,
 * double-click goes live, drag adds to the schedule — an asset never has to be
 * in the schedule to be shown, which is what EasyWorship's resource area does.
 *
 * Two sources feed the grid: the added-to-library list ("recent"), or one of
 * this kind's linked folders, browsed live from disk (the source dropdown in `LibraryFilterBar`).
 */
export function MediaBrowser({ active, kind }: { active: boolean; kind: AssetKind }) {
  const { locale, t } = useI18n();
  const recentAssets = useLibraryStore((s) => s.byKind[kind]);
  const selectedId = useLibraryStore((s) => s.selectedId);
  // The folder open here, previewed as a playlist (owner, 2026-12-18): «Add to schedule» then adds the playlist.
  const previewTarget = usePreviewStore((s) => s.target);
  const refresh = useLibraryStore((s) => s.refresh);
  const addFiles = useLibraryStore((s) => s.addFiles);
  const pendingRemovalIds = useLibraryStore((s) => s.pendingRemovalIds);
  const addItem = useProgramStore((s) => s.addItem);
  const activeView = useLibraryStore((s) => s.activeView[kind]);
  const refreshFolder = useLibraryStore((s) => s.refreshFolder);
  const forgetFolder = useLibraryStore((s) => s.forgetFolder);
  const folders = useSettingsStore((s) => s.settings["library.linkedFolders"][kind]);
  const [subfolderNav, setSubfolderNav] = useState<{ root: string; path: string } | null>(null);
  const sortOrder = useSettingsStore((s) => s.settings["library.sort"][kind]);
  /** Session-only, and one per tab because each `MediaBrowser` stays mounted
   *  once visited (see `ResourcePanel`). Deliberately not persisted, unlike
   *  the order: a filter restored at launch is a tab that looks empty for no
   *  reason anyone can see. */
  const [query, setQuery] = useState("");

  const isFolderView = activeView !== "recent";
  const currentFolder = isFolderView
    ? subfolderNav && isSameDir(subfolderNav.root, activeView)
      ? subfolderNav.path
      : activeView
    : null;
  const isInSubfolder = isFolderView && currentFolder !== null && !isSameDir(currentFolder, activeView);
  const currentFolderKey = currentFolder ? folderAssetsKey(kind, currentFolder) : null;
  const folderAssets = useLibraryStore((s) => (currentFolderKey ? s.folderAssets[currentFolderKey] : undefined));
  const folderSubfolders = useLibraryStore((s) => (currentFolderKey ? s.folderSubfolders[currentFolderKey] : undefined));
  // Only the Audio tab's folders play as a playlist: the open folder's own songs, never its subfolders'.
  const playlistFolder = kind === "audio" && isFolderView && currentFolder !== null ? currentFolder : null;
  const folderHasAudio = (folderAssets ?? []).some((asset) => asset.kind === "audio");
  const playlistPicked =
    playlistFolder !== null &&
    selectedId === null &&
    previewTarget?.kind === "playlist" &&
    isSameDir(previewTarget.folderPath, playlistFolder);

  const trimmedQuery = query.trim();
  const activeSearchKey =
    isFolderView && currentFolder && trimmedQuery !== "" ? `${kind}::${currentFolder}::${trimmedQuery}` : null;
  const [searchState, setSearchState] = useState<{
    key: string;
    assets: MediaAsset[];
    folders: MediaSubfolder[];
  } | null>(null);
  const [searchRefreshTick, setSearchRefreshTick] = useState(0);
  const searchSeqRef = useRef(0);
  const activeSearch = activeSearchKey && searchState?.key === activeSearchKey ? searchState : null;
  const isWaitingForSearch = activeSearchKey !== null && activeSearch === null;

  useEffect(() => {
    if (!activeSearchKey || !currentFolder || !trimmedQuery) {
      searchSeqRef.current += 1;
      setSearchState(null);
      return;
    }
    const seq = (searchSeqRef.current += 1);
    const timer = setTimeout(() => {
      void api.library
        .searchFolder(kind, currentFolder, trimmedQuery)
        .then((listing) => {
          if (searchSeqRef.current !== seq) return;
          setSearchState({ key: activeSearchKey, assets: listing.assets, folders: listing.folders });
        })
        .catch(() => {
          if (searchSeqRef.current !== seq) return;
          setSearchState({ key: activeSearchKey, assets: EMPTY_ASSETS, folders: EMPTY_SUBFOLDERS });
        });
    }, 200);
    return () => {
      clearTimeout(timer);
    };
  }, [activeSearchKey, currentFolder, kind, searchRefreshTick, trimmedQuery]);

  const visibleAssets = isFolderView
    ? activeSearch
      ? activeSearch.assets
      : (folderAssets ?? EMPTY_ASSETS)
    : recentAssets;
  const viewSubfolders = isFolderView
    ? activeSearch
      ? activeSearch.folders
      : (folderSubfolders ?? EMPTY_SUBFOLDERS)
    : EMPTY_SUBFOLDERS;
  // An asset the operator has just removed is gone from the grid immediately,
  // even though its delete has not been sent yet — the undo window in
  // `lib/actions/remove-asset.ts`. Filtering here rather than in the store
  // keeps `byKind`/`folderAssets` a faithful copy of what main holds, which is
  // what every refresh rewrites.
  const viewAssets = useMemo(
    () =>
      pendingRemovalIds.length === 0
        ? visibleAssets
        : visibleAssets.filter((asset) => !pendingRemovalIds.includes(asset.id)),
    [pendingRemovalIds, visibleAssets],
  );
  /** What is actually on screen: the whole view, filtered by the search box
   *  and in the order this tab was left in.
   *
   *  Kept apart from `viewAssets` because the deck statuses below are fetched
   *  for the WHOLE view. Keyed off this list instead, every keystroke in the
   *  search box would be another `deck:statuses` round-trip over a folder of a
   *  thousand presentations — for a map the tiles look up by id anyway, and
   *  which filtering cannot change a single entry of. */
  const subfolders = useMemo(() => {
    const filtered = activeSearch
      ? viewSubfolders
      : (() => {
          const needle = normalizeForSearch(trimmedQuery);
          return needle ? viewSubfolders.filter((folder) => normalizeForSearch(folder.name).includes(needle)) : viewSubfolders;
        })();
    const collator = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
    const sorted = [...filtered].sort((a, b) => collator.compare(a.name, b.name));
    return sortOrder === "name-desc" ? sorted.reverse() : sorted;
  }, [activeSearch, locale, sortOrder, trimmedQuery, viewSubfolders]);
  const assets = useMemo(
    () =>
      sortAssets(
        activeSearch ? viewAssets : filterAssetsByName(viewAssets, query),
        sortOrder,
        isFolderView ? "file" : "library",
        locale,
      ),
    [activeSearch, isFolderView, locale, query, sortOrder, viewAssets],
  );
  const gridEntries = useMemo<MediaGridEntry[]>(
    () => [
      ...subfolders.map((folder): MediaGridEntry => ({ entryKind: "folder", folder })),
      ...assets.map((asset): MediaGridEntry => ({ entryKind: "asset", asset })),
    ],
    [assets, subfolders],
  );
  // A new order, filter or view starts from its first file. The grid used to
  // keep its scroll offset, so an operator scrolled to the bottom of A → Z who
  // picked Z → A was shown "Himno 9 … Himno 1" — the tail of the new order,
  // which reads as an order that did nothing. Layout effect: the re-sorted
  // list is never painted at the old offset first.
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [activeView, currentFolder, query, sortOrder]);
  // "Empty" and "not read yet" are different answers and the grid used to
  // give the same one for both — a linked folder with 600 files showed "no
  // resources" for as long as the listing took, which on a share is seconds.
  const viewKey = isFolderView && currentFolder ? folderAssetsKey(kind, currentFolder) : kind;
  const status = useLibraryStore((s) => s.viewStatus[viewKey]);

  const imports = useLibraryStore((s) => s.imports);
  const prewarmBatch = useDeckStore((s) => s.prewarmBatch);
  const startBatchPrewarm = useDeckStore((s) => s.startBatchPrewarm);
  const cancelBatchPrewarm = useDeckStore((s) => s.cancelBatchPrewarm);
  /** `null` means "not asked yet" — distinct from "asked, and this asset has
   *  no deck". Without that distinction a tile can't tell a deck that still
   *  needs converting from one whose status simply hasn't come back, and it
   *  would have to pick one of the two to show wrongly. */
  const [deckStatuses, setDeckStatuses] = useState<Record<number, DeckStatusSummary> | null>(null);
  const [confirmPrewarmOpen, setConfirmPrewarmOpen] = useState(false);
  /** The folder awaiting an "are you sure" — `null` when none, so the path is
   *  both the target and the open flag (same shape as `RemoveAssetConfirm`). */
  const [confirmRemoveFolder, setConfirmRemoveFolder] = useState<string | null>(null);
  /** Index range currently mounted by the virtualized grid (`end` exclusive). */
  const [visibleRange, setVisibleRange] = useState({ start: 0, end: 0 });
  const dropZoneRef = useRef<HTMLDivElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const isDragOverRef = useRef(false);
  isDragOverRef.current = isDragOver;
  const [selectMode, setSelectMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [confirmBatchDeleteOpen, setConfirmBatchDeleteOpen] = useState(false);
  const [convertPptAsset, setConvertPptAsset] = useState<MediaAsset | null>(null);
  const pptSavedTick = useUiStore((s) => s.pptSavedTick);

  useEffect(() => {
    if (pptSavedTick > 0 && kind === "ppt" && activeSearchKey) {
      setSearchRefreshTick((n) => n + 1);
    }
  }, [activeSearchKey, kind, pptSavedTick]);

  const selectedAsset = useMemo(
    () => (selectedId !== null ? (viewAssets.find((a) => a.id === selectedId) ?? null) : null),
    [selectedId, viewAssets],
  );
  const selectedExt = selectedAsset
    ? selectedAsset.path.slice(selectedAsset.path.lastIndexOf(".")).toLowerCase()
    : "";
  const canEditSelectedDeck =
    kind === "ppt" &&
    selectedAsset !== null &&
    selectedAsset.missingSince === null &&
    (selectedExt === ".pptx" || selectedExt === ".ppt");

  useEffect(() => {
    setSelectMode(false);
    setSelectedKeys(new Set());
  }, [activeView, currentFolder]);

  useEffect(() => {
    if (!selectMode || confirmBatchDeleteOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectMode(false);
        setSelectedKeys(new Set());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmBatchDeleteOpen, selectMode]);

  function enterSelectMode() {
    const initial = new Set<string>();
    if (selectedId !== null && assets.some((a) => a.id === selectedId)) {
      initial.add(`asset:${selectedId}`);
    }
    setSelectedKeys(initial);
    setSelectMode(true);
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedKeys(new Set());
  }

  function toggleSelectedKey(key: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleAllVisible() {
    const allKeys = [
      ...subfolders.map((folder) => `dir:${folder.path}`),
      ...assets.map((asset) => `asset:${asset.id}`),
    ];
    setSelectedKeys((prev) =>
      prev.size === allKeys.length && allKeys.length > 0 ? new Set() : new Set(allKeys),
    );
  }

  async function confirmBatchDelete() {
    const assetIds: number[] = [];
    const folderPaths: string[] = [];
    for (const key of selectedKeys) {
      if (key.startsWith("asset:")) assetIds.push(Number(key.slice(6)));
      else if (key.startsWith("dir:")) folderPaths.push(key.slice(4));
    }
    const res = await api.library.trashItems(kind, assetIds, folderPaths, isFolderView);
    purgeDeletedMediaAssets(res.deletedAssetIds);
    for (const folderPath of res.deletedFolderPaths) {
      forgetFolder(kind, folderPath);
    }
    if (isFolderView && currentFolder) await refreshFolder(kind, currentFolder);
    else await refresh(kind);
    if (activeSearchKey) setSearchRefreshTick((n) => n + 1);
    exitSelectMode();
    if (res.failedCount > 0) {
      toast.danger("Some selected items could not be deleted.");
    }
  }

  // Skipped in folder view: `recentAssets` isn't on screen there, and this
  // effect ran on every mount regardless — one `library:list` per tab opened,
  // for a list nobody was looking at. Switching back to "recent" flips
  // `isFolderView` and fetches it then, which is the moment it matters.
  useEffect(() => {
    if (!isFolderView) void refresh(kind);
  }, [isFolderView, kind, refresh]);

  // Opening a folder reads it; its footer's refresh, and the window coming
  // back to the front, read it again (`FolderRefreshButton`).
  const refreshView = useCallback(() => {
    if (currentFolder && !isDragOverRef.current) void refreshFolder(kind, currentFolder);
  }, [currentFolder, kind, refreshFolder]);
  useEffect(() => {
    if (isFolderView && currentFolder) refreshView();
  }, [currentFolder, isFolderView, refreshView]);

  function openSubfolder(nextPath: string) {
    if (!isFolderView) return;
    setSubfolderNav({ root: activeView, path: nextPath });
    setQuery("");
  }

  function goBackFolder() {
    if (!isInSubfolder || !currentFolder) return;
    const parent = parentFolderOf(currentFolder);
    if (!parent || !isSameOrSubfolder(activeView, parent) || isSameDir(activeView, parent)) {
      setSubfolderNav(null);
    } else {
      setSubfolderNav({ root: activeView, path: parent });
    }
    setQuery("");
  }

  function goParentFolder() {
    setSubfolderNav(null);
    setQuery("");
  }

  // Identity-stable so `VirtualGrid`'s notification effect doesn't re-fire on
  // every render of this component.
  const handleVisibleRangeChange = useCallback((range: { start: number; end: number }) => {
    setVisibleRange((current) =>
      current.start === range.start && current.end === range.end ? current : range,
    );
  }, []);

  // Reads decks in the background for what the operator can actually see
  // right now — the grid reports its mounted range by row and this debounces
  // the scroll, because a fast scroll through 600 tiles must not read 600
  // decks nobody will look at.
  const setVisiblePrewarm = useDebouncedCallback((assetIds: number[]) => {
    void api.deck.prewarm(assetIds);
  }, 300);

  // `PREWARM_VISIBLE_MAX` stays as a backstop even now that the range is real:
  // a very tall window at a very small tile size could still mount more than
  // is worth reading at once.
  const visibleIdsKey = useMemo(
    () =>
      gridEntries
        .slice(visibleRange.start, visibleRange.end)
        .filter((entry): entry is Extract<MediaGridEntry, { entryKind: "asset" }> => entry.entryKind === "asset" && entry.asset.missingSince === null)
        .slice(0, PREWARM_VISIBLE_MAX)
        .map((entry) => entry.asset.id)
        .join(","),
    [gridEntries, visibleRange],
  );

  useEffect(() => {
    // A hidden tab stays mounted (see `ResourcePanel`) and its range is still
    // perfectly valid — it is just not what anyone is looking at.
    if (kind !== "ppt" || !active) return;
    const ids = visibleIdsKey === "" ? [] : visibleIdsKey.split(",").map(Number);
    setVisiblePrewarm(ids);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `setVisiblePrewarm` is stable per render by design (see useDebouncedCallback); `visibleIdsKey` is the real, identity-stable dependency
  }, [active, kind, visibleIdsKey]);

  // One round-trip for the whole view: which decks are ready (drives the
  // "Prepare folder/view" button and its count) and where each ready deck's
  // first slide lives (drives every PPT tile's thumbnail). This is what
  // replaced one `deck:get` per tile.
  /** Monotonic request id. `invoke` cannot be cancelled, so switching folders
   *  quickly leaves two of these in flight and the slower one would win —
   *  painting folder A's thumbnails and pending-count over folder B's grid.
   *  Only the newest request is allowed to publish. */
  const statusesSeqRef = useRef(0);
  const refetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestViewAssetsRef = useRef(viewAssets);
  latestViewAssetsRef.current = viewAssets;

  const clearRefetchTimer = useCallback(() => {
    if (refetchTimerRef.current !== null) {
      clearTimeout(refetchTimerRef.current);
      refetchTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearRefetchTimer(), [clearRefetchTimer]);

  const fetchDeckStatuses = useCallback(
    (forAssets: readonly MediaAsset[]) => {
      clearRefetchTimer();
      const seq = (statusesSeqRef.current += 1);
      void api.deck
        .statuses(forAssets.map((a) => a.id))
        .then((statuses) => {
          if (seq === statusesSeqRef.current) setDeckStatuses(statuses);
        })
        .catch(() => {
          // A failed status read is not worth a toast: every tile falls back to
          // its icon, and the next finished deck retries. Left as `null` so the
          // tiles show "no deck yet" rather than an eternal skeleton.
          if (seq === statusesSeqRef.current) setDeckStatuses({});
        });
    },
    [clearRefetchTimer],
  );

  const scheduleRefetchDeckStatuses = useCallback(() => {
    clearRefetchTimer();
    refetchTimerRef.current = setTimeout(() => {
      refetchTimerRef.current = null;
      const latest = latestViewAssetsRef.current;
      if (latest.length > 0) fetchDeckStatuses(latest);
    }, STATUS_REFETCH_DEBOUNCE_MS);
  }, [clearRefetchTimer, fetchDeckStatuses]);

  /** Identifies the list these statuses were fetched for, so opening a view is
   *  told apart from decks finishing inside the view it already showed. */
  const fetchedForRef = useRef("");

  // Recomputed as decks finish, so tiles gain their thumbnail during a batch
  // instead of only once the whole thing wraps up. Debounced above, because a
  // background batch reports one deck at a time.
  //
  // A counter from the store, not a count derived from it: the previous
  // version ran `Object.values(byAssetId).filter(...)` on every notification
  // of the deck store, which during a folder batch is an O(n) scan repeated
  // once per finished deck over a map that grows with every one of them.
  const readyEpoch = useDeckStore((s) => s.readyEpoch);

  useEffect(() => {
    if (kind !== "ppt" || viewAssets.length === 0) {
      clearRefetchTimer();
      setDeckStatuses(null);
      fetchedForRef.current = "";
      return;
    }
    const listKey = `${kind}|${viewAssets.map((a) => a.id).join(",")}`;
    if (listKey === fetchedForRef.current) {
      // Same list, something finished converting: the thumbnails that appear
      // are a bonus, not something anyone is waiting on, and during a batch
      // this fires once per deck.
      scheduleRefetchDeckStatuses();
      return;
    }
    // A view the operator just opened (or gained/lost items): asking immediately
    // cancels any pending stale refetch and fetches statuses for the current list.
    fetchedForRef.current = listKey;
    setDeckStatuses(null);
    fetchDeckStatuses(viewAssets);
  }, [kind, viewAssets, prewarmBatch?.status, readyEpoch, fetchDeckStatuses, scheduleRefetchDeckStatuses, clearRefetchTimer]);

  // Empty while the statuses are unknown: offering "Prepare folder" for a
  // count we haven't confirmed would show a button that may have nothing to do.
  //
  // This list is only ever as honest as what `deck:statuses` returns, and for
  // a long time it wasn't: that channel answered by deck-row OWNERSHIP while
  // the cache is addressed by content, so every file sharing its bytes with an
  // already-converted one was counted here — 555 of 1235 on a real library,
  // with zero work to do. `statusesByAsset` now asks by content (`N3` in the
  // media-chain audit §5.2). An asset can still legitimately appear here
  // before the startup backfill has stamped its hash; `deck-statuses-changed`
  // bumps `readyEpoch` as that lands, which re-runs the fetch above.
  //
  // The ids, not just the count — they are the same list, and they were not:
  // the modal promised "N presentations aren't converted yet" and the batch it
  // started was then handed EVERY asset in the view, missing files and
  // already-converted decks included. Main skips those, so the progress bar
  // counted to a total that never matched the number the operator had just
  // agreed to.
  //
  // Over `assets`, so a search narrows it too: the button says "this view"
  // and the modal quotes a count back, so with a filter up it has to prepare
  // the matches the operator can see rather than the thousand decks behind
  // them.
  const pendingDeckAssetIds = useMemo(
    () =>
      kind !== "ppt" || deckStatuses === null
        ? []
        : assets.filter((a) => a.missingSince === null && deckStatuses[a.id]?.status !== "ready").map((a) => a.id),
    [assets, deckStatuses, kind],
  );
  const pendingDeckCount = pendingDeckAssetIds.length;

  /** «Agregar» and a drop onto the grid share one path: each file goes to its
   *  own tab, by extension, and what no tab takes is said (owner, 2026-11-06 —
   *  «Agregar» used to keep only this tab's kind, in silence). */
  async function addSorted(paths: readonly string[]) {
    const { byKind, unsupported } = sortPathsByKind(paths);
    for (const [fileKind, kindPaths] of byKind) await addFiles(kindPaths, fileKind);
    if (unsupported > 0) toast.warning(t("library.addUnsupported", { count: unsupported }));
  }

  async function handleAdd() {
    // Every kind in one dialog, opened where this tab's files live.
    await addSorted(await api.files.pick("all", true, kind));
  }

  useEffect(() => {
    setIsDragOver(false);
  }, [active, activeView, currentFolder]);

  useEffect(() => {
    if (!isDragOver) return;
    const clearDrag = () => setIsDragOver(false);
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setIsDragOver(false);
    };
    window.addEventListener("drop", clearDrag);
    window.addEventListener("dragend", clearDrag);
    window.addEventListener("blur", clearDrag);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("drop", clearDrag);
      window.removeEventListener("dragend", clearDrag);
      window.removeEventListener("blur", clearDrag);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isDragOver]);

  const dndHandlerRef = useRef({
    onDragEnter: (_e: globalThis.DragEvent) => {},
    onDragOver: (_e: globalThis.DragEvent) => {},
    onDragLeave: (_e: globalThis.DragEvent) => {},
    onDrop: (_e: globalThis.DragEvent) => Promise.resolve(),
  });

  function hasExternalFiles(e: globalThis.DragEvent): boolean {
    const dt = e.dataTransfer;
    if (!dt) return false;
    if (Array.from(dt.types).includes("Files")) return true;
    if (dt.files.length > 0) return true;
    return Array.from(dt.items).some((item) => item.kind === "file");
  }

  function applyCopyDropEffect(e: globalThis.DragEvent): void {
    const dt = e.dataTransfer;
    if (!dt) return;
    const allowed = dt.effectAllowed;
    if (!allowed || allowed === "all" || allowed === "uninitialized" || allowed.toLowerCase().includes("copy")) {
      dt.dropEffect = "copy";
    }
  }

  dndHandlerRef.current = {
    onDragEnter: (e) => {
      if (!hasExternalFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      applyCopyDropEffect(e);
      setIsDragOver(true);
    },
    onDragOver: (e) => {
      if (!hasExternalFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      applyCopyDropEffect(e);
      if (!isDragOverRef.current) setIsDragOver(true);
    },
    onDragLeave: (e) => {
      if (!hasExternalFiles(e)) return;
      e.preventDefault();
      const leavingTo = e.relatedTarget as Node | null;
      if (leavingTo && dropZoneRef.current?.contains(leavingTo)) return;
      setIsDragOver(false);
    },
    onDrop: async (e) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragOver(false);
      if (!hasExternalFiles(e)) return;

      const dt = e.dataTransfer;
      const droppedFiles: File[] = dt?.files && dt.files.length > 0
        ? Array.from(dt.files)
        : Array.from(dt?.items ?? [])
            .filter((item) => item.kind === "file")
            .map((item) => item.getAsFile())
            .filter((file): file is File => file !== null);

      const paths = droppedFiles
        .map((file) => {
          try {
            const resolved = window.worship.getPathForFile(file);
            if (resolved) return resolved;
          } catch {
            // Ignore getPathForFile error for synthetic files
          }
          return (file as File & { path?: string }).path ?? "";
        })
        .filter(Boolean);

      if (paths.length === 0) {
        if (droppedFiles.length > 0) {
          toast.warning("Could not read the dropped file path.");
        }
        return;
      }

      try {
        const targetFolder = isFolderView ? currentFolder : null;
        const result = await api.library.copyToFolder(kind, targetFolder, paths);
        if (targetFolder) await refreshFolder(kind, targetFolder);
        else await refresh(kind);
        if (activeSearchKey) setSearchRefreshTick((n) => n + 1);
        const count = result.copied.length;
        if (count > 0) {
          toast.success(
            t("resources.dropCopied", {
              count,
              folder: targetFolder ? folderName(targetFolder) : t(`library.${kind}s`),
            }),
          );
        } else if (result.skippedSameFolder > 0) {
          toast.info("Already in this folder.");
        } else if (result.skippedDirectories > 0) {
          toast.warning("Only files can be dropped here.");
        }
      } catch (error) {
        toast.danger(error instanceof Error ? error.message : t("library.loadFailed"));
      }
    },
  };

  useEffect(() => {
    const el = dropZoneRef.current;
    if (!el) return;
    const onDragEnter = (e: globalThis.DragEvent) => dndHandlerRef.current.onDragEnter(e);
    const onDragOver = (e: globalThis.DragEvent) => dndHandlerRef.current.onDragOver(e);
    const onDragLeave = (e: globalThis.DragEvent) => dndHandlerRef.current.onDragLeave(e);
    const onDrop = (e: globalThis.DragEvent) => {
      void dndHandlerRef.current.onDrop(e);
    };
    el.addEventListener("dragenter", onDragEnter);
    el.addEventListener("dragover", onDragOver);
    el.addEventListener("dragleave", onDragLeave);
    el.addEventListener("drop", onDrop);
    return () => {
      el.removeEventListener("dragenter", onDragEnter);
      el.removeEventListener("dragover", onDragOver);
      el.removeEventListener("dragleave", onDragLeave);
      el.removeEventListener("drop", onDrop);
    };
  }, []);

  const destinationLabel = isFolderView && currentFolder ? folderName(currentFolder) : t(`library.${kind}s`);
  const isInitialFolderLoad =
    isFolderView && folderAssets === undefined && folderSubfolders === undefined;
  const hasAnyEntries = viewSubfolders.length > 0 || viewAssets.length > 0;
  const hasFilteredEntries = subfolders.length > 0 || assets.length > 0;
  const hasActiveProgress =
    (imports !== null && imports.kind === kind) || (kind === "ppt" && prewarmBatch?.status === "running");
  const itemCountLabel = useMemo(() => {
    if (status?.loading || isWaitingForSearch || hasActiveProgress) return null;
    const parts: string[] = [];
    if (subfolders.length > 0) parts.push(subfolders.length === 1 ? "1 folder" : `${subfolders.length} folders`);
    if (assets.length > 0) parts.push(assets.length === 1 ? "1 item" : `${assets.length} items`);
    return parts.length > 0 ? parts.join(" · ") : null;
  }, [assets.length, hasActiveProgress, isWaitingForSearch, status?.loading, subfolders.length]);

  return (
    <>
      <LibraryFilterBar
        activeView={activeView}
        addFolder={{ hint: t("resources.addFolderHint"), label: t("resources.addFolder"), onClick: () => void addLinkedFolder(kind) }}
        folderActions={
          <>
            {/* Opens the folder itself, to copy files in or out of it (owner, 2026-12-11). */}
            <Tooltip content={t("resources.openFolderHint")}>
              <IconButton
                aria-label={t("resources.openFolder")}
                onClick={() => void openLinkedFolder(kind, currentFolder ?? activeView)}
                size="sm"
                variant="ghost"
              >
                <Icon name="folderOpen" />
              </IconButton>
            </Tooltip>
            <Tooltip content={t("resources.removeFolderHint")}>
              {/* Its own icon: a bare ✕ after a dropdown read as «clear the
                  choice». Asked first: the view the operator had open
                  disappearing looks exactly like data loss even though no file
                  is touched. */}
              <IconButton
                aria-label={t("resources.removeFolder")}
                onClick={() => setConfirmRemoveFolder(activeView)}
                size="sm"
                variant="ghost"
              >
                <Icon name="folderMinus" />
              </IconButton>
            </Tooltip>
          </>
        }
        onQueryChange={setQuery}
        onSelectView={(view) => {
          setSubfolderNav(null);
          selectMediaSourceView(kind, view);
        }}
        onSortChange={(order) => setMediaSortOrder(kind, order)}
        query={query}
        searchLabel={t("resources.search")}
        sort={sortOrder}
        sortHint={t("resources.sortHint")}
        sortOptions={MEDIA_SORT_ORDERS.map((order) => ({ label: t(SORT_LABEL_KEY[order]), value: order }))}
        views={[
          { label: t("resources.recentTab"), value: "recent" },
          ...folders.map((folderPath) => ({ label: folderName(folderPath), value: folderPath })),
        ]}
        viewsLabel={t("resources.source")}
      />
      <div
        className="relative flex min-h-0 flex-1 flex-col"
        data-testid="media-drop-zone"
        ref={dropZoneRef}
      >
        {isInSubfolder && currentFolder ? (
          <div
            className="flex h-7 shrink-0 items-center gap-1 border-b border-border bg-surface/60 px-1.5"
            data-testid="media-subfolder-bar"
          >
            <Tooltip content={t("resources.folderBackHint")}>
              <Button
                className="h-5.5 gap-1 px-1.5 text-xs"
                data-testid="media-folder-back"
                onClick={goBackFolder}
                size="sm"
                variant="ghost"
              >
                <Icon className="size-3.5" name="arrowLeft" />
                {t("resources.folderBack")}
              </Button>
            </Tooltip>
            <Tooltip content={t("resources.folderParentHint", { folder: folderName(activeView) })}>
              <Button
                className="h-5.5 gap-1 px-1.5 text-xs"
                data-testid="media-folder-parent"
                onClick={goParentFolder}
                size="sm"
                variant="ghost"
              >
                <Icon className="size-3.5" name="home" />
                {t("resources.folderParent")}
              </Button>
            </Tooltip>
            <span aria-hidden="true" className="mx-0.5 h-3.5 w-px shrink-0 bg-border" />
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={currentFolder}>
              {relativeSubfolderLabel(activeView, currentFolder)}
            </span>
          </div>
        ) : null}
        <PanelBody className="p-1.5" ref={bodyRef}>
        {isWaitingForSearch || ((isInitialFolderLoad || (!isFolderView && !hasAnyEntries)) && status?.loading && !isDragOver) ? (
          <LoadingState progress={null} surface="panel" title={t("library.loading")} />
        ) : !activeSearchKey && !hasAnyEntries && status?.error ? (
          <LoadingState
            action={
              <>
                {isInSubfolder ? (
                  <Button onClick={goParentFolder} size="sm" variant="outline">
                    <Icon name="home" /> {t("resources.folderParent")}
                  </Button>
                ) : isFolderView ? (
                  <Button onClick={() => void relocateFolder(activeView)} size="sm" variant="outline">
                    <Icon name="folder" /> {t("library.relocateFolder")}
                  </Button>
                ) : null}
                <Button
                  onClick={() => (isFolderView && currentFolder ? void refreshFolder(kind, currentFolder) : void refresh(kind))}
                  size="sm"
                  variant="outline"
                >
                  {t("common.retry")}
                </Button>
              </>
            }
            hint={status.error}
            icon="alert"
            surface="panel"
            title={t("library.loadFailed")}
            tone="failed"
          />
        ) : !activeSearchKey && !hasAnyEntries ? (
          <EmptyState description={t("resources.emptyHint")} icon={kind} title={t("resources.empty")} />
        ) : !hasFilteredEntries ? (
          // A view with files in it and nothing matching what was typed — the
          // way out has to be offered here, because the operator's eyes are on
          // the grid, not on the box two rows above it.
          <EmptyState
            action={
              <Button onClick={() => setQuery("")} size="sm" variant="outline">
                {t("resources.clearSearch")}
              </Button>
            }
            description={t("resources.searchNoResultsHint", { query })}
            icon="search"
            title={t("resources.searchNoResults")}
          />
        ) : kind === "audio" ? (
          <AudioList
            assets={assets}
            folders={subfolders}
            label={t("library.audios")}
            onDragStart={(e, asset) => setMediaAssetDrag(e, { assetId: asset.id, kind })}
            onGoLive={(asset) => {
              previewAsset(asset.id, kind);
              void goLive();
            }}
            onOpenFolder={openSubfolder}
            onPreview={(asset) => previewAsset(asset.id, kind)}
            onToggleKey={toggleSelectedKey}
            rootFolder={activeSearch ? currentFolder : null}
            selectMode={selectMode}
            selectedId={selectedId}
            selectedKeys={selectedKeys}
          />
        ) : (
          <VirtualGrid
            aria-label={t(`library.${kind}s`)}
            gap={TILE_GAP_PX}
            itemHeight={
              activeSearch && currentFolder
                ? (columnWidth) => thumbTileHeight(columnWidth, { sublabel: true })
                : thumbTileHeight
            }
            itemKey={(entry) => (entry.entryKind === "folder" ? `dir:${entry.folder.path}` : `asset:${entry.asset.id}`)}
            items={gridEntries}
            minItemWidth={TILE_MIN_WIDTH_PX}
            onVisibleRangeChange={handleVisibleRangeChange}
            renderItem={(entry, _index, { tabIndex }) => {
              const locationSublabel =
                activeSearch && currentFolder
                  ? searchLocationLabel(
                      currentFolder,
                      entry.entryKind === "folder" ? entry.folder.path : entry.asset.path,
                    )
                  : undefined;
              return entry.entryKind === "folder" ? (
                <FolderTile
                  checked={selectedKeys.has(`dir:${entry.folder.path}`)}
                  folder={entry.folder}
                  onOpen={() =>
                    selectMode ? toggleSelectedKey(`dir:${entry.folder.path}`) : openSubfolder(entry.folder.path)
                  }
                  selectMode={selectMode}
                  sublabel={locationSublabel}
                  tabIndex={tabIndex}
                />
              ) : (
                <AssetTile
                  asset={entry.asset}
                  checked={selectedKeys.has(`asset:${entry.asset.id}`)}
                  deckStatus={deckStatuses === null ? undefined : (deckStatuses[entry.asset.id] ?? null)}
                  kind={kind}
                  onClick={() =>
                    selectMode ? toggleSelectedKey(`asset:${entry.asset.id}`) : previewAsset(entry.asset.id, kind)
                  }
                  onDoubleClick={() => {
                    previewAsset(entry.asset.id, kind);
                    void goLive();
                  }}
                  onDragStart={(e) => setMediaAssetDrag(e, { assetId: entry.asset.id, kind })}
                  selectMode={selectMode}
                  selected={selectedId === entry.asset.id}
                  sublabel={locationSublabel}
                  tabIndex={tabIndex}
                />
              );
            }}
          />
        )}
        </PanelBody>
        {isDragOver ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-1.5 z-20 flex flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-accent bg-surface/75 p-4 text-center backdrop-blur-sm"
            data-testid="media-drop-overlay"
          >
            <Icon className="size-7 text-accent-ink" name="upload" />
            <p className="text-sm font-medium text-foreground">{t("resources.dropTitle")}</p>
            <p className="max-w-xs truncate text-xs text-muted-foreground">
              {t("resources.dropFolder", { folder: destinationLabel })}
            </p>
          </div>
        ) : null}
      </div>
      <ConfirmModal
        confirmLabel={t("resources.removeFolder")}
        description={t("resources.removeFolderConfirmBody", { folder: confirmRemoveFolder ?? "" })}
        onConfirm={async () => {
          if (confirmRemoveFolder !== null) await removeLinkedFolder(kind, confirmRemoveFolder);
        }}
        onOpenChange={(open) => {
          if (!open) setConfirmRemoveFolder(null);
        }}
        open={confirmRemoveFolder !== null}
        title={t("resources.removeFolderConfirmTitle")}
      />
      <PrewarmConfirmModal
        count={pendingDeckCount}
        estimatedMinutes={Math.max(1, Math.ceil((pendingDeckCount * PREWARM_FALLBACK_SECONDS_PER_DECK) / 60))}
        onConfirm={() => void startBatchPrewarm(pendingDeckAssetIds, t(`library.${kind}s`))}
        onOpenChange={setConfirmPrewarmOpen}
        open={confirmPrewarmOpen}
      />
      <SimpleDeleteConfirm
        count={selectedKeys.size}
        onConfirm={confirmBatchDelete}
        onOpenChange={setConfirmBatchDeleteOpen}
        open={confirmBatchDeleteOpen}
      />
      {kind === "ppt" ? (
        <>
          <ConfirmModal
            confirmLabel="Convert & edit"
            description={
              convertPptAsset
                ? `Legacy .ppt files cannot be edited directly. Create an editable .pptx copy of "${convertPptAsset.name}" (your original .ppt file stays untouched)?`
                : undefined
            }
            onConfirm={async () => {
              if (!convertPptAsset) return;
              const targetFolder = isFolderView ? currentFolder : null;
              const res = await api.deckEditor.convertPpt(convertPptAsset.id, targetFolder);
              applySavedDeckToApp(res.asset, res.deck, { previewIt: true });
              if (targetFolder) void refreshFolder("ppt", targetFolder);
              else void refresh("ppt");
              if (activeSearchKey) setSearchRefreshTick((n) => n + 1);
              setConvertPptAsset(null);
              useUiStore.getState().requestOpenPresentationEditor({
                assetId: res.asset.id,
                folderPath: targetFolder,
              });
            }}
            onOpenChange={(open) => {
              if (!open) setConvertPptAsset(null);
            }}
            open={convertPptAsset !== null}
            title="Convert to .pptx to edit?"
          />
        </>
      ) : null}
      <PanelFooter>
        {selectMode ? (
          <SelectDeleteFooter
            count={selectedKeys.size}
            onCancel={exitSelectMode}
            onDelete={() => setConfirmBatchDeleteOpen(true)}
            onToggleAll={toggleAllVisible}
            total={subfolders.length + assets.length}
          />
        ) : (
          <>
            {isFolderView ? <FolderRefreshButton onRefresh={refreshView} /> : null}
            {imports && imports.kind === kind ? (
              <PanelProgressRow
                label={t("library.importing", { done: imports.done, total: imports.total })}
                value={imports.total > 0 ? imports.done / imports.total : null}
              />
            ) : null}
            {kind === "ppt" && prewarmBatch && prewarmBatch.status === "running" ? (
              <PanelProgressRow
                cancelLabel={t("prewarm.cancel")}
                label={t("prewarm.progress", { done: prewarmBatch.done, total: prewarmBatch.total })}
                onCancel={() => void cancelBatchPrewarm()}
                value={prewarmBatch.total > 0 ? prewarmBatch.done / prewarmBatch.total : null}
              />
            ) : null}
            {/* Adding files feeds the library list, which is the "recent" view — a
                linked folder mirrors what is on disk, so there is nothing an
                in-app picker could add to the view being browsed. */}
            {!isFolderView ? (
              <Tooltip content={t("library.addHint")}>
                <IconButton aria-label={t("library.add")} onClick={() => void handleAdd()} size="sm" variant="ghost">
                  <Icon name="add" />
                </IconButton>
              </Tooltip>
            ) : null}
            <Tooltip content="Select items to delete">
              <IconButton
                aria-label="Delete items"
                data-testid="media-delete-mode"
                disabled={subfolders.length + assets.length === 0}
                onClick={enterSelectMode}
                size="sm"
                variant="ghost"
              >
                <Icon name="remove" />
              </IconButton>
            </Tooltip>
            {kind === "ppt" ? (
              <Tooltip content="New presentation">
                <IconButton
                  aria-label="New presentation"
                  data-testid="ppt-new-btn"
                  onClick={() =>
                    useUiStore.getState().requestOpenPresentationEditor({
                      assetId: null,
                      folderPath: isFolderView ? currentFolder : null,
                    })
                  }
                  size="sm"
                  variant="ghost"
                >
                  <Icon name="filePlus" />
                </IconButton>
              </Tooltip>
            ) : null}
            {canEditSelectedDeck && selectedAsset ? (
              <Tooltip
                content={
                  selectedExt === ".ppt"
                    ? "Convert to .pptx and edit"
                    : "Edit presentation"
                }
              >
                <IconButton
                  aria-label="Edit presentation"
                  data-testid="ppt-edit-btn"
                  onClick={() => {
                    if (selectedExt === ".ppt") {
                      setConvertPptAsset(selectedAsset);
                    } else {
                      useUiStore.getState().requestOpenPresentationEditor({
                        assetId: selectedAsset.id,
                        folderPath: isFolderView ? currentFolder : null,
                      });
                    }
                  }}
                  size="sm"
                  variant="ghost"
                >
                  <Icon name="pencil" />
                </IconButton>
              </Tooltip>
            ) : null}
            {kind === "ppt" && pendingDeckCount > 0 && (!prewarmBatch || prewarmBatch.status !== "running") ? (
              <Tooltip content={t("prewarm.actionHint")}>
                <IconButton
                  aria-label={t("prewarm.action")}
                  onClick={() => setConfirmPrewarmOpen(true)}
                  size="sm"
                  variant="ghost"
                >
                  <Icon name="layers" />
                </IconButton>
              </Tooltip>
            ) : null}
            {itemCountLabel ? (
              <span className="truncate px-1 text-2xs text-muted-foreground tabular-nums" data-testid="media-item-count">
                {itemCountLabel}
              </span>
            ) : null}
            {playlistFolder !== null ? (
              <Tooltip className="ml-auto" content={t("playlist.buttonHint")}>
                <Button
                  data-testid="media-playlist"
                  disabled={!folderHasAudio}
                  onClick={() => previewPlaylist(playlistFolder)}
                  size="sm"
                  toggled={playlistPicked}
                  variant="outline"
                >
                  <Icon name="audio" />
                  {t("playlist.button")}
                </Button>
              </Tooltip>
            ) : null}
            <Tooltip className={playlistFolder !== null ? "" : "ml-auto"} content={t("resources.addToScheduleHint")}>
              <Button
                aria-label={t("resources.addToSchedule")}
                disabled={selectedId === null && !playlistPicked}
                onClick={() => {
                  if (selectedId === null && playlistPicked && playlistFolder !== null) {
                    addItem({ kind: "playlist", folderPath: playlistFolder, title: null });
                    return;
                  }
                  if (selectedId === null) return;
                  addItem(
                    kind === "ppt"
                      ? { kind: "ppt", mediaAssetId: selectedId, title: null }
                      : { kind: "media", mediaAssetId: selectedId, title: null },
                  );
                }}
                size="sm"
                variant="outline"
              >
                <Icon name="addToSchedule" />
                {t("resources.addToScheduleShort")}
              </Button>
            </Tooltip>
          </>
        )}
      </PanelFooter>
    </>
  );
}
