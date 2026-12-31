import { api } from "@renderer/lib/api";
import { playlistName } from "@renderer/lib/actions/playlist";
import { onIpc } from "@renderer/lib/ipc";
import { runShortcut } from "@renderer/lib/hooks/use-global-shortcuts";
import { goLive, gotoSlide, gotoSongSlide, setOverlayDirect, toggleBibleText, toggleOverlay, toggleSongLyrics } from "@renderer/lib/actions/playback";
import { previewAsset, previewPlate, previewScheduleItem, previewSong, previewUtilityScene } from "@renderer/lib/actions/preview";
import { previewPassage, projectVerse } from "@renderer/lib/actions/bible";
import { seekMedia, setMediaVolume, stopAudioTrack, toggleAudioTrackPause, toggleVideoPause } from "@renderer/lib/actions/media";
import { resetTimer, toggleTimer } from "@renderer/lib/actions/utility";
import { hidePlate } from "@renderer/lib/actions/overlays";
import { purgeDeletedMediaAssets } from "@renderer/lib/actions/remove-asset";
import { useAudioStore } from "@renderer/stores/audio.store";
import { useRemoteStore } from "@renderer/stores/remote.store";
import { useBibleStore } from "@renderer/stores/bible.store";
import { useDisplayStore } from "@renderer/stores/display.store";
import { useLibraryStore } from "@renderer/stores/library.store";
import { useOverlayStore } from "@renderer/stores/overlay.store";
import { usePreviewStore } from "@renderer/stores/preview.store";
import { useProgramStore } from "@renderer/stores/program.store";
import { useProjectionStore } from "@renderer/stores/projection.store";
import { useSettingsStore } from "@renderer/stores/settings.store";
import { useSongStore } from "@renderer/stores/song.store";
import { useUtilityStore } from "@renderer/stores/utility.store";
import { searchLocationLabel } from "@shared/folder-path";
import { formatOrder } from "@shared/song-text";
import { mediaTargetKey } from "@shared/types/projection";
import type { DeckStatusSummary } from "@shared/types/deck";
import type { ProgramItemDTO } from "@shared/types/program";
import type {
  RemoteDeckSlide,
  RemoteLive,
  RemoteMedia,
  RemoteMediaFolder,
  RemoteMediaListing,
  RemoteMediaRow,
  RemotePlateRow,
  RemoteRequest,
  RemoteResponse,
  RemoteScheduleRow,
  RemoteSendTarget,
  RemoteSongRow,
  RemoteState,
  RemoteTimerRow,
} from "@shared/types/remote";

/**
 * The control window's side of the phone remote (owner, 2026-12-11). Two jobs:
 *
 * 1. Every request a phone makes reaches here (`remote-request`) and is run through the very functions the PC's own
 *    buttons and keys call — `goLive`, `jumpSong`, `toggleOverlay`, `runShortcut`… — so the phone can never put
 *    something on the projector any other way than the booth would (`selectOutput` stays the one source of truth).
 * 2. While a phone is connected, the live state is published to main for it (`remote:publish`), throttled; with no
 *    phone, nothing is built or sent.
 *
 * The phone browses on its own: only its GO LIVE touches the PC's PREVIEW, and what the operator had there is put
 * back afterwards — except after a schedule row, where PREVIEW moving on to the next row is the PC's own rule.
 */

const PUBLISH_MS = 200;
/** Names of library files by id, for what is live; filled as needed. */
const assetNames = new Map<number, string>();
let scheduleVersion = 0;

function assetName(id: number): string {
  const known = assetNames.get(id);
  if (known !== undefined) return known;
  for (const list of Object.values(useLibraryStore.getState().byKind)) {
    const found = list.find((asset) => asset.id === id);
    if (found) {
      assetNames.set(id, found.name);
      return found.name;
    }
  }
  assetNames.set(id, "…");
  void api.library
    .get(id)
    .then((asset) => {
      if (asset) {
        assetNames.set(id, asset.name);
        schedulePublish();
      }
    })
    .catch(() => undefined);
  return "…";
}

