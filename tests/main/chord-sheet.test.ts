/**
 * The Worship Team's chord sheets (v1.0.27): what is kept from a Lyrics Finder save, and how a key change rewrites a
 * chord line without moving a chord off its syllable.
 */
import { describe, expect, test } from "vitest";
import {
  chordMatchKey,
  chordSheetFromRaw,
  canSimplify,
  isChordLine,
  keyUsesFlats,
  playedKey,
  simplifyChord,
  simplifyChordLine,
  sheetKey,
  transposeChord,
  transposeChordLine,
  transposeKey,
} from "../../src/shared/chord-sheet";

describe("chordSheetFromRaw", () => {
  test("an Ultimate Guitar tab keeps its columns once its marks are gone", () => {
    const raw = "[Verse 1]\n[tab][ch]G[/ch]              [ch]D/F#[/ch]\nAmazing grace how sweet the sound[/tab]\n\n\n\n[ch]Em[/ch]    [ch]C[/ch]\nThat saved";
    expect(chordSheetFromRaw(raw)).toBe("[Verse 1]\nG              D/F#\nAmazing grace how sweet the sound\n\nEm    C\nThat saved");
  });

  test("a pasted chord page keeps its chord lines and its capo note", () => {
    const raw = "Capo 2\r\n\r\nG    C\r\nHow great is our God  \r\n";
    expect(chordSheetFromRaw(raw)).toBe("Capo 2\n\nG    C\nHow great is our God");
  });

  test("ChordPro brackets become a chord line over the lyric, each chord at its syllable", () => {
    expect(chordSheetFromRaw("[Chorus]\n[G]Amazing [D/F#]grace how [Em]sweet")).toBe(
      "[Chorus]\nG       D/F#      Em\nAmazing grace how sweet",
    );
  });

  test("plain lyrics (Genius, AZLyrics) keep nothing", () => {
    expect(chordSheetFromRaw("Amazing grace\nHow sweet the sound\n\nA wretch like me")).toBeNull();
  });
});

describe("transposing", () => {
  test("a chord keeps its quality and its bass", () => {
    expect(transposeChord("D/F#", 2)).toBe("E/G#");
    expect(transposeChord("F#m7/C#", -1)).toBe("Fm7/C");
    expect(transposeChord("Gsus4", 5)).toBe("Csus4");
    expect(transposeChord("Bb", 2)).toBe("C");
    expect(transposeChord("G", 12)).toBe("G");
    expect(transposeChord("N.C.", 3)).toBe("N.C.");
  });

  test("a key is spelled as musicians spell it", () => {
    expect(transposeKey("G", 1)).toBe("Ab");
    expect(transposeKey("E", -1)).toBe("Eb");
    expect(transposeKey("D", 4)).toBe("F#");
    expect(transposeKey("Em", -2)).toBe("Dm");
    expect(keyUsesFlats("Ab")).toBe(true);
    expect(keyUsesFlats("F")).toBe(true);
    expect(keyUsesFlats("E")).toBe(false);
  });

  test("each chord stays at its column; one that grows pushes the next a space, never into it", () => {
    expect(transposeChordLine("G  D  Em  C", 1, false)).toBe("G# D# Fm  C#");
    expect(transposeChordLine("G  D  Em  C", 1, true)).toBe("Ab Eb Fm  Db");
    expect(transposeChordLine("G D Em", 1, false)).toBe("G# D# Fm");
    expect(transposeChordLine("    G    D", 2)).toBe("    A    E");
    expect(transposeChordLine("| G | D |", 2)).toBe("| A | E |");
  });

  test("the key a sheet is played in is its first chord, moved", () => {
    const sheet = "Capo 2\n\nEm    C\nWords";
    expect(sheetKey(sheet)).toBe("Em");
    expect(playedKey(sheet, 2)).toBe("F#m");
    expect(playedKey("No chords here", 2)).toBeNull();
  });
});

test("the same song is the same title and artist, any case, accent or spacing", () => {
  expect(chordMatchKey("Ámazing  Grace!", "Chris Tomlin")).toBe(chordMatchKey("amazing grace", "CHRIS TOMLIN"));
  expect(chordMatchKey("Amazing Grace", null)).not.toBe(chordMatchKey("Amazing Grace", "Chris Tomlin"));
});

