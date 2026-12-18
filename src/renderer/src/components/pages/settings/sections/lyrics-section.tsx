import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@renderer/lib/i18n/i18n-provider";
import { Badge, Button, Caption, FieldGroup, FieldRow, Icon, Input, Textarea } from "@renderer/components/ui";
import { api } from "@renderer/lib/api";
import { onIpc } from "@renderer/lib/ipc";
import { toast } from "@renderer/lib/toast";
import { cn, describeError } from "@renderer/lib/utils";
import { useUiStore } from "@renderer/stores/ui.store";
import { cleanChordSheetToLyrics } from "@shared/lyrics-cleaner";
import { chordSheetFromRaw } from "@shared/chord-sheet";
import {
  DEFAULT_LYRICS_BROWSER_STATUS,
  type LyricsBrowserStatus,
  type LyricsExtractedSong,
  type LyricsSearchCandidate,
  type LyricsSearchMode,
} from "@shared/types/lyrics";

function formatCandidateMeta(item: LyricsSearchCandidate): string {
  return [
    item.artist,
    item.rating !== null ? `★${item.rating.toFixed(1)}` : null,
    item.votes !== null ? `${item.votes} ${item.votes === 1 ? "vote" : "votes"}` : null,
    item.version !== null ? `v${item.version}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Settings › Lyrics Finder: Ultimate Guitar background title search, web lyrics browser fallback, and New Song handoff. */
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
  const [fetchedTabs, setFetchedTabs] = useState<Record<string, LyricsExtractedSong>>({});
  const [fetchingTabUrl, setFetchingTabUrl] = useState<string | null>(null);
  const [fetchTabError, setFetchTabError] = useState<string | null>(null);
  const fetchTabReqRef = useRef(0);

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
  const selectedExtracted = selectedCandidate ? (fetchedTabs[selectedCandidate.tabUrl] ?? null) : null;

  const cleanedPaste = useMemo(() => {
    if (!pasteRaw.trim()) return null;
    const result = cleanChordSheetToLyrics(pasteRaw);
    return result.lyrics ? result : null;
  }, [pasteRaw]);

  async function loadCandidateLyrics(candidate: LyricsSearchCandidate): Promise<void> {
    setSelectedId(candidate.id);
    setFetchTabError(null);
    if (fetchedTabs[candidate.tabUrl]) {
      setFetchingTabUrl(null);
      return;
    }

    const reqId = ++fetchTabReqRef.current;
    setFetchingTabUrl(candidate.tabUrl);
    try {
      const extractedSong = await api.lyrics.fetchTab(candidate.tabUrl);
      if (fetchTabReqRef.current !== reqId) return;
      setFetchedTabs((prev) => ({ ...prev, [candidate.tabUrl]: extractedSong }));
    } catch (error) {
      if (fetchTabReqRef.current !== reqId) return;
      setFetchTabError(describeError(error, "Could not load lyrics from this Ultimate Guitar chart."));
    } finally {
      if (fetchTabReqRef.current === reqId) {
        setFetchingTabUrl(null);
      }
    }
  }

  async function handleAutoSearch(): Promise<void> {
    if (activeMode !== "title" || !activeQuery) return;
    setAutoSearching(true);
    setAutoError(null);
    setFetchTabError(null);
    setSearchedMode("title");
    fetchTabReqRef.current += 1;
    setFetchingTabUrl(null);
    try {
      const response = await api.lyrics.search({ mode: "title", query: activeQuery });
      setResults(response.results);
      const first = response.results[0] ?? null;
      setSelectedId(first?.id ?? null);
      if (first) {
        void loadCandidateLyrics(first);
      }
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
    setFetchingTabUrl(null);
    setFetchTabError(null);
    fetchTabReqRef.current += 1;
    if (browserStatus.open) {
      void api.lyrics.closeBrowser().catch(() => undefined);
    } else {
      setBrowserStatus(DEFAULT_LYRICS_BROWSER_STATUS);
    }
  }

  /** `chords`: the page's chord sheet, kept for the Worship Team once this song is saved (owner, 2026-12-18). */
  function importToNewSong(
    title: string,
    artist: string | null,
    lyrics: string,
    chords: { sheet: string | null | undefined; sourceUrl: string | null } = { sheet: null, sourceUrl: null },
  ): void {
    if (browserStatus.open) {
      void api.lyrics.closeBrowser().catch(() => undefined);
    }
    openNewSongWithDraft(
      {
        title: title.trim(),
        authors: artist?.trim() ?? "",
        lyrics,
      },
      chords.sheet ? { sheet: chords.sheet, sourceUrl: chords.sourceUrl } : null,
    );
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
                void handleOpenUgBrowser();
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
          {activeMode === "snippet" ? (
            <Button
              data-testid="lyrics-search-btn"
              disabled={!activeQuery || busy}
              loading={openingBrowser}
              loadingLabel={t("lyricsFinder.opening")}
              onClick={() => void handleOpenUgBrowser()}
              variant="primary"
            >
              <Icon name="search" />
              Search in Browser
            </Button>
          ) : (
            <>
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
            </>
          )}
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
                const cachedSong = fetchedTabs[item.tabUrl];
                const meta = formatCandidateMeta(item);
                return (
                  <button
                    aria-pressed={active}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors outline-none focus:outline-none focus-visible:outline-none",
                      active ? "bg-accent/15 text-foreground" : "hover:bg-surface-2 text-foreground",
                    )}
                    data-testid="lyrics-result-item"
                    key={item.id}
                    onClick={() => void loadCandidateLyrics(item)}
                    type="button"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{item.title}</p>
                      {meta ? <Caption className="block truncate">{meta}</Caption> : null}
                    </div>
                    {cachedSong ? (
                      <Badge variant={active ? "blue" : "neutral"}>
                        {t("lyricsFinder.sectionsBadge", { count: cachedSong.sectionsCount })}
                      </Badge>
                    ) : null}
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
                      {selectedExtracted ? (
                        <Badge variant="blue">
                          {t("lyricsFinder.sectionsBadge", { count: selectedExtracted.sectionsCount })}
                        </Badge>
                      ) : null}
                    </div>
                    <Caption className="mt-0.5 block truncate">{selectedCandidate.artist}</Caption>
                  </div>
                  <Button
                    data-testid="lyrics-import-selected-btn"
                    disabled={!selectedExtracted}
                    onClick={() =>
                      selectedExtracted &&
                      importToNewSong(selectedExtracted.title, selectedExtracted.artist, selectedExtracted.lyrics, {
                        sheet: selectedExtracted.chordSheet,
                        sourceUrl: selectedExtracted.sourceUrl,
                      })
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
                  {fetchingTabUrl === selectedCandidate.tabUrl ? (
                    <p className="py-3 text-xs text-muted-foreground" data-testid="lyrics-loading-tab">
                      Loading lyrics from Ultimate Guitar…
                    </p>
                  ) : fetchTabError ? (
                    <div className="flex items-center justify-between gap-2 py-2" data-testid="lyrics-tab-error">
                      <p className="text-xs text-danger-ink">{fetchTabError}</p>
                      <Button onClick={() => void loadCandidateLyrics(selectedCandidate)} size="xs" variant="outline">
                        Retry
                      </Button>
                    </div>
                  ) : selectedExtracted ? (
                    <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap font-sans text-xs text-foreground">
                      {selectedExtracted.lyrics}
                    </pre>
                  ) : null}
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
                onClick={() =>
                  importToNewSong(extracted.title, extracted.artist, extracted.lyrics, {
                    sheet: extracted.chordSheet,
                    sourceUrl: extracted.sourceUrl,
                  })
                }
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
                importToNewSong(pasteTitle.trim() || t("lyricsFinder.untitledSong"), pasteArtist.trim() || null, cleanedPaste.lyrics, {
                  sheet: chordSheetFromRaw(pasteRaw),
                  sourceUrl: null,
                })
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
