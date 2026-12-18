import { useMemo } from "react";
import { isChordLine, keyUsesFlats, playedKey, simplifyChordLine, transposeChordLine } from "@shared/chord-sheet";
import { cn } from "@renderer/lib/utils";

const HEADER_RE = /^\s*(?:\[[^\]]+\]|\(?(?:verse|chorus|pre-?chorus|bridge|intro|outro|interlude|instrumental|tag|ending|refrain)\b[^)]*\)?:?)\s*$/i;

/**
 * A chord sheet as the page wrote it (owner, 2026-12-18): a fixed-width font, every space kept, so each chord sits over
 * its syllable at any size; chord lines in the chords' colour, moved `transpose` semitones and spelled in the key's way
 * (flats in A♭, sharps in E). Lines never wrap — a wrapped lyric would leave its chords behind — so a long one scrolls
 * sideways, and A−/A+ is what makes a sheet fit. `simplified`: every chord as a beginner plays it, still over its
 * syllable (`simplifyChord`).
 */
export function ChordSheetView({
  fontSize,
  sheet,
  simplified = false,
  transpose,
}: {
  fontSize: number;
  sheet: string;
  simplified?: boolean;
  transpose: number;
}) {
  const lines = useMemo(() => {
    const flats = keyUsesFlats(playedKey(sheet, transpose));
    return sheet.split("\n").map((line) =>
      isChordLine(line)
        ? { kind: "chords" as const, text: (simplified ? simplifyChordLine : (chords: string) => chords)(transposeChordLine(line, transpose, flats)) }
        : { kind: HEADER_RE.test(line) ? ("header" as const) : ("lyric" as const), text: line },
    );
  }, [sheet, simplified, transpose]);
  return (
    <div className="overflow-x-auto" data-testid="team-sheet">
      <pre className="m-0 font-mono leading-snug whitespace-pre text-foreground" style={{ fontSize }}>
        {lines.map((line, index) => (
          <span
            className={cn(
              "block min-h-[1lh]",
              line.kind === "chords" && "font-bold text-accent-ink",
              line.kind === "header" && "pt-2 font-bold text-muted-foreground",
            )}
            data-line={line.kind}
            key={index}
          >
            {line.text}
          </span>
        ))}
      </pre>
    </div>
  );
}
