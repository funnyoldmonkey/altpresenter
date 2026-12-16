import { useEffect, useRef, useState } from "react";
import type { AssetKind } from "@shared/constants";
import { useI18n } from "@renderer/lib/i18n/i18n-provider";
import {
  Badge,
  Button,
  Caption,
  FieldGroup,
  FieldRow,
  Icon,
  Input,
  ProgressMeter,
  Segmented,
  Select,
} from "@renderer/components/ui";
import { api } from "@renderer/lib/api";
import { cn, describeError } from "@renderer/lib/utils";
import { toast } from "@renderer/lib/toast";
import { useSettingsStore } from "@renderer/stores/settings.store";
import { useYoutubeStore } from "@renderer/stores/youtube.store";
import { YOUTUBE_AUDIO_QUALITIES, type YoutubeToolId, type YoutubeToolStatus } from "@shared/types/youtube";
import { isValidYoutubeUrl } from "@shared/youtube-utils";
import { formatYoutubeViews } from "@shared/youtube-search";
import {
  clearYoutubeSearch,
  loadMoreYoutubeVideos,
  pickYoutubeResult,
  unpickYoutubeResult,
  searchYoutubeVideos,
  useYoutubeSearchStore,
} from "@renderer/lib/actions/youtube-search";

function formatDuration(seconds: number | null): string | null {
  if (seconds === null || seconds < 0) return null;
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const hrs = Math.floor(mins / 60);
  if (hrs > 0) return `${hrs}:${String(mins % 60).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/** The in-app search (owner, 2026-12-16): YouTube's own results, a page at a time as the list scrolls, each a still
 *  thumbnail. Picking one fills the link below and looks it up, exactly as pasting its link did. */
function YoutubeSearchPanel({
  disabled,
  onPick,
  onReset,
}: {
  disabled: boolean;
  onPick: (url: string) => void;
  /** The refresh button starts over: the results, the chosen video and its lookup. */
  onReset: () => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(() => useYoutubeSearchStore.getState().query);
  const { error, hasMore, items, loading, pickedId, query } = useYoutubeSearchStore();
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const failed = t("youtube.searchFailed");

  // The next page as the end of the list scrolls into view, like a browser's endless results.
  useEffect(() => {
    const root = listRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMoreYoutubeVideos(failed);
      },
      { root, rootMargin: "0px 0px 240px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [failed, hasMore, items.length]);

  const search = () => {
    if (!draft.trim() || disabled) return;
    listRef.current?.scrollTo({ top: 0 });
    void searchYoutubeVideos(draft, failed);
  };

  return (
    <FieldGroup description={t("youtube.searchDesc")} title={t("youtube.searchGroup")}>
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2">
          <Input
            aria-label={t("youtube.searchLabel")}
            className="flex-1"
            data-testid="youtube-search-input"
            disabled={disabled}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                search();
              }
            }}
            placeholder={t("youtube.searchPlaceholder")}
            value={draft}
          />
          <Button
            data-testid="youtube-search-btn"
            disabled={disabled || !draft.trim() || (loading && items.length === 0)}
            loading={loading && items.length === 0}
            loadingLabel={t("youtube.searching")}
            onClick={search}
            variant="outline"
          >
            <Icon name="search" />
            {t("youtube.search")}
          </Button>
          <Button
            aria-label={t("youtube.reset")}
            data-testid="youtube-search-reset"
            onClick={() => {
              setDraft("");
              clearYoutubeSearch();
              onReset();
            }}
            title={t("youtube.reset")}
            variant="outline"
          >
            <Icon name="refresh" />
          </Button>
        </div>
        {disabled ? <Caption>{t("youtube.searchNeedsTools")}</Caption> : null}
        {error && items.length === 0 ? <p className="text-xs text-danger-ink">{error}</p> : null}
        {query && !loading && !error && items.length === 0 ? (
          <Caption data-testid="youtube-search-empty">{t("youtube.searchEmpty")}</Caption>
        ) : null}
      </div>
      {items.length > 0 ? (
        <div
          aria-label={t("youtube.resultsLabel")}
          className="max-h-[36rem] overflow-y-auto px-4 pb-4"
          data-testid="youtube-search-results"
          ref={listRef}
          role="list"
        >
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
            {items.map((item) => {
              const picked = item.id === pickedId;
              const duration = formatDuration(item.durationSeconds);
              const views = formatYoutubeViews(item.viewCount);
              return (
                <div key={item.id} role="listitem">
                  <button
                    aria-pressed={picked}
                    className={cn(
                      "flex w-full flex-col gap-1.5 rounded-md border p-1.5 text-left transition-colors focus-ring",
                      picked ? "border-accent bg-active" : "border-border hover:bg-hover",
                    )}
                    data-testid="youtube-search-item"
                    onClick={() => {
                      pickYoutubeResult(item.id);
                      onPick(item.url);
                    }}
                    title={item.title}
                    type="button"
                  >
                    <span className="relative block aspect-video w-full overflow-hidden rounded-sm bg-black">
                      {item.thumbnailDataUrl ? (
                        <img alt="" className="size-full object-cover" loading="lazy" src={item.thumbnailDataUrl} />
                      ) : (
                        <span className="flex size-full items-center justify-center text-muted-foreground">
                          <Icon className="size-6" name="video" />
                        </span>
                      )}
                      {duration ? (
                        <span className="absolute right-1 bottom-1 rounded-sm bg-black/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
                          {duration}
                        </span>
                      ) : null}
                      {item.isShort ? (
                        <Badge className="absolute top-1 left-1" variant="neutral">
                          {t("youtube.short")}
                        </Badge>
                      ) : null}
                      {picked ? (
                        <Badge className="absolute top-1 right-1 bg-accent text-white" variant="neutral">
                          {t("youtube.picked")}
                        </Badge>
                      ) : null}
                    </span>
                    <span className="line-clamp-2 text-sm font-medium leading-snug text-foreground">{item.title}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {[item.channel, views].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
          <div className="py-3 text-center" ref={sentinelRef}>
            {loading ? <Caption>{t("youtube.loadingMore")}</Caption> : null}
            {error && !loading ? <p className="text-xs text-danger-ink">{error}</p> : null}
          </div>
        </div>
      ) : null}
    </FieldGroup>
  );
}

/** Settings › YouTube Downloader: in-app search, link lookup, Video/Audio quality picker, live progress, and managed yt-dlp + ffmpeg tools. */
export function YoutubeSection() {
  const { locale, t } = useI18n();
  const defaultFolders = useSettingsStore((s) => s.settings["files.defaultFolders"]);
  const [systemFolders, setSystemFolders] = useState<Record<AssetKind, string> | null>(null);
  const url = useYoutubeStore((s) => s.url);
  const mode = useYoutubeStore((s) => s.mode);
  const selectedHeight = useYoutubeStore((s) => s.selectedHeight);
  const selectedBitrate = useYoutubeStore((s) => s.selectedBitrate);
  const inspecting = useYoutubeStore((s) => s.inspecting);
  const inspectError = useYoutubeStore((s) => s.inspectError);
  const inspected = useYoutubeStore((s) => s.inspected);
  const tools = useYoutubeStore((s) => s.tools);
  const download = useYoutubeStore((s) => s.download);
  const setUrl = useYoutubeStore((s) => s.setUrl);
  const setMode = useYoutubeStore((s) => s.setMode);
  const setSelectedHeight = useYoutubeStore((s) => s.setSelectedHeight);
  const setSelectedBitrate = useYoutubeStore((s) => s.setSelectedBitrate);
  const setInspecting = useYoutubeStore((s) => s.setInspecting);
  const setInspectResult = useYoutubeStore((s) => s.setInspectResult);
  const resetStore = useYoutubeStore((s) => s.reset);
  const downloadGroupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    const store = useYoutubeStore.getState();
    if (!store.autoCheckedTools) {
      store.markAutoCheckedTools();
      void api.youtube
        .checkToolUpdates()
        .then((next) => useYoutubeStore.getState().setTools(next))
        .catch(() => undefined);
    }
    void api.files
      .systemFolders()
      .then((folders) => {
        if (alive) setSystemFolders(folders);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const ytReady = Boolean(tools?.ytDlp.installed && tools?.ffmpeg.installed);
  const busy = download.phase === "downloading" || download.phase === "processing";

  async function inspectLink(targetUrl: string, fromSearch = false): Promise<void> {
    const trimmed = targetUrl.trim();
    // A pasted link is not one of the search's results: none of them stays marked «Chosen».
    if (!fromSearch) unpickYoutubeResult();
    if (!isValidYoutubeUrl(trimmed)) {
      setInspectResult(null, t("youtube.invalidUrl"));
      return;
    }
    if (download.phase === "done" || download.phase === "error" || download.phase === "canceled") {
      void api.youtube.reset().catch(() => undefined);
    }
    setInspecting(true);
    try {
      const info = await api.youtube.inspect(trimmed);
      setInspectResult(info, null);
    } catch (error) {
      setInspectResult(null, describeError(error, t("youtube.inspectFailed")));
    }
  }

  function handleReset(): void {
    if (busy) return;
    resetStore();
    void api.youtube.reset().catch(() => undefined);
  }

  async function startDownload(): Promise<void> {
    if (!inspected || busy) return;
    try {
      await api.youtube.download({
        url: inspected.url,
        mode,
        title: inspected.title,
        ...(mode === "video" && selectedHeight ? { height: selectedHeight } : {}),
        ...(mode === "audio" ? { bitrateKbps: selectedBitrate } : {}),
      });
    } catch (error) {
      toast.danger(describeError(error, t("youtube.downloadFailed")));
    }
  }

  async function checkUpdates(tool?: YoutubeToolId): Promise<void> {
    try {
      const next = await api.youtube.checkToolUpdates(tool);
      useYoutubeStore.getState().setTools(next);
    } catch {
      // Tool rows show per-tool errors cleanly.
    }
  }

  async function installTool(tool: YoutubeToolId): Promise<void> {
    try {
      const next = await api.youtube.installTool(tool);
      useYoutubeStore.getState().setTools(next);
    } catch {
      // Tool rows show errors cleanly.
    }
  }

  const renderToolRow = (label: string, tool: YoutubeToolStatus | undefined) => {
    const description = (() => {
      if (!tool) return t("youtube.tools.checkingStatus");
      if (tool.downloading) {
        return (
          <ProgressMeter
            aria-label={label}
            className="mt-1"
            label={t("youtube.tools.downloading")}
            readout={new Intl.NumberFormat(locale, { style: "percent" }).format(tool.progressPercent / 100)}
            value={tool.progressPercent / 100}
          />
        );
      }
      if (tool.checking) return t("youtube.tools.checking");
      if (tool.error) return tool.error;
      if (!tool.installed) {
        return tool.latestVersion
          ? t("youtube.tools.missingWithLatest", { version: tool.latestVersion })
          : t("youtube.tools.missing");
      }
      if (tool.updateAvailable && tool.latestVersion) {
        return t("youtube.tools.updateReady", {
          current: tool.version ?? "",
          latest: tool.latestVersion,
        });
      }
      return tool.version ? t("youtube.tools.installedVersion", { version: tool.version }) : t("youtube.tools.installed");
    })();

    return (
      <FieldRow
        description={description}
        key={label}
        label={
          <span className="flex items-center gap-2">
            <span>{label}</span>
            {tool?.installed ? (
              <Badge variant={tool.updateAvailable ? "blue" : "neutral"}>
                {tool.updateAvailable ? t("youtube.tools.updateBadge") : t("youtube.tools.readyBadge")}
              </Badge>
            ) : null}
          </span>
        }
      >
        <Button
          disabled={!tool || tool.checking || tool.downloading}
          onClick={() => tool && void checkUpdates(tool.id)}
          size="sm"
          variant="outline"
        >
          {t("youtube.tools.checkUpdates")}
        </Button>
        {tool && (!tool.installed || tool.updateAvailable) ? (
          <Button
            disabled={tool.checking || tool.downloading}
            onClick={() => void installTool(tool.id)}
            size="sm"
            variant="primary"
          >
            <Icon name="download" />
            {tool.installed ? t("youtube.tools.update") : t("youtube.tools.download")}
          </Button>
        ) : null}
      </FieldRow>
    );
  };

  const durationText = inspected ? formatDuration(inspected.durationSeconds) : null;
  const destPath = defaultFolders[mode] ?? systemFolders?.[mode] ?? null;
  const saveHint = destPath
    ? t(mode === "video" ? "youtube.saveHintVideoPath" : "youtube.saveHintAudioPath", { path: destPath })
    : t(mode === "video" ? "youtube.saveHintVideo" : "youtube.saveHintAudio");
  const progressLabel =
    download.phase === "processing"
      ? t("youtube.processing")
      : t("youtube.downloadingTitle", { title: download.title ?? "" });
  const rawProgressDetail = [download.speed, download.eta ? `ETA ${download.eta}` : null].filter(Boolean).join(" · ");
  const progressDetail =
    rawProgressDetail || (download.phase === "downloading" && download.percent === 0 ? t("youtube.starting") : "");

  return (
    <div className="flex flex-col gap-8">
      <YoutubeSearchPanel
        disabled={!tools?.ytDlp.installed}
        onPick={(pickedUrl) => {
          if (busy) return;
          // The pick is looked up as it is; the link box stays the operator's own.
          setUrl("");
          void inspectLink(pickedUrl, true);
          downloadGroupRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
        onReset={handleReset}
      />
      <div ref={downloadGroupRef}>
      <FieldGroup description={t("youtube.sectionDesc")} title={t("youtube.downloadGroup")}>
        <div className="flex flex-col gap-3 p-4">
          {inspecting ? (
            <div aria-live="polite" className="flex items-center gap-4" data-testid="youtube-chosen-loading" role="status">
              <div className="flex aspect-video w-40 shrink-0 items-center justify-center rounded-md border border-border bg-muted">
                <Icon className="size-5 animate-spin text-accent-ink" name="spinner" />
              </div>
              <Caption>{t("youtube.chosenLoading")}</Caption>
            </div>
          ) : inspected ? (
            <div className="flex items-start gap-4" data-testid="youtube-preview-card">
              <div className="relative aspect-video w-40 shrink-0 overflow-hidden rounded-md border border-border bg-black">
                {inspected.thumbnailDataUrl ? (
                  <img alt={inspected.title} className="size-full object-cover" src={inspected.thumbnailDataUrl} />
                ) : (
                  <div className="flex size-full items-center justify-center text-muted-foreground">
                    <Icon className="size-6" name="video" />
                  </div>
                )}
                {durationText ? (
                  <span className="absolute right-1 bottom-1 rounded-sm bg-black/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
                    {durationText}
                  </span>
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm font-medium text-foreground">{inspected.title}</p>
                {inspected.channel ? <Caption className="mt-1 block truncate">{inspected.channel}</Caption> : null}
              </div>
            </div>
          ) : (
            <Caption data-testid="youtube-chosen-empty">{t("youtube.chosenEmpty")}</Caption>
          )}
          {inspectError ? <p className="text-xs text-danger-ink">{inspectError}</p> : null}
          {!ytReady ? <Caption>{t("youtube.toolsRequired")}</Caption> : null}
        </div>
        <FieldRow
          description={saveHint}
          label={t("youtube.modeLabel")}
        >
          <Segmented
            className="w-60"
            label={t("youtube.modeLabel")}
            onChange={(next) => setMode(next)}
            options={[
              { icon: "video", label: t("youtube.modeVideo"), value: "video" },
              { icon: "audio", label: t("youtube.modeAudio"), value: "audio" },
            ]}
            value={mode}
          />
        </FieldRow>

        {inspected && mode === "video" ? (
          <FieldRow description={t("youtube.videoFormatDesc")} label={t("youtube.resolutionLabel")}>
            <Select
              disabled={busy}
              onChange={(val) => setSelectedHeight(Number(val))}
              options={inspected.videoFormats.map((fmt) => ({ label: fmt.label, value: String(fmt.height) }))}
              value={String(selectedHeight ?? inspected.videoFormats[0]?.height ?? 1080)}
            />
          </FieldRow>
        ) : null}

        {inspected && mode === "audio" ? (
          <FieldRow description={t("youtube.audioFormatDesc")} label={t("youtube.bitrateLabel")}>
            <Select
              disabled={busy}
              onChange={(val) => setSelectedBitrate(Number(val) as 320 | 256 | 192 | 128)}
              options={YOUTUBE_AUDIO_QUALITIES.map((opt) => ({ label: opt.label, value: String(opt.bitrateKbps) }))}
              value={String(selectedBitrate)}
            />
          </FieldRow>
        ) : null}

        {busy ? (
          <div className="p-4">
            <ProgressMeter
              aria-label={progressLabel}
              detail={progressDetail || undefined}
              label={progressLabel}
              readout={new Intl.NumberFormat(locale, { style: "percent" }).format(download.percent / 100)}
              value={download.percent / 100}
            />
          </div>
        ) : null}

        {download.phase === "done" ? (
          <FieldRow
            description={[download.fileName ?? download.title, download.destFolder].filter(Boolean).join(" · ") || undefined}
            label={download.mode === "audio" ? t("youtube.savedAudio") : t("youtube.savedVideo")}
          >
            <Button
              onClick={() => void api.youtube.openFolder(download.mode === "audio" ? "audio" : "video")}
              size="sm"
              variant="outline"
            >
              <Icon name="folderOpen" />
              {t("youtube.openFolder")}
            </Button>
          </FieldRow>
        ) : null}

        {download.phase === "error" && download.error ? (
          <div className="px-4 py-3 text-xs text-danger-ink">{download.error}</div>
        ) : null}

        {/* A link of the operator's own, always at hand above Download (owner, 2026-12-17). A pick in the search
            never writes here: this box only ever holds what was pasted or typed. */}
        <div className="flex items-center gap-2 px-4 py-1" data-testid="youtube-paste-link">
          <Input
            aria-label={t("youtube.urlLabel")}
            className="flex-1"
            data-testid="youtube-url-input"
            disabled={busy}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void inspectLink(url);
              }
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData("text");
              if (pasted && isValidYoutubeUrl(pasted)) {
                setUrl(pasted);
                void inspectLink(pasted);
              }
            }}
            placeholder={t("youtube.pasteLink")}
            value={url}
          />
          <Button
            disabled={inspecting || busy || !url.trim()}
            loading={inspecting}
            loadingLabel={t("youtube.fetching")}
            onClick={() => void inspectLink(url)}
            variant="outline"
          >
            {t("youtube.fetch")}
          </Button>
          <Button
            aria-label={t("youtube.reset")}
            data-testid="youtube-reset-btn"
            disabled={busy || (!url && !inspected && !inspectError && download.phase === "idle")}
            onClick={handleReset}
            title={t("youtube.reset")}
            variant="outline"
          >
            <Icon name="refresh" />
          </Button>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3">
          {busy ? (
            <Button onClick={() => void api.youtube.cancel()} variant="outline">
              {t("common.cancel")}
            </Button>
          ) : (
            <Button
              data-testid="youtube-download-btn"
              disabled={!inspected || inspecting || !ytReady}
              onClick={() => void startDownload()}
              variant="primary"
            >
              <Icon name="download" />
              {mode === "video" ? t("youtube.downloadVideo") : t("youtube.downloadAudio")}
            </Button>
          )}
        </div>
      </FieldGroup>
      </div>

      <FieldGroup description={t("youtube.toolsGroupDesc")} title={t("youtube.toolsGroupTitle")}>
        {renderToolRow("yt-dlp", tools?.ytDlp)}
        {renderToolRow("ffmpeg", tools?.ffmpeg)}
      </FieldGroup>
    </div>
  );
}
