import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Badge, Icon, IconButton, MediaPanel } from "@renderer/components/ui";
import { useProjectionStore } from "@renderer/stores/projection.store";
import { useBibleStore } from "@renderer/stores/bible.store";
import { useLiveHeading } from "@renderer/lib/hooks/use-live";
import { advanceVerse } from "@renderer/lib/actions/bible";
import { clearBaseContent, toggleBibleText } from "@renderer/lib/actions/playback";

/**
 * Transport for the verse currently being projected — the Bible counterpart
 * of `DeckTransport`, styled as the same kind of row so a verse in flight
 * reads as one more media player under the LIVE monitor instead of a
 * one-off. Previous/next only move the projector while the live verse
 * belongs to the chapter loaded in the Bible browser (`advanceVerse`) — a
 * program row's verse hands its chapter there as it goes live
 * (`handLiveItemToTab`) —; until then, or with the tab browsed elsewhere, both
 * arrows stay disabled instead of the whole row disappearing.
 */
export function VerseTransport() {
  const t = useT();
  const base = useProjectionStore((s) => s.base);
  const heading = useLiveHeading();
  const currentVerseIndex = useBibleStore((s) => s.currentVerseIndex);
  const currentVerseEndIndex = useBibleStore((s) => s.currentVerseEndIndex);
  const verses = useBibleStore((s) => s.verses);

  if (base?.kind !== "bible") return null;
  const endIndex = currentVerseIndex === null ? null : Math.max(currentVerseIndex, currentVerseEndIndex ?? currentVerseIndex);

  return (
    <MediaPanel className="shrink-0">
      <div className="flex items-center gap-2 px-2 py-1.5">
        <Icon className="text-muted-foreground" name="bible" />

        <span className="min-w-0 flex-1 truncate text-sm text-foreground">{heading ?? ""}</span>

        {base.textHidden ? <Badge variant="neutral">{t("bible.textHidden")}</Badge> : null}
        <IconButton
          aria-label={base.textHidden ? t("bible.showText") : t("bible.hideText")}
          onClick={toggleBibleText}
          size="sm"
          title={base.textHidden ? t("bible.showText") : t("bible.hideText")}
          toggled={Boolean(base.textHidden)}
          variant="ghost"
        >
          <Icon name={base.textHidden ? "eyeOff" : "eye"} />
        </IconButton>

        <IconButton
          aria-label={t("bible.previous")}
          disabled={currentVerseIndex === null || currentVerseIndex <= 0}
          onClick={() => advanceVerse(-1)}
          size="sm"
          variant="ghost"
        >
          <Icon name="prev" />
        </IconButton>

        <IconButton
          aria-label={t("bible.next")}
          disabled={endIndex === null || endIndex >= verses.length - 1}
          onClick={() => advanceVerse(1)}
          size="sm"
          variant="ghost"
        >
          <Icon name="next" />
        </IconButton>

        {currentVerseIndex !== null && endIndex !== null && verses.length > 0 ? (
          <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-subtle">
            {endIndex > currentVerseIndex
              ? `${currentVerseIndex + 1}-${endIndex + 1} / ${verses.length}`
              : t("bible.counter", { current: currentVerseIndex + 1, total: verses.length })}
          </span>
        ) : null}

        <IconButton

          aria-label={t("live.takeOffAir")}

          onClick={clearBaseContent}

          size="sm"

          title={t("live.takeOffAir")}

          variant="ghost"

        >

          <Icon name="offAir" />

        </IconButton>
      </div>
    </MediaPanel>
  );
}
