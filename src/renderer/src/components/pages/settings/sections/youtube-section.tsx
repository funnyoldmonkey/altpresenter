import { useEffect, useState } from "react";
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
import { describeError } from "@renderer/lib/utils";
import { toast } from "@renderer/lib/toast";
import { useSettingsStore } from "@renderer/stores/settings.store";
import { useYoutubeStore } from "@renderer/stores/youtube.store";
import { YOUTUBE_AUDIO_QUALITIES, type YoutubeToolId, type YoutubeToolStatus } from "@shared/types/youtube";
import { isValidYoutubeUrl } from "@shared/youtube-utils";

function formatDuration(seconds: number | null): string | null {
  if (seconds === null || seconds < 0) return null;
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const hrs = Math.floor(mins / 60);
  if (hrs > 0) return `${hrs}:${String(mins % 60).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/** Settings › YouTube Downloader: link lookup, Video/Audio quality picker, live progress, and managed yt-dlp + ffmpeg tools. */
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

  async function inspectLink(targetUrl: string): Promise<void> {
    const trimmed = targetUrl.trim();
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
      <FieldGroup description={t("youtube.sectionDesc")} title={t("youtube.downloadGroup")}>
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-center gap-2">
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
              placeholder={t("youtube.urlPlaceholder")}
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
          {inspectError ? <p className="text-xs text-danger-ink">{inspectError}</p> : null}
          {!ytReady ? <Caption>{t("youtube.toolsRequired")}</Caption> : null}
        </div>

        {inspected ? (
          <div className="flex items-start gap-4 p-4" data-testid="youtube-preview-card">
            <div className="relative aspect-video w-40 shrink-0 overflow-hidden rounded-md border border-border bg-black">
              {inspected.thumbnailDataUrl ? (
                <img alt={inspected.title} className="size-full object-cover" src={inspected.thumbnailDataUrl} />
              ) : (
                <div className="flex size-full items-center justify-center text-muted-foreground">
                  <Icon className="size-6" name="video" />
                </div>
              )}
              {durationText ? (
                <span className="absolute right-1 bottom-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
                  {durationText}
                </span>
              ) : null}
            </div>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-sm font-medium text-foreground">{inspected.title}</p>
              {inspected.channel ? <Caption className="mt-1 block truncate">{inspected.channel}</Caption> : null}
            </div>
          </div>
        ) : null}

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

        <div className="flex items-center justify-end gap-2 px-4 py-3">
          {busy ? (
            <Button onClick={() => void api.youtube.cancel()} variant="outline">
              {t("common.cancel")}
            </Button>
          ) : (
            <Button
              data-testid="youtube-download-btn"
              disabled={!inspected || !ytReady}
              onClick={() => void startDownload()}
              variant="primary"
            >
              <Icon name="download" />
              {mode === "video" ? t("youtube.downloadVideo") : t("youtube.downloadAudio")}
            </Button>
          )}
        </div>
      </FieldGroup>

      <FieldGroup description={t("youtube.toolsGroupDesc")} title={t("youtube.toolsGroupTitle")}>
        {renderToolRow("yt-dlp", tools?.ytDlp)}
        {renderToolRow("ffmpeg", tools?.ffmpeg)}
      </FieldGroup>
    </div>
  );
}