/** An input's name as the operator gave it, or nothing once its row is gone. */
function inputName(inputId: string): string {
  return useSettingsStore.getState().settings["inputs.list"].find((input) => input.id === inputId)?.name ?? "";
}

function liveState(): RemoteLive {
  const { base, liveDeck } = useProjectionStore.getState();
  if (!base) return { kind: "none" };
  switch (base.kind) {
    case "background": {
      const active = useSettingsStore.getState().settings["backgrounds.active"];
      if (active.kind === "input") return { kind: "background", name: inputName(active.inputId) };
      return { kind: "background", name: active.kind === "none" ? "" : assetName(active.assetId) };
    }
    case "input":
      return { kind: "input", name: inputName(base.inputId) };
    case "song": {
      return {
        kind: "song",
        songId: base.songId,
        title: base.song.title,
        slideIndex: base.slideIndex,
        slides: base.song.slides.map((slide) => ({
          sectionKey: slide.sectionKey,
          short: formatOrder([slide.sectionKey], "en"),
          lines: slide.lines,
        })),
        lyricsHidden: base.lyricsHidden,
      };
    }
    case "bible": {
      const bible = useBibleStore.getState();
      const book = bible.books.find((b) => b.id === bible.bookId);
      return {
        kind: "bible",
        reference: base.reference,
        versionLabel: base.versionLabel,
        textHidden: base.textHidden ?? false,
        chapter:
          bible.verses.length > 0 && book && bible.chapter !== null
            ? {
                label: `${book.name} ${bible.chapter}`,
                verses: bible.verses.map((v) => ({ verse: v.verse, text: v.text })),
                startIndex: bible.currentVerseIndex,
                endIndex: bible.currentVerseEndIndex ?? bible.currentVerseIndex,
              }
            : null,
      };
    }
    case "deck":
      return {
        kind: "deck",
        assetId: base.assetId,
        name: assetName(base.assetId),
        slideIndex: base.slideIndex,
        total: liveDeck?.assetId === base.assetId ? liveDeck.slides.length : 0,
        autoAdvance: liveDeck?.assetId === base.assetId ? liveDeck.autoAdvance : false,
      };
    case "video":
      return { kind: "video", assetId: base.assetId, name: assetName(base.assetId) };
    case "image":
      return { kind: "image", assetId: base.assetId, name: assetName(base.assetId) };
    case "utility":
      return { kind: "timer", sceneId: base.sceneId, name: base.scene.name, clock: base.clock, format: base.scene.config.format };
  }
}

function mediaState(): RemoteMedia {
  const { base, mediaStatus, videoPaused, videoVolume } = useProjectionStore.getState();
  const videoStatus = mediaStatus[mediaTargetKey({ kind: "video" })];
  const video =
    base?.kind === "video"
      ? {
          positionSeconds: videoStatus && videoStatus.epoch === base.epoch ? videoStatus.currentTimeSeconds : 0,
          durationSeconds: videoStatus && videoStatus.epoch === base.epoch && videoStatus.durationSeconds > 0 ? videoStatus.durationSeconds : null,
          paused: videoPaused,
          volume: videoVolume,
        }
      : null;
  const audio = useAudioStore.getState().tracks.map((track) => {
    const status = mediaStatus[mediaTargetKey({ kind: "audio", trackId: track.trackId })];
    return {
      trackId: track.trackId,
      name: track.label,
      positionSeconds: status?.currentTimeSeconds ?? 0,
      durationSeconds: status && status.durationSeconds > 0 ? status.durationSeconds : null,
      paused: track.paused,
      volume: track.volume,
    };
  });
  return { video, audio };
}

function buildState(): RemoteState {
  const projection = useProjectionStore.getState();
  const run = useUtilityStore.getState().run;
  return {
    live: liveState(),
    overlay: projection.overlay,
    projectorOpen: projection.presentationOpen,
    hasBase: projection.base !== null,
    media: mediaState(),
    schedule: { activeIndex: useProgramStore.getState().activeIndex, version: scheduleVersion },
    platesUp: projection.livePlates.map((plate) => plate.id),
    timerRun: run ? { sceneId: run.sceneId, clock: run.clock } : null,
  };
}

