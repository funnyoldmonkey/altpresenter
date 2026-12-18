import { useT } from "@renderer/lib/i18n/i18n-provider";
import { EmptyState, MediaPanel } from "@renderer/components/ui";
import { MediaTrackRow } from "@renderer/components/shared/media-track-row";
import { UtilityTrackRow } from "@renderer/components/shared/utility-track-row";
import { PlateTrackRow } from "@renderer/components/shared/plate-track-row";
import { PanelBody, PanelHeader } from "@renderer/components/shared/panel";
import { PreviewMissingState } from "@renderer/components/shared/preview-missing-state";
import { DamagedSlideBadge } from "@renderer/components/shared/damaged-slide";
import { useDeckStore } from "@renderer/stores/deck.store";
import { PreviewMonitor } from "@renderer/components/pages/monitors/preview-monitor";
import { MonitorWithStrip } from "@renderer/components/shared/audio-strip";
import { useBibleStore } from "@renderer/stores/bible.store";
import { useProgramStore } from "@renderer/stores/program.store";
import { previewVerseBounds, usePreviewStore } from "@renderer/stores/preview.store";
import { useProjectionStore } from "@renderer/stores/projection.store";
import { type PreviewContent, usePreviewContent } from "@renderer/lib/hooks/use-preview";
import { clearPreview, previewVerse, setPreviewSlide } from "@renderer/lib/actions/preview";
import { setArrowFocus } from "@renderer/lib/arrow-focus";
import { goLive, gotoSongSlide } from "@renderer/lib/actions/playback";
import { sameSlideIn } from "@renderer/lib/actions/songs";
import { SongSlideList } from "@renderer/components/shared/song-slide-list";
import { BibleVerseList, SingleBibleVerseRow } from "@renderer/components/shared/bible-verse-list";
import { SongSectionButtons } from "@renderer/components/shared/song-section-buttons";
import { jumpTo } from "@shared/song-jump";
import type { BibleVerseDTO } from "@shared/types/bible";
import { api } from "@renderer/lib/api";
import { type BibleScheduleItem, previewItemVerse } from "@renderer/lib/actions/bible";
import { type ReactNode, useEffect, useState } from "react";
import { DeckPreviewBar, DeckSlides } from "./deck-slides";
import { PreviewMediaBar } from "./preview-media-bar";
import { PlaylistPreview } from "./playlist-preview";

/**
 * The centre column: the preview monitor pinned on top (a fixed box, the same
 * primitive the projector uses — see `Monitor`), and below it everything the
 * previewed item can put on screen, as a grid. A deck shows its slides, a
 * chapter shows its verses, a single media file shows itself. Clicking a
 * tile only moves the preview cursor — going live is always the GO LIVE
 * button's job, never this column.
 */
