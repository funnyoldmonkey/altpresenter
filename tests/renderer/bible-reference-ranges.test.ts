import { describe, expect, test } from "vitest";
import { matchReference, parseReference } from "../../src/renderer/src/lib/bible-reference";
import type { BibleBookDTO } from "../../src/shared/types/bible";

describe("Multi-verse Bible reference parsing", () => {
  test("parseReference and matchReference support explicit and bare ranges", () => {
    expect(parseReference("Gen 1:1-5")).toEqual({ name: "Gen", chapter: 1, verseFrom: 1, verseTo: 5 });
    expect(parseReference("Gen 1:5-2")).toEqual({ name: "Gen", chapter: 1, verseFrom: 2, verseTo: 5 });

    const genBook: BibleBookDTO = {
      id: 1,
      versionId: 1,
      position: 1,
      abbrev: "gn",
      name: "Genesis",
      testament: "OT",
      chapterCount: 50,
    };
    const matches = matchReference([genBook], "1-4", "en", { book: genBook, chapter: 1 });
    expect(matches).toEqual([{ name: "", book: genBook, chapter: 1, verseFrom: 1, verseTo: 4 }]);
  });
});
