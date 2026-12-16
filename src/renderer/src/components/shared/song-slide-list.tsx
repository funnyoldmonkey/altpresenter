import { useEffect, useRef } from "react";
import { useI18n } from "@renderer/lib/i18n/i18n-provider";
import { cn } from "@renderer/lib/utils";
import { formatOrder, sectionLabel } from "@shared/song-text";
import type { ResolvedSong } from "@shared/types/song";
import { SECTION_FILL } from "./song-section-fill";

function findScrollContainer(el: HTMLElement): HTMLElement | null {
  let parent = el.parentElement;
  while (parent) {
    const overflowY = getComputedStyle(parent).overflowY;
    if (overflowY === "auto" || overflowY === "scroll") return parent;
    parent = parent.parentElement;
  }
  return null;
}

function scrollRowIntoContainer(row: HTMLElement, align: "start" | "nearest"): void {
  const container = findScrollContainer(row);
  if (!container) {
    row.scrollIntoView?.({ block: align });
    return;
  }
  const containerRect = container.getBoundingClientRect();
  const rowRect = row.getBoundingClientRect();
  if (align === "start") {
    container.scrollTop += rowRect.top - containerRect.top;
    return;
  }
  if (rowRect.top < containerRect.top) {
    container.scrollTop += rowRect.top - containerRect.top;
  } else if (rowRect.bottom > containerRect.bottom) {
    container.scrollTop += rowRect.bottom - containerRect.bottom;
  }
}

/**
 * Compact EasyWorship-style lyric list for the PREVIEW and LIVE columns: one tight block per run of a section as it
 * is sung (its tag, e.g. V1 or C2, once at the top), the slide on air or picked highlighted line by line inside it.
 * Uses the exact same slide breaks and section colors as the live transport.
 */
export function SongSlideList({
  liveIndex,
  onActivate,
  onSelect,
  scrollToIndex,
  sectionJump,
  selectedIndex,
  song,
}: {
  liveIndex: number | null;
  onActivate?: (index: number) => void;
  onSelect: (index: number) => void;
  /** The list follows this 1-based slide index (preview cursor or live slide). */
  scrollToIndex: number | null;
  /** When bumped via a section button or section shortcut, aligns the first
   *  slide of that section to the top of the list viewport. */
  sectionJump?: { index: number; seq: number } | null | undefined;
  selectedIndex: number | null;
  song: ResolvedSong;
}) {
  const { locale, t } = useI18n();
  const itemRefs = useRef(new Map<number, HTMLElement>());
  const lastJumpSeqRef = useRef<number>(sectionJump?.seq ?? 0);

  useEffect(() => {
    if (sectionJump && sectionJump.seq !== lastJumpSeqRef.current) {
      lastJumpSeqRef.current = sectionJump.seq;
      const target = itemRefs.current.get(sectionJump.index);
      if (target) scrollRowIntoContainer(target, "start");
      return;
    }
    if (scrollToIndex === null) return;
    const target = itemRefs.current.get(scrollToIndex);
    if (target) scrollRowIntoContainer(target, "nearest");
  }, [scrollToIndex, sectionJump]);

  // One block per section as written (owner, 2026-12-16/17), its tag on a small line above its lyrics and the slide on
  // air (or picked) highlighted inside it — short enough to see whole on a 13" screen.
  const runs: { start: number; slides: { slide: ResolvedSong["slides"][number]; index: number }[] }[] = [];
  song.slides.forEach((slide, i) => {
    const index = i + 1;
    const previous = song.slides[i - 1];
    const startsRun = i === 0 || previous?.sectionKey !== slide.sectionKey || slide.indexInSection === 0;
    if (startsRun) runs.push({ start: index, slides: [] });
    runs[runs.length - 1]!.slides.push({ slide, index });
  });

  return (
    <ul
      aria-label={t("songs.slidesLabel", { title: song.title })}
      className="flex w-full flex-col divide-y divide-border"
      data-testid="song-slide-list"
    >
      {runs.map((run) => (
        <li className="py-1" key={run.start}>
          {run.slides.map(({ slide, index }, n) => {
            const isSectionStart = n === 0;
            const isLive = liveIndex === index;
            const isSelected = selectedIndex === index;
            const tag = formatOrder([slide.sectionKey], locale);
            const label = sectionLabel(slide.type, slide.number, locale);
            return (
              <button
                aria-current={isLive ? "true" : undefined}
                aria-label={`${label}: ${slide.lines.join(" ")}`}
                aria-pressed={isSelected || isLive}
                className={cn(
                  "flex w-full cursor-pointer select-none items-stretch gap-2 rounded-sm pr-2 text-left transition-colors outline-none focus:outline-none focus-visible:outline-none",
                  isLive
                    ? "bg-on-air/12 text-foreground ring-1 ring-on-air/40 ring-inset"
                    : isSelected
                      ? "bg-active text-foreground ring-1 ring-accent/40 ring-inset"
                      : "hover:bg-hover",
                )}
                data-live={isLive ? "true" : undefined}
                data-section-start={isSectionStart ? "true" : undefined}
                data-selected={isSelected ? "true" : undefined}
                data-song-slide-index={index}
                key={index}
                onClick={() => onSelect(index)}
                onDoubleClick={onActivate ? () => onActivate(index) : undefined}
                ref={(el) => {
                  if (el) itemRefs.current.set(index, el);
                  else itemRefs.current.delete(index);
                }}
                type="button"
              >
                <span aria-hidden="true" className={cn("w-1 shrink-0", SECTION_FILL[slide.type])} />
                <span className="min-w-0 flex-1 py-px">
                  {isSectionStart ? (
                    <span
                      aria-hidden="true"
                      className="block text-[10.5px] font-semibold leading-tight tracking-wide text-muted-foreground"
                    >
                      {tag}
                    </span>
                  ) : null}
                  <span className="block whitespace-pre-line text-sm leading-snug text-foreground">
                    {slide.lines.join("\n")}
                  </span>
                  {slide.translation && slide.translation.length > 0 ? (
                    <span className="mt-0.5 block whitespace-pre-line text-xs leading-snug text-muted-foreground">
                      {slide.translation.join("\n")}
                    </span>
                  ) : null}
                </span>
                {isLive ? <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 self-start rounded-full bg-on-air" /> : null}
              </button>
            );
          })}
        </li>
      ))}
    </ul>
  );
}
