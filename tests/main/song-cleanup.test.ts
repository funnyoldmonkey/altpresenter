/**
 * The song editor's Cleanup (v1.0.28): by rule, no AI — punctuation, performance notes, headers with no lines, and
 * words split for a chord change joined when an installed Bible writes the joined word.
 */
import { describe, expect, test } from "vitest";
import { cleanupLyrics, isNoteLine, joinCandidates, stripPunctuation } from "../../src/shared/song-cleanup";

/** The owner's test sheet (2026-12-19): every trap a scraped chord page sets. */
const SHEET = `[Intro]
[G] [D/F#] [Em7] [C2]   (x2)

[Verse 1]
[G]Lord, You're the light that [D/F#]leads me home...
'Cause in the [Em7]dark I'm never a - [C]lone!
Your love is [G]wider than the "deep blue" sea —
It's [D]lovin' ar[C]ms that carry me.

[Pre-Chorus]
Ikaw lang, Ginoo, ang akong kusog!
[Am7]Spirit-filled, I [D]sing: "Ho - [G]ly!"

[Chorus]
[G]Glo - ry, glo - ry to Your [D]name,
[Em]Je - sus, You're for[C]ever the same;
I lift my hands, I [G]give You praise...
(Hallelujah!)  (x3)

[Chorus 2]
Glory glory to ur name
(Hallelujah!)

[Verse 2]
When the storms of [G]life are raging high,
Daygon ang Dios, sa [Em]tanang panahon,
Repeat Pre-Chorus

[Bridge]
[C]Nothing can [G]separate, nothing can [D]take,
(Nothing can sepa - rate!)
NOTHING CAN SEP - ARATE!!!
To Chorus

[Chorus]
Glory, glory to Your name!!
(Hallelujah!) 2x

CHORUS

[Chorus]

[Ending]
Your love, Your love (Your love)
Lord, You're the light... that leads me home.`;

/** What the Bibles answer for the sheet's split words (the app asks main; here, by hand). */
const KNOWN = ["alone", "holy", "glory", "jesus", "separate"];

describe("Cleanup", () => {
  test("the owner's sheet: punctuation, notes, empty headers and split words, every chord where it was", () => {
    const result = cleanupLyrics(SHEET, "en", KNOWN);
    expect(result.lyrics).toBe(`[Intro]
[G] [D/F#] [Em7] [C2]

[Verse 1]
[G]Lord You're the light that [D/F#]leads me home
Cause in the [Em7]dark I'm never a[C]lone
Your love is [G]wider than the deep blue sea
It's [D]lovin ar[C]ms that carry me

[Pre-Chorus]
Ikaw lang Ginoo ang akong kusog
[Am7]Spirit-filled I [D]sing Ho[G]ly

[Chorus]
[G]Glory glory to Your [D]name
[Em]Jesus You're for[C]ever the same
I lift my hands I [G]give You praise
(Hallelujah)

[Chorus 2]
Glory glory to ur name
(Hallelujah)

[Verse 2]
When the storms of [G]life are raging high
Daygon ang Dios sa [Em]tanang panahon

[Bridge]
[C]Nothing can [G]separate nothing can [D]take
(Nothing can separate)
NOTHING CAN SEPARATE

[Chorus]
Glory glory to Your name
(Hallelujah)

[Ending]
Your love Your love (Your love)
Lord You're the light that leads me home`);
    // Repeated sections stay as written (owner): only the header with no lines under it went.
    expect(result.report.emptySections).toEqual(["Chorus"]);
    expect(result.report.notes).toBe(6);
    expect(result.report.joined.map((joined) => joined.to)).toEqual(["alone", "Holy", "Glory", "glory", "Jesus", "separate", "SEPARATE"]);
  });

  test("with no Bible to ask, split words stay split; nothing else changes", () => {
    const result = cleanupLyrics("[Chorus]\nGlo - ry, Je - sus!", "en", []);
    expect(result.lyrics).toBe("[Chorus]\nGlo ry Je sus");
  });

  test("a dash between two words is not a split word", () => {
    expect(cleanupLyrics("[Verse]\nLord - You are holy", "en", ["holy"]).lyrics).toBe("[Verse]\nLord You are holy");
  });

  test("an already clean song is left exactly as typed", () => {
    const clean = "[Verse 1]\nI love you Lord\n\n\n[Chorus]\nGlory";
    expect(cleanupLyrics(clean, "en", [])).toMatchObject({ changed: false, lyrics: clean });
  });

  test("the words to look up: each split word whole, and its pieces two by two", () => {
    expect(joinCandidates("Hal - le - lu - jah\nSpirit-filled\nLord, You're")).toEqual([
      "hallelujah",
      "halle",
      "lelu",
      "lujah",
      "spiritfilled",
    ]);
  });
});

describe("the rules", () => {
  test("punctuation goes; an apostrophe or hyphen inside a word stays", () => {
    expect(stripPunctuation("'Cause it's lovin' you, Lord!").line).toBe("Cause it's lovin you Lord");
    expect(stripPunctuation("“Holy, holy” … Spirit-filled — forever?").line).toBe("Holy holy Spirit-filled forever");
    expect(stripPunctuation("[G]Amazing [D/F#]grace, how [Em]sweet!").line).toBe("[G]Amazing [D/F#]grace how [Em]sweet");
    expect(stripPunctuation("Nothing to do").removed).toBe(0);
  });

  test("a note is a whole line; a lyric that starts like one is not", () => {
    for (const note of ["(x2)", "2x", "Repeat", "Repeat chorus", "[Repeat]", "To bridge", "Chorus", "CHORUS x2", "Repeat 2nd verse"]) {
      expect(isNoteLine(note, "en"), note).toBe(true);
    }
    for (const lyric of ["Repeat the sounding joy", "(Hallelujah)", "Sing to the Lord", "I love you Lord", "(Hallelujah) 2x"]) {
      expect(isNoteLine(lyric, "en"), lyric).toBe(false);
    }
  });
});
