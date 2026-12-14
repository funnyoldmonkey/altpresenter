import { useEffect, useRef } from "react";
import { cn } from "@renderer/lib/utils";
import type { BibleVerseDTO } from "@shared/types/bible";

export type VerseRange = { start: number; end: number };

const DOUBLE_CLICK_PRESERVE_MS = 500;

/**
 * Compact EasyWorship-style scripture verse list for PREVIEW and LIVE.
 * Displays full wrapped verse text separated by dividers, highlights the full
 * selected or live multi-verse range, and supports Shift+Click / Shift+Double-Click
 * range selection directly inside Preview and Live.
 */
export function BibleVerseList({
  ariaLabel,
  liveRange,
  mode,
  onActivateRange,
  onSelectRange,
  scrollToIndex,
  selectedRange,
  verses,
}: {
  ariaLabel: string;
  liveRange: VerseRange | null;
  mode: "preview" | "live";
  onActivateRange?: (start: number, end: number) => void;
  onSelectRange: (start: number, end: number) => void;
  scrollToIndex: number | null;
  selectedRange: VerseRange | null;
  verses: readonly BibleVerseDTO[];
}) {
  const itemRefs = useRef(new Map<number, HTMLLIElement>());
  const anchorRef = useRef<number | null>(null);
  const lastRangeRef = useRef<{ start: number; end: number; collapsedAt: number } | null>(null);
  const chapterKey = verses[0] ? `${verses[0].bookId}:${verses[0].chapter}` : "";

  useEffect(() => {
    anchorRef.current = null;
    lastRangeRef.current = null;
  }, [chapterKey]);

  useEffect(() => {
    if (scrollToIndex === null) return;
    itemRefs.current.get(scrollToIndex)?.scrollIntoView?.({ block: "nearest" });
  }, [scrollToIndex]);

  const activeRange = mode === "live" ? liveRange : selectedRange;

  return (
    <ul
      aria-label={ariaLabel}
      className="flex w-full flex-col divide-y divide-border"
      data-testid={`bible-verse-list-${mode}`}
    >
      {verses.map((verse, index) => {
        const isLive = liveRange !== null && index >= liveRange.start && index <= liveRange.end;
        const isSelected = selectedRange !== null && index >= selectedRange.start && index <= selectedRange.end;
        const highlightedAsLive = mode === "live" ? isLive : isLive && !isSelected;

        return (
          <li
            key={verse.id}
            ref={(el) => {
              if (el) itemRefs.current.set(index, el);
              else itemRefs.current.delete(index);
            }}
          >
            <button
              aria-current={isLive ? "true" : undefined}
              aria-pressed={isSelected || isLive}
              className={cn(
                "flex w-full cursor-pointer select-none items-start gap-2.5 rounded-sm px-2 py-2 text-left transition-colors outline-none focus:outline-none focus-visible:outline-none",
                highlightedAsLive
                  ? "bg-on-air/12 text-foreground ring-1 ring-on-air/40 ring-inset"
                  : isSelected
                    ? "bg-active text-foreground ring-1 ring-accent/40 ring-inset"
                    : "hover:bg-hover",
              )}
              data-live={isLive ? "true" : undefined}
              data-selected={isSelected ? "true" : undefined}
              data-verse-index={index}
              data-verse-number={verse.verse}
              onClick={(e) => {
                if (mode === "preview" && e.detail >= 2) return;
                if (e.shiftKey) {
                  const anchor = anchorRef.current ?? activeRange?.start ?? index;
                  const start = Math.min(anchor, index);
                  const end = Math.max(anchor, index);
                  lastRangeRef.current = null;
                  onSelectRange(start, end);
                  return;
                }
                if (
                  mode === "preview" &&
                  selectedRange &&
                  selectedRange.end > selectedRange.start &&
                  index >= selectedRange.start &&
                  index <= selectedRange.end
                ) {
                  lastRangeRef.current = {
                    start: selectedRange.start,
                    end: selectedRange.end,
                    collapsedAt: Date.now(),
                  };
                } else {
                  lastRangeRef.current = null;
                }
                anchorRef.current = index;
                onSelectRange(index, index);
              }}
              onDoubleClick={
                onActivateRange
                  ? (e) => {
                      if (e.shiftKey) {
                        const anchor = anchorRef.current ?? activeRange?.start ?? index;
                        const start = Math.min(anchor, index);
                        const end = Math.max(anchor, index);
                        lastRangeRef.current = null;
                        onActivateRange(start, end);
                        return;
                      }
                      const preserved = lastRangeRef.current;
                      if (
                        preserved &&
                        Date.now() - preserved.collapsedAt < DOUBLE_CLICK_PRESERVE_MS &&
                        index >= preserved.start &&
                        index <= preserved.end
                      ) {
                        lastRangeRef.current = null;
                        onActivateRange(preserved.start, preserved.end);
                        return;
                      }
                      lastRangeRef.current = null;
                      anchorRef.current = index;
                      onActivateRange(index, index);
                    }
                  : undefined
              }
              type="button"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "w-0.5 shrink-0 self-stretch rounded-full",
                  isLive ? "bg-on-air" : isSelected ? "bg-accent" : "bg-transparent",
                )}
              />
              <span className="w-7 shrink-0 pt-0.5 text-right text-xs font-semibold tabular-nums text-muted-foreground">
                {verse.verse}
              </span>
              <span className="min-w-0 flex-1 text-sm leading-snug text-foreground">{verse.text}</span>
              {isLive ? <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-on-air" /> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Fallback single passage row when a scheduled reference cannot load its chapter. */
export function SingleBibleVerseRow({
  live = false,
  reference,
  text,
}: {
  live?: boolean;
  reference: string;
  text: string;
}) {
  return (
    <div
      className={cn(
        "flex w-full items-start gap-2.5 rounded-sm px-2 py-2 text-left",
        live
          ? "bg-on-air/12 text-foreground ring-1 ring-on-air/40 ring-inset"
          : "bg-active text-foreground ring-1 ring-accent/40 ring-inset",
      )}
    >
      <span aria-hidden="true" className={cn("w-0.5 shrink-0 self-stretch rounded-full", live ? "bg-on-air" : "bg-accent")} />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold text-muted-foreground">{reference}</div>
        <div className="mt-0.5 text-sm leading-snug text-foreground">{text}</div>
      </div>
      {live ? <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-on-air" /> : null}
    </div>
  );
}