let publishTimer: ReturnType<typeof setTimeout> | null = null;
let lastPublished = "";

function remoteOn(): boolean {
  return (useRemoteStore.getState().status?.clients ?? 0) > 0;
}

function schedulePublish(): void {
  if (!remoteOn() || publishTimer) return;
  publishTimer = setTimeout(() => {
    publishTimer = null;
    const state = buildState();
    const json = JSON.stringify(state);
    if (json === lastPublished) return;
    lastPublished = json;
    void api.remote.publish(state).catch(() => undefined);
  }, PUBLISH_MS);
}

/* ---------------------------------------------------------------------------
 * Requests
 * ------------------------------------------------------------------------ */

function rowLabel(item: ProgramItemDTO): { label: string; detail: string | null } {
  switch (item.kind) {
    case "song":
      return { label: item.title ?? useSongStore.getState().songs.find((s) => s.id === item.songId)?.title ?? "Song", detail: null };
    case "media":
    case "ppt":
      return { label: item.title ?? assetName(item.mediaAssetId), detail: null };
    case "utility":
      return { label: item.title ?? useUtilityStore.getState().scenes.find((s) => s.id === item.utilitySceneId)?.name ?? "Timer", detail: null };
    case "plate":
      return { label: item.title ?? useOverlayStore.getState().plates.find((p) => p.id === item.overlayPlateId)?.name ?? "Overlay", detail: null };
    case "bible":
      return { label: item.reference, detail: item.text.length > 90 ? `${item.text.slice(0, 90)}…` : item.text };
    case "input":
      return { label: item.title ?? (inputName(item.inputId) || "Input"), detail: null };
    case "playlist":
      return { label: item.title ?? playlistName(item.folderPath), detail: "Playlist" };
  }
}

async function scheduleRows(): Promise<RemoteScheduleRow[]> {
  const items = useProgramStore.getState().items;
  const missing = items.filter((item) => (item.kind === "media" || item.kind === "ppt") && item.title === null && !assetNames.has(item.mediaAssetId));
  await Promise.all(
    missing.map(async (item) => {
      if (item.kind !== "media" && item.kind !== "ppt") return;
      const asset = await api.library.get(item.mediaAssetId).catch(() => null);
      assetNames.set(item.mediaAssetId, asset?.name ?? "…");
    }),
  );
  return items.map((item, index) => {
    const kind = item.kind === "media" ? "media" : item.kind;
    return { index, itemId: item.id, kind, ...rowLabel(item) };
  });
}

/** The PC's PREVIEW as it was, to give it back after a phone's GO LIVE. */
function snapshotPreview() {
  return {
    target: usePreviewStore.getState().target,
    slideIndex: usePreviewStore.getState().slideIndex,
    programSelected: useProgramStore.getState().selectedIndex,
    librarySelected: useLibraryStore.getState().selectedId,
  };
}

async function send(target: RemoteSendTarget): Promise<void> {
  const before = snapshotPreview();
  switch (target.kind) {
    case "schedule": {
      const item = useProgramStore.getState().items[target.index];
      if (!item || item.id !== target.itemId) throw new Error("The schedule changed. Try again.");
      previewScheduleItem(target.index);
      break;
    }
    case "song":
      previewSong(target.songId);
      break;
    case "bible":
      if (!(await previewPassage(target.bookId, target.chapter, target.verseFrom, target.verseTo))) {
        throw new Error("That verse is not in this Bible.");
      }
      break;
    case "asset":
      previewAsset(target.assetId, target.assetKind);
      break;
    case "timer":
      previewUtilityScene(target.sceneId);
      break;
    case "plate":
      previewPlate(target.plateId);
      break;
  }
  await goLive();
  // A schedule row leaves the next row in PREVIEW on the PC (its own rule); anything else gives the operator's
  // PREVIEW back, untouched by the phone.
  if (target.kind === "schedule" || !before.target) return;
  if (usePreviewStore.getState().target !== null) return;
  useProgramStore.getState().select(before.programSelected);
  useLibraryStore.getState().select(before.librarySelected);
  usePreviewStore.getState().setTarget(before.target);
  usePreviewStore.getState().setSlideIndex(before.slideIndex);
}

