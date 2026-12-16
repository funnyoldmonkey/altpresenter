import { useI18n } from "@renderer/lib/i18n/i18n-provider";
import { Button } from "@renderer/components/ui";
import { cn } from "@renderer/lib/utils";
import { formatOrder, sectionLabel } from "@shared/song-text";
import type { SongSection } from "@shared/types/song";
import { SECTION_FILL } from "./song-section-fill";

const SECTION_LETTER: Partial<Record<SongSection["type"], string>> = {
  verse: "V",
  chorus: "C",
  bridge: "P",
  ending: "F",
  intro: "I",
  prechorus: "R",
};

/** The keys that jump to a section, as `use-global-shortcuts.ts` reads them: a letter for section 1, and «C+2» (hold C,
 *  tap 2) for the others when the song has more than one of that kind (owner, 2026-12-17). */
function sectionKeyName(section: SongSection, sections: readonly SongSection[]): string | null {
  const letter = SECTION_LETTER[section.type];
  if (!letter) return null;
  const numbers = new Set(sections.filter((other) => other.type === section.type).map((other) => other.number));
  const first = Math.min(...numbers);
  if (section.number === first) return letter;
  return section.number <= 9 ? `${letter}+${section.number}` : null;
}

/**
 * One button per section of the song, in the order it is written, each with
 * its colour and the key that does the same (owner, 2026-11-04: click AND key).
 * `onPick` gets whether Shift was held — the previous time, like the key.
 */
export function SongSectionButtons({
  activeKey,
  onPick,
  sections,
  showShortcuts = false,
}: {
  activeKey: string | null;
  onPick: (section: SongSection, shift: boolean) => void;
  sections: readonly SongSection[];
  showShortcuts?: boolean;
}) {
  const { locale, t } = useI18n();
  return (
    <div aria-label={t("songs.sectionsLabel")} className="flex flex-wrap gap-1" role="group">
      {sections.map((section) => {
        const key = sectionKeyName(section, sections);
        const label = sectionLabel(section.type, section.number, locale);
        return (
          <Button
            aria-label={label}
            key={section.key}
            onClick={(e) => onPick(section, e.shiftKey)}
            size="xs"
            title={key ? t("songs.jumpHint", { section: label, key }) : label}
            toggled={activeKey === section.key}
            variant="outline"
          >
            <span className={cn("size-2 rounded-full", SECTION_FILL[section.type])} />
            {formatOrder([section.key], locale)}
            {showShortcuts && key ? (
              <kbd
                aria-hidden
                className={cn(
                  "shrink-0 rounded border px-1 py-px font-mono text-[10px] leading-none font-medium",
                  activeKey === section.key
                    ? "border-accent-foreground/30 bg-accent-foreground/15 text-accent-foreground"
                    : "border-border bg-muted/70 text-muted-foreground",
                )}
              >
                {key}
              </kbd>
            ) : null}
          </Button>
        );
      })}
    </div>
  );
}
