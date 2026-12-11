import { useEffect, useState } from "react";
import { useI18n } from "@renderer/lib/i18n/i18n-provider";
import { Badge, Button, Caption, FieldGroup, FieldRow, Icon, Input, ProgressMeter, Segmented } from "@renderer/components/ui";
import { api } from "@renderer/lib/api";
import { onIpc } from "@renderer/lib/ipc";
import { toast } from "@renderer/lib/toast";
import { cn, describeError } from "@renderer/lib/utils";
import { useSettingsStore } from "@renderer/stores/settings.store";
import { useUiStore } from "@renderer/stores/ui.store";
import { formatClipDuration, formatMegabytes } from "@shared/image-finder-utils";
import type { MotionDownloadProgress, MotionDownloadResult, MotionSearchItem } from "@shared/types/motion";

/** Settings › Motion BG Finder: search Pixabay motion graphics with the key saved in Image Finder,
 *  select one or more, and save them into the Backgrounds folder — the only place they go. */
export function MotionSection() {
  const { t } = useI18n();
  const backgroundsFolder = useSettingsStore((s) => s.settings["backgrounds.folder"]);
  const savedKey = useSettingsStore((s) => s.settings["images.pixabayKey"]);
  const openSettings = useUiStore((s) => s.openSettings);
  const [defaultBgFolder, setDefaultBgFolder] = useState<string>("");

  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<MotionSearchItem[] | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<MotionDownloadProgress | null>(null);
  const [downloadResult, setDownloadResult] = useState<MotionDownloadResult | null>(null);
  /** The tile under the mouse (or keyboard focus): the only one whose preview streams. */
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [brokenPreviews, setBrokenPreviews] = useState<string[]>([]);

  const hasKey = Boolean(savedKey && savedKey.trim());

  useEffect(() => {
    let alive = true;
    void api.backgrounds
      .defaultFolder()
      .then((folder) => {
        if (alive) setDefaultBgFolder(folder);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => onIpc("motion-download-progress", (next) => setProgress(next)), []);

  const destPath = backgroundsFolder ?? (defaultBgFolder || null);
  const saveHint = destPath ? t("motionFinder.saveHintPath", { path: destPath }) : t("motionFinder.saveHint");

  async function handleSearch(): Promise<void> {
    const trimmed = query.trim();
    if (!trimmed || !hasKey) return;
    setSearching(true);
    setSearchError(null);
    setDownloadResult(null);
    try {
      const response = await api.motion.search(trimmed);
      setResults(response.results);
      setSelectedIds([]);
      setPreviewId(null);
      setBrokenPreviews([]);
    } catch (error) {
      setResults(null);
      setSelectedIds([]);
      setSearchError(describeError(error, t("motionFinder.searchFailed")));
    } finally {
      setSearching(false);
    }
  }

  function handleReset(): void {
    setQuery("");
    setSearchError(null);
    setResults(null);
    setSelectedIds([]);
    setDownloadResult(null);
  }

  function toggleSelection(id: string): void {
    setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  async function handleDownload(): Promise<void> {
    if (!results || selectedIds.length === 0 || downloading) return;
    const chosen = results.filter((item) => selectedIds.includes(item.id));
    if (chosen.length === 0) return;

    setDownloading(true);
    setProgress({ current: 1, total: chosen.length, percent: 0 });
    setDownloadResult(null);
    try {
      const res = await api.motion.download({
        items: chosen.map((item) => ({ id: item.id, title: item.title, downloadUrls: item.downloadUrls })),
      });
      setDownloadResult(res);
      if (res.savedPaths.length > 0) {
        toast.success(t("motionFinder.saved", { count: res.savedPaths.length }));
      } else if (res.skippedCount > 0) {
        toast.info(t("motionFinder.alreadySaved", { count: res.skippedCount }));
      }
      if (res.failedCount > 0) toast.danger(t("motionFinder.someFailed", { count: res.failedCount }));
    } catch (error) {
      toast.danger(describeError(error, t("motionFinder.downloadFailed")));
    } finally {
      setDownloading(false);
      setProgress(null);
    }
  }

  const busy = searching || downloading;
  const savedSummary = downloadResult
    ? [
        downloadResult.skippedCount > 0 ? t("motionFinder.alreadySaved", { count: downloadResult.skippedCount }) : null,
        downloadResult.failedCount > 0 ? t("motionFinder.someFailed", { count: downloadResult.failedCount }) : null,
        downloadResult.destFolder,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const downloadingLabel = progress
    ? t("motionFinder.downloadingProgress", { current: progress.current, total: progress.total })
    : t("motionFinder.downloading");

  return (
    <div className="flex flex-col gap-8">
      <FieldGroup description={t("motionFinder.sectionDesc")} title={t("motionFinder.groupTitle")}>
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-center gap-2">
            <Input
              aria-label={t("motionFinder.queryLabel")}
              className="flex-1"
              data-testid="motion-finder-query-input"
              disabled={busy || !hasKey}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && query.trim()) {
                  e.preventDefault();
                  void handleSearch();
                }
              }}
              placeholder={t("motionFinder.queryPlaceholder")}
              value={query}
            />
            <Button
              data-testid="motion-finder-search-btn"
              disabled={busy || !hasKey || !query.trim()}
              loading={searching}
              loadingLabel={t("motionFinder.searching")}
              onClick={() => void handleSearch()}
              variant="outline"
            >
              <Icon name="search" />
              {t("motionFinder.search")}
            </Button>
            <Button
              aria-label={t("motionFinder.clear")}
              data-testid="motion-finder-reset-btn"
              disabled={busy || (!query && !results && !searchError && !downloadResult)}
              onClick={handleReset}
              title={t("motionFinder.clear")}
              variant="outline"
            >
              <Icon name="refresh" />
            </Button>
          </div>
          {searchError ? <p className="text-xs text-danger-ink">{searchError}</p> : null}
          {!hasKey ? (
            <div className="flex items-center justify-between gap-3">
              <Caption data-testid="motion-finder-key-required">{t("motionFinder.keyRequired")}</Caption>
              <Button onClick={() => openSettings("images")} size="sm" variant="outline">
                <Icon name="image" />
                {t("motionFinder.keyOpen")}
              </Button>
            </div>
          ) : null}
        </div>

        <FieldRow description={saveHint} label={t("motionFinder.destinationLabel")}>
          {/* One fixed choice, shown in the same control as Image Finder's so the panels read alike. */}
          <Segmented
            className="w-32"
            label={t("motionFinder.destinationLabel")}
            onChange={() => undefined}
            options={[{ icon: "layers", label: t("motionFinder.destBackgrounds"), value: "backgrounds" }]}
            value="backgrounds"
          />
        </FieldRow>

        {results !== null && results.length === 0 ? (
          <div className="flex flex-col gap-1 border-t border-border p-4" data-testid="motion-finder-no-results">
            <p className="text-sm font-medium text-foreground">{t("motionFinder.noResultsTitle")}</p>
            <Caption>{t("motionFinder.noResultsHint")}</Caption>
          </div>
        ) : null}

        {results !== null && results.length > 0 ? (
          <div className="flex flex-col gap-3 border-t border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Caption>{t("motionFinder.resultsHeading", { count: results.length })}</Caption>
              <div className="flex items-center gap-2">
                <Button
                  disabled={downloading || selectedIds.length === results.length}
                  onClick={() => setSelectedIds(results.map((item) => item.id))}
                  size="xs"
                  variant="ghost"
                >
                  {t("motionFinder.selectAll")}
                </Button>
                {selectedIds.length > 0 ? (
                  <Button disabled={downloading} onClick={() => setSelectedIds([])} size="xs" variant="ghost">
                    {t("motionFinder.clearSelection")}
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {results.map((item) => {
                const selected = selectedIds.includes(item.id);
                const playing = previewId === item.id && item.previewUrl !== null && !brokenPreviews.includes(item.id);
                const duration = formatClipDuration(item.durationSeconds);
                const details = [
                  item.creator ? t("motionFinder.byCreator", { name: item.creator }) : t("motionFinder.providedBy"),
                  `${item.width}×${item.height}`,
                  formatMegabytes(item.sizeBytes),
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <button
                    aria-pressed={selected}
                    className={cn(
                      "flex flex-col overflow-hidden rounded-md border text-left transition-colors outline-none focus:outline-none focus-visible:outline-none",
                      selected
                        ? "border-accent bg-accent/10 ring-1 ring-accent"
                        : "border-border bg-surface-1 hover:border-border-light hover:bg-surface-2",
                    )}
                    data-testid="motion-finder-item"
                    key={item.id}
                    onBlur={() => setPreviewId((current) => (current === item.id ? null : current))}
                    onClick={() => toggleSelection(item.id)}
                    onFocus={() => setPreviewId(item.id)}
                    onMouseEnter={() => setPreviewId(item.id)}
                    onMouseLeave={() => setPreviewId((current) => (current === item.id ? null : current))}
                    type="button"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-black">
                      {item.thumbnailDataUrl ? (
                        <img alt={item.title} className="size-full object-cover" src={item.thumbnailDataUrl} />
                      ) : (
                        <div className="flex size-full items-center justify-center text-muted-foreground">
                          <Icon className="size-6" name="video" />
                        </div>
                      )}
                      {playing && item.previewUrl ? (
                        // Mounted only while hovered or focused, so one clip streams at a time and
                        // leaving the tile stops it; the still stays underneath until frames arrive.
                        <video
                          aria-hidden="true"
                          autoPlay
                          className="absolute inset-0 size-full object-cover"
                          data-testid="motion-finder-preview"
                          loop
                          muted
                          onError={() => setBrokenPreviews((current) => [...current, item.id])}
                          playsInline
                          src={item.previewUrl}
                        />
                      ) : item.previewUrl ? (
                        <span className="absolute top-2 left-2 inline-flex size-6 items-center justify-center rounded-full bg-black/60 text-white">
                          <Icon className="size-3.5" name="play" />
                        </span>
                      ) : null}
                      {selected ? (
                        <span className="absolute top-2 right-2 inline-flex size-6 items-center justify-center rounded-full bg-accent text-accent-foreground shadow">
                          <Icon className="size-3.5" name="check" />
                        </span>
                      ) : null}
                      {duration ? (
                        <span className="absolute right-1 bottom-1 rounded-sm bg-black/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
                          {duration}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex min-w-0 flex-col gap-0.5 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-medium text-foreground">{item.title}</p>
                        {selected ? <Badge variant="blue">{t("motionFinder.selectedBadge")}</Badge> : null}
                      </div>
                      <Caption className="truncate">{details}</Caption>
                    </div>
                  </button>
                );
              })}
            </div>
            <Caption>{t("motionFinder.providedBy")}</Caption>
          </div>
        ) : null}

        {downloading ? (
          <div className="p-4" data-testid="motion-finder-progress">
            <ProgressMeter
              aria-label={downloadingLabel}
              label={downloadingLabel}
              readout={`${progress?.percent ?? 0}%`}
              value={(progress?.percent ?? 0) / 100}
            />
          </div>
        ) : null}

        {downloadResult ? (
          <FieldRow
            data-testid="motion-finder-saved-row"
            description={savedSummary}
            label={t("motionFinder.saved", { count: downloadResult.savedPaths.length })}
          >
            <Button onClick={() => void api.images.openFolder("backgrounds")} size="sm" variant="outline">
              <Icon name="folderOpen" />
              {t("motionFinder.openFolder")}
            </Button>
          </FieldRow>
        ) : null}

        <div className="flex items-center justify-end gap-2 px-4 py-3">
          <Button
            data-testid="motion-finder-download-btn"
            disabled={!results || selectedIds.length === 0 || downloading}
            loading={downloading}
            loadingLabel={downloadingLabel}
            onClick={() => void handleDownload()}
            variant="primary"
          >
            <Icon name="download" />
            {selectedIds.length > 0
              ? t("motionFinder.downloadSelected", { count: selectedIds.length })
              : t("motionFinder.downloadIdle")}
          </Button>
        </div>
      </FieldGroup>
    </div>
  );
}