export function SlidesPanel() {
  const t = useT();
  const content = usePreviewContent();
  const verses = useBibleStore((s) => s.verses);
  const liveVerseIndex = useBibleStore((s) => s.currentVerseIndex);
  const liveVerseEndIndex = useBibleStore((s) => s.currentVerseEndIndex);
  const target = usePreviewStore((s) => s.target);
  const scheduleItem = useProgramStore((s) =>
    target?.kind === "scheduleItem" && s.selectedIndex !== null ? s.items[s.selectedIndex] : undefined,
  );
  const base = useProjectionStore((s) => s.base);
  const [previewSectionJump, setPreviewSectionJump] = useState<{ index: number; seq: number } | null>(null);
  // The slide the PREVIEW monitor draws — the same pick `usePreviewOutput`
  // makes.
  const previewSlideIndex = usePreviewStore((s) => s.slideIndex);
  const previewVolume = usePreviewStore((s) => s.volume);
  const setPreviewVolume = usePreviewStore((s) => s.setVolume);
  const previewModelUrl = useDeckStore((s) => {
    if (content?.kind !== "deck") return null;
    const slides = s.byAssetId[content.assetId]?.deck?.slides ?? [];
    return slides[Math.min(previewSlideIndex, slides.length) - 1]?.modelUrl ?? null;
  });

  function body() {
    if (!content) {
      return <EmptyState description={t("slides.placeholderHint")} icon="layers" title={t("slides.placeholder")} />;
    }

    if (content.kind === "deck") {
      return <DeckSlides assetId={content.assetId} missingSince={content.missingSince} />;
    }

    // A verse or range being previewed brings its whole chapter along, so the operator
    // can walk or Shift+Click the passage without going back to the resource tab.
    if (content.kind === "bible" && target?.kind === "verse" && verses.length > 0) {
      const selectedRange = previewVerseBounds(target);
      const liveRange =
        base?.kind === "bible" && liveVerseIndex !== null
          ? {
              start: Math.min(liveVerseIndex, liveVerseEndIndex ?? liveVerseIndex),
              end: Math.max(liveVerseIndex, liveVerseEndIndex ?? liveVerseIndex),
            }
          : null;
      const { row } = target;
      return (
        <BibleVerseList
          ariaLabel={t("bible.title")}
          liveRange={liveRange}
          mode="preview"
          onActivateRange={(start, end) => {
            previewVerse(start, end, row);
            void goLive();
          }}
          onSelectRange={(start, end) => previewVerse(start, end, row)}
          scrollToIndex={selectedRange?.start ?? null}
          selectedRange={selectedRange}
          verses={verses}
        />
      );
    }

    if (content.kind === "bible") {
      const single = <SingleBibleVerseRow reference={content.reference} text={content.text} />;
      return scheduleItem?.kind === "bible" ? <ScheduleChapterGrid fallback={single} item={scheduleItem} /> : single;
    }

    // The song's slides, the order expanded. A double click sends it live
    // from that slide — or, already live, moves the projector there.
    if (content.kind === "song") {
      const live = base?.kind === "song" && base.songId === content.song.id ? base : null;
      // PREVIEW shows both languages; the live song may be in one, cut into
      // other slides — the same slide there, never the same number.
      return (
        <SongSlideList
          // On a detour no slide of the order is on air.
          liveIndex={live && !live.detour ? sameSlideIn(live.song, live.slideIndex, content.resolved) : null}
          onActivate={(index) => {
            setPreviewSlide(index);
            if (live) gotoSongSlide(sameSlideIn(content.resolved, index, live.song));
            else void goLive();
          }}
          onSelect={setPreviewSlide}
          scrollToIndex={previewSlideIndex}
          sectionJump={previewSectionJump}
          selectedIndex={previewSlideIndex}
          song={content.resolved}
        />
      );
    }

    if (content.kind === "media" && content.asset.missingSince !== null) {
      return <PreviewMissingState assetId={content.asset.id} />;
    }

    // A live image needs no grid content of its own — the preview monitor
    // above already shows it full-size. Every other kind's dismiss control
    // lives outside this grid entirely (see `mediaBar` below), so there is
    // nothing left to render here for either.
    return null;
  }

  // Every previewed item gets a closable row below the monitor — the "x"
  // clears the preview back to empty (`clearPreview`), so an operator can back
  // out of a wrong pick without touching the schedule/library selection by
  // hand. Video/audio keep their own richer bar (scrubber, preview playback),
  // a deck EN VIVO's own transport with its music; everything else is a plain `MediaTrackRow`
  // with nothing but the close button.
  // Rendered as a sibling of the monitor, never inside `PanelBody`, so it lands
  // on the same pixel as the first row under LIVE instead of picking up an
  // extra layer of padding — see `MonitorsColumn`.
  // A switch with no fallback: a new kind of PREVIEW content does not compile until it has a bar here (audit X15).
  const mediaBar = ((): ReactNode => {
    if (!content) return null;
    switch (content.kind) {
      case "deck":
        return <DeckPreviewBar assetId={content.assetId} missingSince={content.missingSince} title={content.title} />;
      case "media":
        if (content.asset.kind === "image") {
          return (
            <MediaPanel className="w-full">
              <MediaTrackRow kind="image" label={content.asset.name} onDelete={clearPreview} />
            </MediaPanel>
          );
        }
        return <PreviewMediaBar asset={content.asset} />;
      case "bible":
        return (
          <MediaPanel className="w-full">
            <MediaTrackRow kind="bible" label={content.reference} onDelete={clearPreview} />
          </MediaPanel>
        );
      // The same transport the LIVE panel gives a projected scene, so a
      // countdown can be armed, paused and aimed here and reach the projector
      // already running, and so the two rows, which can be on screen at once,
      // never show two numbers for one scene (`clockForScene`).
      case "utility":
        return (
          <MediaPanel className="w-full">
            <UtilityTrackRow onDelete={clearPreview} scene={content.scene} />
          </MediaPanel>
        );
      // The section buttons move the PREVIEW cursor, never the projector: a
      // section that is not in the order has no slide here to land on.
      case "song": {
        const { resolved } = content;
        return (
          <MediaPanel className="w-full">
            <MediaTrackRow kind="song" label={content.song.title} onDelete={clearPreview} />
            {/* Padding on both sides: the panel draws a line between its rows,
                and the chips touched it (owner, 2026-11-05). */}
            <div className="px-2 py-1.5">
              <SongSectionButtons
                activeKey={resolved.slides[previewSlideIndex - 1]?.sectionKey ?? null}
                onPick={(section, shift) => {
                  // Its next time in the order (Shift: the previous), else the
                  // other way: PREVIEW has no detour, and a section already
                  // behind used to do nothing (owner, 2026-11-05: «que se pueda
                  // mover como quiera»).
                  const here = { slideIndex: previewSlideIndex, detour: null };
                  const target = { type: section.type, number: section.number };
                  const direction = shift ? -1 : 1;
                  const ahead = jumpTo(resolved, here, target, direction);
                  const next = ahead && !ahead.detour ? ahead : jumpTo(resolved, here, target, direction === 1 ? -1 : 1);
                  if (next && !next.detour) {
                    setPreviewSlide(next.slideIndex);
                    setPreviewSectionJump((prev) => ({ index: next.slideIndex, seq: (prev?.seq ?? 0) + 1 }));
                  }
                }}
                sections={resolved.sections}
              />
            </div>
          </MediaPanel>
        );
      }
      // A plate goes up from its own row: it does not replace what is live, so
      // the button beside the picture of it is where the operator looks.
      case "plate":
        return (
          <MediaPanel className="w-full">
            <PlateTrackRow onDelete={clearPreview} plate={content.plate} withLiveButton />
          </MediaPanel>
        );
      // A camera: its name, its own mute (PREVIEW's volume, heard in PREVIEW's output only) and the way out.
      case "input":
        return (
          <MediaPanel className="w-full">
            <MediaTrackRow
              kind="input"
              label={content.input.name}
              onDelete={clearPreview}
              onVolumeChange={setPreviewVolume}
              volume={previewVolume}
            />
          </MediaPanel>
        );
      case "playlist":
        return <PlaylistPreview folderPath={content.folderPath} key={content.folderPath} name={content.name} />;
      default:
        return content satisfies never;
    }
  })();

  const heading = content ? previewHeading(content) : null;

  return (
    <>
      <PanelHeader
        actions={<DamagedSlideBadge url={previewModelUrl} />}
        meta={[heading]}
        title={t("slides.title")}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4" onPointerDownCapture={() => setArrowFocus("preview")}>
        <MonitorWithStrip bus="preview">
          <PreviewMonitor />
        </MonitorWithStrip>
        {mediaBar}
        <PanelBody className="p-1.5">{body()}</PanelBody>
      </div>
    </>
  );
}