function sceneById(id: number) {
  const scene = useUtilityStore.getState().scenes.find((s) => s.id === id);
  if (!scene) throw new Error("That timer is gone.");
  return scene;
}

async function run(request: RemoteRequest): Promise<unknown> {
  switch (request.op) {
    case "state":
      return buildState();
    case "schedule":
      return scheduleRows();
    case "songs":
      return useSongStore
        .getState()
        .songs.map((song): RemoteSongRow => ({ id: song.id, title: song.title, number: song.number, authors: song.authors }))
        .sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base", numeric: true }));
    case "bible.versions": {
      const { versions, versionId } = useBibleStore.getState();
      return { versions: versions.map((v) => ({ id: v.id, name: v.name, code: v.code })), current: versionId };
    }
    case "bible.books":
      // Whole: the phone reads typed references with the PC's own parser (`matchReference`), which needs them so.
      return api.bible.books(request.versionId);
    case "bible.chapter":
      return (await api.bible.chapter(request.bookId, request.chapter)).map((v) => ({ verse: v.verse, text: v.text }));
    case "media.folders":
      return useSettingsStore.getState().settings["library.linkedFolders"][request.kind];
    case "media.list": {
      const trimmedQuery = request.query?.trim() ?? "";
      let folders: RemoteMediaFolder[] = [];
      let assets;
      if (request.folder === null) {
        assets = await api.library.list(request.kind);
      } else if (trimmedQuery) {
        const searched = await api.library.searchFolder(request.kind, request.folder, trimmedQuery);
        folders = searched.folders.map((folder): RemoteMediaFolder => ({
          ...folder,
          subpath: searchLocationLabel(request.folder!, folder.path),
        }));
        assets = searched.assets;
      } else {
        const listed = await api.library.listFolderEntries(request.kind, request.folder);
        folders = listed.folders;
        assets = listed.assets;
      }
      for (const asset of assets) assetNames.set(asset.id, asset.name);
      let deckStatuses: Record<number, DeckStatusSummary> = {};
      if (request.kind === "ppt" && assets.length > 0) {
        deckStatuses = await api.deck.statuses(assets.map((asset) => asset.id)).catch(() => ({}));
        const toWarm = assets
          .filter((asset) => {
            if (asset.missingSince !== null) return false;
            const status = deckStatuses[asset.id];
            return !status || (status.modelUrl === null && status.thumbUrl === null && status.status !== "failed");
          })
          .slice(0, 24)
          .map((asset) => asset.id);
        if (toWarm.length > 0) void api.deck.prewarm(toWarm).catch(() => undefined);
      }
      const rows = assets
        .map(
          (asset): RemoteMediaRow => {
            const deck = request.kind === "ppt" ? deckStatuses[asset.id] : undefined;
            const subpath =
              request.folder && trimmedQuery
                ? searchLocationLabel(request.folder, asset.path)
                : null;
            return {
              id: asset.id,
              name: asset.name,
              missing: asset.missingSince !== null,
              hasThumb: request.kind === "video" || request.kind === "image",
              thumbSlide: deck?.thumbUrl ?? null,
              modelSlide: deck?.modelUrl ?? null,
              sizeBytes: asset.sizeBytes,
              subpath,
            };
          },
        )
        .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true }));
      return { folders, rows } satisfies RemoteMediaListing;
    }
    case "media.delete": {
      const library = useLibraryStore.getState();
      const deleteFiles = request.folder !== null;
      const res = await api.library.trashItems(request.kind, request.assetIds, request.folderPaths, deleteFiles);
      purgeDeletedMediaAssets(res.deletedAssetIds);
      for (const folderPath of res.deletedFolderPaths) {
        library.forgetFolder(request.kind, folderPath);
      }
      if (request.folder) await library.refreshFolder(request.kind, request.folder);
      else await library.refresh(request.kind);
      return res;
    }
    case "deck.slides": {
      const deck = useProjectionStore.getState().liveDeck;
      if (!deck || deck.assetId !== request.assetId) return [];
      return deck.slides.map((slide, i): RemoteDeckSlide => ({
        index: i + 1,
        image: slide.modelUrl ? null : slide.thumbUrl,
        model: slide.modelUrl,
      }));
    }
    case "timers":
      return useUtilityStore.getState().scenes.map((s): RemoteTimerRow => ({ id: s.id, name: s.name, tool: s.tool }));
    case "plates":
      return useOverlayStore.getState().plates.map((p): RemotePlateRow => ({ id: p.id, name: p.name, kind: p.kind }));
    case "send":
      await send(request.target);
      return null;
    case "step":
      runShortcut(request.direction === 1 ? "ArrowRight" : "ArrowLeft", false);
      return null;
    case "overlay":
      await toggleOverlay(request.overlay);
      return null;
    case "uncover":
      await setOverlayDirect("none");
      return null;
    case "stop":
      await useDisplayStore.getState().close();
      return null;
    case "song.slide":
      gotoSongSlide(request.index);
      return null;
    case "song.lyrics":
      toggleSongLyrics();
      return null;
    case "bible.verse":
      if (useProjectionStore.getState().base?.kind !== "bible") throw new Error("No verse is live.");
      projectVerse(request.startIndex, request.endIndex, { walk: true });
      return null;
    case "bible.text":
      toggleBibleText();
      return null;
    case "deck.slide":
      gotoSlide(request.index);
      return null;
    case "video.toggle":
      toggleVideoPause();
      return null;
    case "video.seek":
      seekMedia({ kind: "video" }, request.seconds);
      return null;
    case "video.volume":
      setMediaVolume({ kind: "video" }, Math.max(0, Math.min(1, request.volume)));
      return null;
    case "audio.toggle":
      toggleAudioTrackPause(request.trackId);
      return null;
    case "audio.stop":
      stopAudioTrack(request.trackId);
      return null;
    case "audio.volume":
      setMediaVolume({ kind: "audio", trackId: request.trackId }, Math.max(0, Math.min(1, request.volume)));
      return null;
    case "timer.toggle":
      toggleTimer(sceneById(request.sceneId));
      return null;
    case "timer.reset":
      resetTimer(sceneById(request.sceneId));
      return null;
    case "plate.hide":
      hidePlate(request.plateId);
      return null;
  }
}

