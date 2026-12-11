import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@renderer/lib/i18n/i18n-provider";
import { Badge, Button, Caption, FieldGroup, FieldRow, Icon, Input, Textarea } from "@renderer/components/ui";
import { api } from "@renderer/lib/api";
import { onIpc } from "@renderer/lib/ipc";
import { toast } from "@renderer/lib/toast";
import { cn, describeError } from "@renderer/lib/utils";
import { useUiStore } from "@renderer/stores/ui.store";
import { cleanChordSheetToLyrics } from "@shared/lyrics-cleaner";
import {
  DEFAULT_LYRICS_BROWSER_STATUS,
  type LyricsBrowserStatus,
  type LyricsSearchCandidate,
  type LyricsSearchMode,
} from "@shared/types/lyrics";

function formatDuration(seconds: number | null): string | null {
  if (seconds === null || seconds <= 0) return null;
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/** Settings › Lyrics Finder: automatic background lyric search with top-10 preview, UG fallback, and New Song handoff. */
export function LyricsSection() {
  const t = useI18n().t;
  const openNewSongWithDraft = useUiStore((s) => s.openNewSongWithDraft);
  const [titleQuery, setTitleQuery] = useState("");
  const [snippetQuery, setSnippetQuery] = useState("");

  const [autoSearching, setAutoSearching] = useState(false);
  const [autoError, setAutoError] = useState<string | null>(null);
  const [searchedMode, setSearchedMode] = useState<LyricsSearchMode | null>(null);
  const [results, setResults] = useState<LyricsSearchCandidate[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [openingBrowser, setOpeningBrowser] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [browserStatus, setBrowserStatus] = useState<LyricsBrowserStatus>(DEFAULT_LYRICS_BROWSER_STATUS);

  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteArtist, setPasteArtist] = useState("");
  const [pasteRaw, setPasteRaw] = useState("");

  useEffect(() => {
    const stop = onIpc("lyrics-browser-status", setBrowserStatus);
    void api.lyrics
      .status()
      .then(setBrowserStatus)
      .catch(() => undefined);
    return stop;
  }, []);

  const titleTrimmed = titleQuery.trim();
  const snippetTrimmed = snippetQuery.trim();
  const activeMode: LyricsSearchMode | null = titleTrimmed ? "title" : snippetTrimmed ? "snippet" : null;
  const activeQuery = titleTrimmed || snippetTrimmed;

  const selectedCandidate = useMemo(
    () => results?.find((item) => item.id === selectedId) ?? results?.[0] ?? null,
    [results, selectedId],
  );

  const cleanedPaste = useMemo(() => {
    if (!pasteRaw.trim()) return null;
    const result = cleanChordSheetToLyrics(pasteRaw);
    return result.lyrics ? result : null;
  }, [pasteRaw]);

  async function handleAutoSearch(): Promise<void> {
    if (!activeMode || !activeQuery) return;
    setAutoSearching(true);
    setAutoError(null);
    setSearchedMode(activeMode);
    try {
      const response = await api.lyrics.search({ mode: activeMode, query: activeQuery });
      setResults(response.results);
      setSelectedId(response.results[0]?.id ?? null);
    } catch (error) {
      setResults(null);
      setSelectedId(null);
      setAutoError(describeError(error, t("lyricsFinder.searchFailed")));
    } finally {
      setAutoSearching(false);
    }
  }

  async function handleOpenUgBrowser(): Promise<void> {
    if (!activeMode || !activeQuery) return;
    setOpeningBrowser(true);
    try {
      const next = await api.lyrics.openSearch({ mode: activeMode, query: activeQuery });
      setBrowserStatus(next);
    } catch (error) {
      toast.danger(describeError(error, t("lyricsFinder.searchFailed")));
    } finally {
      setOpeningBrowser(false);
    }
  }

  async function handleScanPage(): Promise<void> {
    setScanning(true);
    try {
      const next = await api.lyrics.scanPage();
      setBrowserStatus(next);
    } catch (error) {
      toast.danger(describeError(error, t("lyricsFinder.scanFailed")));
    } finally {
      setScanning(false);
    }
  }

  function handleClearSearch(): void {
    setTitleQuery("");
    setSnippetQuery("");
    setAutoError(null);
    setSearchedMode(null);
    setResults(null);
    setSelectedId(null);
    if (browserStatus.open) {
      void api.lyrics.closeBrowser().catch(() => undefined);
    } else {
      setBrowserStatus(DEFAULT_LYRICS_BROWSER_STATUS);
    }
  }

  function importToNewSong(title: string, artist: string | null, lyrics: string): void {
    if (browserStatus.open) {
      void api.lyrics.closeBrowser().catch(() => undefined);
    }
    openNewSongWithDraft({
      title: title.trim(),
      authors: artist?.trim() ?? "",
      lyrics,
    });
  }

  const extracted = browserStatus.extracted;
  const busy = autoSearching || openingBrowser;

  return (
    <div className="flex flex-col gap-8">
      <FieldGroup description={t("lyricsFinder.autoSearchGroupDesc")} title={t("lyricsFinder.autoSearchGroupTitle")}>
        <FieldRow description={t("lyricsFinder.titleInputDesc")} label={t("lyricsFinder.titleInputLabel")}>
          <Input
            aria-label={t("lyricsFinder.titleInputLabel")}
            className="w-72"
            data-testid="lyrics-title-input"
            disabled={snippetTrimmed.length > 0 || busy}
            onChange={(e) => setTitleQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && titleTrimmed) {
                e.preventDefault();
                void handleAutoSearch();
              }
            }}
            placeholder={t("lyricsFinder.titlePlaceholder")}
            value={titleQuery}
          />
        </FieldRow>

        <FieldRow description={t("lyricsFinder.snippetInputDesc")} label={t("lyricsFinder.snippetInputLabel")}>
          <Input
            aria-label={t("lyricsFinder.snippetInputLabel")}
            className="w-72"
            data-testid="lyrics-snippet-input"
            disabled={titleTrimmed.length > 0 || busy}
            onChange={(e) => setSnippetQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && snippetTrimmed) {
                e.preventDefault();
                void handleAutoSearch();
              }
            }}
            placeholder={t("lyricsFinder.snippetPlaceholder")}
            value={snippetQuery}
          />
        </FieldRow>

        <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3">
          <Button
            aria-label={t("lyricsFinder.clear")}
            data-testid="lyrics-reset-btn"
            disabled={!titleQuery && !snippetQuery && !results && !autoError && !browserStatus.open && !extracted}
            onClick={handleClearSearch}
            title={t("lyricsFinder.clear")}
            variant="outline"
          >
            <Icon name="refresh" />
          </Button>
          {browserStatus.open ? (
            <>
              <Button onClick={() => void api.lyrics.closeBrowser()} variant="ghost">
                {t("lyricsFinder.closeBrowser")}
              </Button>
              <Button
                disabled={browserStatus.loading || scanning}
                loading={scanning}
                loadingLabel={t("lyricsFinder.scanning")}
                onClick={() => void handleScanPage()}
                variant="outline"
              >
                <Icon name="search" />
                {t("lyricsFinder.scanPage")}
              </Button>
            </>
          ) : null}
          <Button
            data-testid="lyrics-search-btn"
            disabled={!activeQuery || busy}
            loading={openingBrowser}
            loadingLabel={t("lyricsFinder.opening")}
            onClick={() => void handleOpenUgBrowser()}
            variant="outline"
          >
            {t("lyricsFinder.openUgFallback")}
          </Button>
          <Button
            data-testid="lyrics-auto-search-btn"
            disabled={!activeQuery || busy}
            loading={autoSearching}
            loadingLabel={t("lyricsFinder.searching")}
            onClick={() => void handleAutoSearch()}
            variant="primary"
          >
            <Icon name="search" />
            {t("lyricsFinder.searchLyrics")}
          </Button>
        </div>

        {autoError ? <div className="border-t border-border px-4 py-3 text-xs text-danger-ink">{autoError}</div> : null}

        {results !== null && results.length === 0 ? (
          <div className="flex flex-col gap-2 border-t border-border p-4" data-testid="lyrics-no-results">
            <p className="text-sm font-medium text-foreground">{t("lyricsFinder.noResultsTitle")}</p>
            <Caption>
              {searchedMode === "snippet" ? t("lyricsFinder.noResultsHintSnippet") : t("lyricsFinder.noResultsHintTitle")}
            </Caption>
          </div>
        ) : null}

        {results !== null && results.length > 0 ? (
          <div className="flex flex-col gap-3 border-t border-border p-4">
            <Caption>{t("lyricsFinder.resultsHeading", { count: results.length })}</Caption>
            <div className="flex max-h-60 flex-col divide-y divide-border overflow-y-auto rounded-md border border-border bg-surface-1">
              {results.map((item) => {
                const active = selectedCandidate?.id === item.id;
                const dur = formatDuration(item.durationSeconds);
                return (
                  <button
                    aria-pressed={active}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors outline-none focus:outline-none focus-visible:outline-none",
                      active ? "bg-accent/15 text-foreground" : "hover:bg-surface-2 text-foreground",
                    )}
                    data-testid="lyrics-result-item"
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    type="button"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{item.title}</p>
                      <Caption className="block truncate">
                        {[item.artist, item.album, dur].filter(Boolean).join(" · ")}
                      </Caption>
                    </div>
                    <Badge variant={active ? "blue" : "neutral"}>
                      {t("lyricsFinder.sectionsBadge", { count: item.sectionsCount })}
                    </Badge>
                  </button>
                );
              })}
            </div>

            {selectedCandidate ? (
              <div
                className="flex flex-col gap-3 rounded-md border border-border bg-surface-2 p-3"
                data-testid="lyrics-selected-preview"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-foreground">{selectedCandidate.title}</p>
                      <Badge variant="blue">
                        {t("lyricsFinder.sectionsBadge", { count: selectedCandidate.sectionsCount })}
                      </Badge>
                    </div>
                    <Caption className="mt-0.5 block truncate">{selectedCandidate.artist}</Caption>
                  </div>
                  <Button
                    data-testid="lyrics-import-selected-btn"
                    onClick={() =>
                      importToNewSong(selectedCandidate.title, selectedCandidate.artist, selectedCandidate.lyrics)
                    }
                    size="sm"
                    variant="primary"
                  >
                    <Icon name="add" />
                    {t("lyricsFinder.importSelected")}
                  </Button>
                </div>
                <div className="rounded border border-border bg-surface-1 px-3 py-2">
                  <Caption className="mb-1 block font-medium">{t("lyricsFinder.selectedPreviewTitle")}</Caption>
                  <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap font-sans text-xs text-foreground">
                    {selectedCandidate.lyrics}
                  </pre>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {browserStatus.open ? (
          <div className="flex flex-col gap-2 border-t border-border px-4 py-3">
            <Caption>
              {browserStatus.loading ? t("lyricsFinder.browserLoading") : t("lyricsFinder.browserHint")}
            </Caption>
            {browserStatus.error && !extracted ? (
              <p className="text-xs text-muted-foreground">{browserStatus.error}</p>
            ) : null}
          </div>
        ) : null}

        {extracted ? (
          <div className="flex flex-col gap-3 border-t border-border p-4" data-testid="lyrics-extracted-card">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-semibold text-foreground">{extracted.title}</p>
                  <Badge variant="blue">
                    {t("lyricsFinder.sectionsBadge", { count: extracted.sectionsCount })}
                  </Badge>
                </div>
                {extracted.artist ? <Caption className="mt-0.5 block truncate">{extracted.artist}</Caption> : null}
              </div>
              <Button
                data-testid="lyrics-import-extracted-btn"
                onClick={() => importToNewSong(extracted.title, extracted.artist, extracted.lyrics)}
                size="sm"
                variant="primary"
              >
                <Icon name="add" />
                {t("lyricsFinder.openInEditor")}
              </Button>
            </div>
            {extracted.firstVersePreview ? (
              <div className="rounded-md border border-border bg-surface-2 px-3 py-2">
                <Caption className="mb-1 block font-medium">{t("lyricsFinder.firstVerseLabel")}</Caption>
                <pre className="whitespace-pre-wrap font-sans text-xs text-foreground">
                  {extracted.firstVersePreview}
                </pre>
              </div>
            ) : null}
          </div>
        ) : null}
      </FieldGroup>

      <FieldGroup description={t("lyricsFinder.pasteGroupDesc")} title={t("lyricsFinder.pasteGroupTitle")}>
        <div className="flex flex-col gap-3 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              aria-label={t("lyricsFinder.pasteTitleLabel")}
              data-testid="lyrics-paste-title"
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder={t("lyricsFinder.pasteTitlePlaceholder")}
              value={pasteTitle}
            />
            <Input
              aria-label={t("lyricsFinder.pasteArtistLabel")}
              data-testid="lyrics-paste-artist"
              onChange={(e) => setPasteArtist(e.target.value)}
              placeholder={t("lyricsFinder.pasteArtistPlaceholder")}
              value={pasteArtist}
            />
          </div>
          <Textarea
            aria-label={t("lyricsFinder.pasteRawLabel")}
            className="min-h-40 font-mono text-xs"
            data-testid="lyrics-paste-input"
            onChange={(e) => setPasteRaw(e.target.value)}
            placeholder={t("lyricsFinder.pasteRawPlaceholder")}
            value={pasteRaw}
          />
          {cleanedPaste ? (
            <div className="flex flex-col gap-2 rounded-md border border-border bg-surface-2 p-3" data-testid="lyrics-paste-preview">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">{t("lyricsFinder.cleanedPreviewTitle")}</span>
                <Badge variant="blue">
                  {t("lyricsFinder.sectionsBadge", { count: cleanedPaste.sectionsCount })}
                </Badge>
              </div>
              <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap font-sans text-xs text-foreground">
                {cleanedPaste.lyrics}
              </pre>
            </div>
          ) : null}
          <div className="flex items-center justify-end gap-2">
            {pasteRaw || pasteTitle || pasteArtist ? (
              <Button
                onClick={() => {
                  setPasteTitle("");
                  setPasteArtist("");
                  setPasteRaw("");
                }}
                size="sm"
                variant="ghost"
              >
                {t("lyricsFinder.clear")}
              </Button>
            ) : null}
            <Button
              data-testid="lyrics-paste-import-btn"
              disabled={!cleanedPaste}
              onClick={() =>
                cleanedPaste &&
                importToNewSong(pasteTitle.trim() || t("lyricsFinder.untitledSong"), pasteArtist.trim() || null, cleanedPaste.lyrics)
              }
              variant="primary"
            >
              <Icon name="add" />
              {t("lyricsFinder.openInEditor")}
            </Button>
          </div>
        </div>
      </FieldGroup>
    </div>
  );
}