/**
 * A Bible row of the schedule previews its whole chapter, its own verses
 * selected (owner, 2026-11-06: «que se vea todo el capítulo»). Read here, not
 * through the Bible tab's store: loading it there would move what the tab —
 * and ←/→ on a verse already live — is walking just because a row was
 * selected. Picking another verse (`previewItemVerse`), or the row going live
 * (`handLiveItemToTab`), is what hands the chapter to the tab, and from there
 * it is the Bible tab's own flow.
 */
/** The PREVIEW header's title. No fallback: a new kind of content does not compile without one (audit X15). */
function previewHeading(content: PreviewContent): string {
  switch (content.kind) {
    case "deck":
      return content.title;
    case "media":
      return content.asset.name;
    case "bible":
      return content.reference;
    case "utility":
      return content.scene.name;
    case "plate":
      return content.plate.name;
    case "song":
      return content.song.title;
    case "input":
      return content.input.name;
    case "playlist":
      return content.name;
  }
}

function ScheduleChapterGrid({ fallback, item }: { fallback: ReactNode; item: BibleScheduleItem }) {
  const t = useT();
  const { bibleBookId, chapter } = item;
  const key = `${bibleBookId}:${chapter}`;
  const [loaded, setLoaded] = useState<{ key: string; verses: BibleVerseDTO[] } | null>(null);
  const onAir = useProgramStore((s) => s.activeIndex !== null && s.items[s.activeIndex] === item);
  const bibleLive = useProjectionStore((s) => s.base?.kind === "bible");

  useEffect(() => {
    if (bibleBookId === null || chapter === null) return;
    let current = true;
    api.bible.chapter(bibleBookId, chapter).then(
      (verses) => {
        if (current) setLoaded({ key, verses });
      },
      (error: unknown) => console.error("[preview] chapter failed", error),
    );
    return () => {
      current = false;
    };
  }, [bibleBookId, chapter, key]);

  const verses = loaded?.key === key ? loaded.verses : null;
  const from = item.verseFrom;
  if (!verses || verses.length === 0 || from === null) return fallback;
  const to = item.verseTo ?? from;
  const startIdx = verses.findIndex((verse) => verse.verse === from);
  if (startIdx < 0) return fallback;
  const rawEndIdx = to !== from ? verses.findIndex((verse) => verse.verse === to) : startIdx;
  const endIdx = rawEndIdx >= 0 ? rawEndIdx : startIdx;
  const selectedRange = { start: Math.min(startIdx, endIdx), end: Math.max(startIdx, endIdx) };
  const liveRange = onAir && bibleLive ? selectedRange : null;

  return (
    <BibleVerseList
      ariaLabel={t("bible.title")}
      liveRange={liveRange}
      mode="preview"
      onActivateRange={(start, end) => {
        const firstVerse = verses[start]?.verse;
        const lastVerse = verses[end]?.verse;
        if (firstVerse === undefined || lastVerse === undefined) return;
        if (start === selectedRange.start && end === selectedRange.end) void goLive();
        else void previewItemVerse(item, firstVerse, lastVerse).then(goLive);
      }}
      onSelectRange={(start, end) => {
        const firstVerse = verses[start]?.verse;
        const lastVerse = verses[end]?.verse;
        if (firstVerse === undefined || lastVerse === undefined) return;
        if (start !== selectedRange.start || end !== selectedRange.end) {
          void previewItemVerse(item, firstVerse, lastVerse);
        }
      }}
      scrollToIndex={selectedRange.start}
      selectedRange={selectedRange}
      verses={verses}
    />
  );
}