export function startRemoteBridge(): () => void {
  const stopStatus = onIpc("remote-status", (status) => useRemoteStore.getState().setStatus(status));
  void api.remote
    .status()
    .then((status) => useRemoteStore.getState().setStatus(status))
    .catch(() => undefined);
  const stopRequests = onIpc("remote-request", ({ id, request }) => {
    void run(request)
      .then((data): RemoteResponse => ({ ok: true, data: data ?? null }))
      .catch((error: unknown): RemoteResponse => ({ ok: false, error: error instanceof Error ? error.message : String(error) }))
      .then((response) => {
        schedulePublish();
        return api.remote.respond(id, response);
      })
      .catch(() => undefined);
  });

  let lastItems = useProgramStore.getState().items;
  const unsubscribers = [
    useProjectionStore.subscribe(schedulePublish),
    useAudioStore.subscribe(schedulePublish),
    useUtilityStore.subscribe(schedulePublish),
    useBibleStore.subscribe(schedulePublish),
    useProgramStore.subscribe((state) => {
      if (state.items !== lastItems) {
        lastItems = state.items;
        scheduleVersion += 1;
      }
      schedulePublish();
    }),
    // A phone that just connected gets the state at once, even if nothing changed since the last one was sent.
    useRemoteStore.subscribe((state, previous) => {
      if ((state.status?.clients ?? 0) > (previous.status?.clients ?? 0)) {
        lastPublished = "";
        schedulePublish();
      }
    }),
  ];
  schedulePublish();

  return () => {
    stopStatus();
    stopRequests();
    for (const stop of unsubscribers) stop();
    if (publishTimer) clearTimeout(publishTimer);
    publishTimer = null;
  };
}
