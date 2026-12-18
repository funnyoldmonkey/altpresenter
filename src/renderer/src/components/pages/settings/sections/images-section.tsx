import { useEffect, useState } from "react";
import { useI18n } from "@renderer/lib/i18n/i18n-provider";
import { Badge, Button, Caption, FieldGroup, FieldRow, Icon, Input, Segmented } from "@renderer/components/ui";
import { api } from "@renderer/lib/api";
import { toast } from "@renderer/lib/toast";
import { cn, describeError } from "@renderer/lib/utils";
import { useSettingsStore } from "@renderer/stores/settings.store";
import { normalizePixabayKey } from "@shared/image-finder-utils";
import type { ImageDestination, ImageDownloadResult, ImageSearchItem } from "@shared/types/images";

/** Settings › Image Finder: search Pixabay with the operator's own key, select one or more
 *  photos, and save them into the Images or the Backgrounds folder. */
export function ImagesSection() {
  const { t } = useI18n();
  const defaultFolders = useSettingsStore((s) => s.settings["files.defaultFolders"]);
  const backgroundsFolder = useSettingsStore((s) => s.settings["backgrounds.folder"]);
  const savedKey = useSettingsStore((s) => s.settings["images.pixabayKey"]);
  const updateSettings = useSettingsStore((s) => s.update);
  const [systemImageFolder, setSystemImageFolder] = useState<string>("");
  const [defaultBgFolder, setDefaultBgFolder] = useState<string>("");

  const [keyDraft, setKeyDraft] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<ImageSearchItem[] | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [destination, setDestination] = useState<ImageDestination>("images");
  const [downloading, setDownloading] = useState(false);
  const [downloadResult, setDownloadResult] = useState<ImageDownloadResult | null>(null);

  const hasCustomKey = Boolean(savedKey && savedKey.trim());

  useEffect(() => {
    let alive = true;
    void api.files
      .systemFolders()
      .then((folders) => {
        if (alive) setSystemImageFolder(folders.image);
      })
      .catch(() => undefined);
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

  const destPath =
    destination === "backgrounds"
      ? (backgroundsFolder ?? (defaultBgFolder || null))
      : (defaultFolders.image ?? (systemImageFolder || null));

  const saveHint = destPath
    ? t(destination === "backgrounds" ? "imageFinder.saveHintBackgroundsPath" : "imageFinder.saveHintImagesPath", {
        path: destPath,
      })
    : t(destination === "backgrounds" ? "imageFinder.saveHintBackgrounds" : "imageFinder.saveHintImages");

  async function saveKey(next: string | null): Promise<void> {
    setSavingKey(true);
    try {
      await updateSettings({ "images.pixabayKey": next });
      setKeyDraft("");
      toast.success(
        next ? t("imageFinder.keySaved") : "Restored built-in default Pixabay API key.",
      );
    } catch (error) {
      toast.danger(describeError(error, t("imageFinder.searchFailed")));
    } finally {
      setSavingKey(false);
    }
  }

  async function handleSearch(): Promise<void> {
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearching(true);
    setSearchError(null);
    setDownloadResult(null);
    try {
      const response = await api.images.search(trimmed);
      setResults(response.results);
      setSelectedIds([]);
    } catch (error) {
      setResults(null);
      setSelectedIds([]);
      setSearchError(describeError(error, t("imageFinder.searchFailed")));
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
    setDownloadResult(null);
    try {
      const res = await api.images.download({
        destination,
        items: chosen.map((item) => ({ id: item.id, title: item.title, downloadUrls: item.downloadUrls })),
      });
      setDownloadResult(res);
      if (res.savedPaths.length > 0) {
        toast.success(
          t(res.destination === "backgrounds" ? "imageFinder.savedBackgrounds" : "imageFinder.savedImages", {
            count: res.savedPaths.length,
          }),
        );
      } else if (res.skippedCount > 0) {
        toast.info(t("imageFinder.alreadySaved", { count: res.skippedCount }));
      }
      if (res.failedCount > 0) toast.danger(t("imageFinder.someFailed", { count: res.failedCount }));
    } catch (error) {
      toast.danger(describeError(error, t("imageFinder.downloadFailed")));
    } finally {
      setDownloading(false);
    }
  }

  const busy = searching || downloading;
  const draftKey = normalizePixabayKey(keyDraft);
  const savedSummary = downloadResult
    ? [
        downloadResult.skippedCount > 0 ? t("imageFinder.alreadySaved", { count: downloadResult.skippedCount }) : null,
        downloadResult.failedCount > 0 ? t("imageFinder.someFailed", { count: downloadResult.failedCount }) : null,
        downloadResult.destFolder,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <div className="flex flex-col gap-8">
      {/* The one key both finders search with: on top, once (owner, 2026-12-18). */}
      <FieldGroup description={t("imageFinder.keyGroupDesc")} title={t("imageFinder.keyGroupTitle")}>
        <div className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-foreground">{t("imageFinder.keyLabel")}</span>
              <Badge data-testid="image-finder-key-badge" variant={hasCustomKey ? "blue" : "neutral"}>
                {hasCustomKey ? "Custom key" : "Built-in default"}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hasCustomKey ? (
                <Button
                  data-testid="image-finder-key-clear-btn"
                  disabled={savingKey || busy}
                  onClick={() => void saveKey(null)}
                  size="sm"
                  variant="outline"
                >
                  <Icon name="restart" />
                  Restore default
                </Button>
              ) : null}
              <Button
                onClick={() =>
                  void api.images.openKeyPage().catch((error: unknown) => console.warn("[images] key page", error))
                }
                size="sm"
                variant="ghost"
              >
                {t("imageFinder.keyGet")}
              </Button>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            AltPresenter includes a built-in default Pixabay key so search works right away, or you can save your own free key.
          </p>

          <div className="flex items-center gap-2">
            <Input
              aria-label={t("imageFinder.keyLabel")}
              autoComplete="off"
              className="flex-1"
              data-testid="image-finder-key-input"
              disabled={savingKey}
              onChange={(e) => setKeyDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && draftKey) {
                  e.preventDefault();
                  void saveKey(draftKey);
                }
              }}
              placeholder={
                hasCustomKey
                  ? "Custom key active (enter a new key to replace it)"
                  : "Using built-in default key (optional: paste your own Pixabay key)"
              }
              spellCheck={false}
              type="password"
              value={keyDraft}
            />
            <Button
              data-testid="image-finder-key-save-btn"
              disabled={savingKey || !draftKey}
              onClick={() => void saveKey(draftKey)}
              size="sm"
              variant="primary"
            >
              {t("imageFinder.keySave")}
            </Button>
          </div>
        </div>
      </FieldGroup>

      <FieldGroup description={t("imageFinder.sectionDesc")} title={t("imageFinder.groupTitle")}>
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-center gap-2">
            <Input
              aria-label={t("imageFinder.queryLabel")}
              className="flex-1"
              data-testid="image-finder-query-input"
              disabled={busy}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && query.trim()) {
                  e.preventDefault();
                  void handleSearch();
                }
              }}
              placeholder={t("imageFinder.queryPlaceholder")}
              value={query}
            />
            <Button
              data-testid="image-finder-search-btn"
              disabled={busy || !query.trim()}
              loading={searching}
              loadingLabel={t("imageFinder.searching")}
              onClick={() => void handleSearch()}
              variant="outline"
            >
              <Icon name="search" />
              {t("imageFinder.search")}
            </Button>
            <Button
              aria-label={t("imageFinder.clear")}
              data-testid="image-finder-reset-btn"
              disabled={busy || (!query && !results && !searchError && !downloadResult)}
              onClick={handleReset}
              title={t("imageFinder.clear")}
              variant="outline"
            >
              <Icon name="refresh" />
            </Button>
          </div>
          {searchError ? <p className="text-xs text-danger-ink">{searchError}</p> : null}
        </div>

        <FieldRow description={saveHint} label={t("imageFinder.destinationLabel")}>
          <Segmented
            className="w-64"
            label={t("imageFinder.destinationLabel")}
            onChange={(next) => {
              setDestination(next);
              setDownloadResult(null);
            }}
            options={[
              { icon: "image", label: t("imageFinder.destImages"), value: "images" },
              { icon: "layers", label: t("imageFinder.destBackgrounds"), value: "backgrounds" },
            ]}
            value={destination}
          />
        </FieldRow>

        {results !== null && results.length === 0 ? (
          <div className="flex flex-col gap-1 border-t border-border p-4" data-testid="image-finder-no-results">
            <p className="text-sm font-medium text-foreground">{t("imageFinder.noResultsTitle")}</p>
            <Caption>{t("imageFinder.noResultsHint")}</Caption>
          </div>
        ) : null}

        {results !== null && results.length > 0 ? (
          <div className="flex flex-col gap-3 border-t border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Caption>{t("imageFinder.resultsHeading", { count: results.length })}</Caption>
              <div className="flex items-center gap-2">
                <Button
                  disabled={downloading || selectedIds.length === results.length}
                  onClick={() => setSelectedIds(results.map((item) => item.id))}
                  size="xs"
                  variant="ghost"
                >
                  {t("imageFinder.selectAll")}
                </Button>
                {selectedIds.length > 0 ? (
                  <Button disabled={downloading} onClick={() => setSelectedIds([])} size="xs" variant="ghost">
                    {t("imageFinder.clearSelection")}
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {results.map((item) => {
                const selected = selectedIds.includes(item.id);
                const resolution = item.width && item.height ? `${item.width}×${item.height}` : null;
                return (
                  <button
                    aria-pressed={selected}
                    className={cn(
                      "flex flex-col overflow-hidden rounded-md border text-left transition-colors outline-none focus:outline-none focus-visible:outline-none",
                      selected
                        ? "border-accent bg-accent/10 ring-1 ring-accent"
                        : "border-border bg-surface-1 hover:border-border-light hover:bg-surface-2",
                    )}
                    data-testid="image-finder-item"
                    key={item.id}
                    onClick={() => toggleSelection(item.id)}
                    type="button"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-black">
                      {item.thumbnailDataUrl ? (
                        <img alt={item.title} className="size-full object-cover" src={item.thumbnailDataUrl} />
                      ) : (
                        <div className="flex size-full items-center justify-center text-muted-foreground">
                          <Icon className="size-6" name="image" />
                        </div>
                      )}
                      {selected ? (
                        <span className="absolute top-2 right-2 inline-flex size-6 items-center justify-center rounded-full bg-accent text-accent-foreground shadow">
                          <Icon className="size-3.5" name="check" />
                        </span>
                      ) : null}
                      {resolution ? (
                        <span className="absolute right-1 bottom-1 rounded-sm bg-black/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
                          {resolution}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex min-w-0 flex-col gap-0.5 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-medium text-foreground">{item.title}</p>
                        {selected ? <Badge variant="blue">{t("imageFinder.selectedBadge")}</Badge> : null}
                      </div>
                      <Caption className="truncate">
                        {item.creator ? t("imageFinder.byCreator", { name: item.creator }) : t("imageFinder.providedBy")}
                      </Caption>
                    </div>
                  </button>
                );
              })}
            </div>
            <Caption>{t("imageFinder.providedBy")}</Caption>
          </div>
        ) : null}

        {downloadResult ? (
          <FieldRow
            data-testid="image-finder-saved-row"
            description={savedSummary}
            label={t(
              downloadResult.destination === "backgrounds" ? "imageFinder.savedBackgrounds" : "imageFinder.savedImages",
              { count: downloadResult.savedPaths.length },
            )}
          >
            <Button onClick={() => void api.images.openFolder(downloadResult.destination)} size="sm" variant="outline">
              <Icon name="folderOpen" />
              {t("imageFinder.openFolder")}
            </Button>
          </FieldRow>
        ) : null}

        <div className="flex items-center justify-end gap-2 px-4 py-3">
          <Button
            data-testid="image-finder-download-btn"
            disabled={!results || selectedIds.length === 0 || downloading}
            loading={downloading}
            loadingLabel={t("imageFinder.downloading")}
            onClick={() => void handleDownload()}
            variant="primary"
          >
            <Icon name="download" />
            {selectedIds.length > 0
              ? t("imageFinder.downloadSelected", { count: selectedIds.length })
              : t("imageFinder.downloadIdle")}
          </Button>
        </div>
      </FieldGroup>
    </div>
  );
}