describe("Simplify", () => {
  test("a chord as a beginner plays it: root, major or minor", () => {
    const cases: [string, string][] = [
      ["Gmaj7", "G"], ["Em7", "Em"], ["A7", "A"], ["F#m11", "F#m"], ["Dsus4", "D"], ["Cadd9", "C"], ["Asus2", "A"],
      ["D/F#", "D"], ["G/B", "G"], ["Bbmaj7/D", "Bb"], ["Fmin7", "Fm"], ["G5", "G"], ["Ebm", "Ebm"],
      ["Bm7b5", "Bdim"], ["Bdim", "Bdim"], ["Caug", "Caug"], ["N.C.", "N.C."],
    ];
    for (const [chord, simple] of cases) expect(simplifyChord(chord), chord).toBe(simple);
  });

  test("each simplified chord stays over its syllable", () => {
    expect(simplifyChordLine("Gmaj7      D/F#  Em7   Cadd9")).toBe("G          D     Em    C");
  });

  test("a sheet with nothing to simplify says so", () => {
    expect(canSimplify("G  D  Em\nWords")).toBe(false);
    expect(canSimplify("Gmaj7\nWords")).toBe(true);
    expect(canSimplify("No chords")).toBe(false);
  });
});

describe("every chord a sheet writes is a chord (Tono sa Pagdayeg)", () => {
  test("extended and altered chords make a chord line, not a lyric", () => {
    for (const line of [
      "Gmaj9    Bm11    Aadd9",
      "Aadd9    G#m7-5   F#7#9",
      "G#dim7   F#7b9   Bm7  E7(b9)",
      "C6/9   Dm(maj7)   G7sus4   C°7   Bø7   C+   F#m7(b5)",
      "Ebmaj13   Ab9#11   Db13b9   A7alt   B-7   CΔ7",
      "Intro: Gmaj9  Bm11  (x2)",
      "[Chorus]  D  A/C#  Bm7",
      "| Gmaj9 | Bm11 | G-A |",
      "Em",
      "A",
      "                          A",
      "C  G/B  Am",
      "Intro  G  D  Em  C",
      "G  D  Em  C  (repeat)",
      "Cm/maj7   Co7",
    ]) {
      expect(isChordLine(line), line).toBe(true);
    }
  });

  test("lyrics stay lyrics, in English and in Cebuano", () => {
    for (const line of [
      "Tono sa pagdayeg",
      "Amazing grace how sweet the sound",
      "Sa dugo mong naula sa krus",
      "Tungod sa dugo mong na ula sa cross",
      "Chorus of angels sing (alleluia)",
      "Verse of the song",
      "Am I a soldier of the cross",
      "Ang Ginoo maayo",
      "Daygon ang Dios",
      "Verse 1:",
      "Be still and know",
      "Add to the beauty",
    ]) {
      expect(isChordLine(line), line).toBe(false);
    }
  });

  test("they move with the key and keep their columns", () => {
    expect(transposeChordLine("Aadd9    G#m7-5   F#7#9", 2, false)).toBe("Badd9    A#m7-5   G#7#9");
    expect(transposeChordLine("Gmaj9    Bm11", -2, true)).toBe("Fmaj9    Am11");
    expect(transposeChordLine("E7(b9)  (Bm11)  C6/9", 1, false)).toBe("F7(b9)  (Cm11)  C#6/9");
    expect(transposeChordLine("Intro: Gmaj9  Bm11  (x2)", 2, false)).toBe("Intro: Amaj9  C#m11 (x2)");
    expect(transposeChord("F#7#9", 1, false)).toBe("G7#9");
    expect(transposeChordLine("                          A", 2, false)).toBe("                          B");
  });

  test("they simplify", () => {
    const cases: [string, string][] = [
      ["G#m7-5", "G#dim"], ["F#m7(b5)", "F#dim"], ["F#7#9", "F#"], ["G#dim7", "G#dim"], ["E7(b9)", "E"],
      ["Bm11", "Bm"], ["Gmaj9", "G"], ["Aadd9", "A"], ["C6/9", "C"], ["Dm(maj7)", "Dm"], ["C°7", "Cdim"],
      ["Bø7", "Bdim"], ["C+", "Caug"], ["B-7", "Bm"], ["CΔ7", "C"], ["A7alt", "A"],
    ];
    for (const [chord, simple] of cases) expect(simplifyChord(chord), chord).toBe(simple);
    expect(simplifyChordLine("Aadd9    G#m7-5   F#7#9")).toBe("A        G#dim    F#");
    expect(canSimplify("Aadd9    G#m7-5\nWords")).toBe(true);
  });

  test("the key is read off the first chord whatever it carries", () => {
    expect(sheetKey("Intro: Gmaj9  Bm11\nWords")).toBe("G");
    expect(sheetKey("Bm11  Aadd9\nWords")).toBe("Bm");
    expect(sheetKey("B-7  E\nWords")).toBe("Bm");
  });
});
