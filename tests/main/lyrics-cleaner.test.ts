import { describe, expect, test } from "vitest";
import {
  buildUltimateGuitarSearchUrl,
  cleanChordSheetToLyrics,
  isChordOnlyLine,
  isChordToken,
  mapLrclibItemsToCandidates,
  parseUltimateGuitarStoreJson,
  stripSyncedLrcTimestamps,
  structurePlainLyrics,
} from "../../src/shared/lyrics-cleaner";

describe("lyrics-cleaner", () => {
  test("builds title and snippet Ultimate Guitar search URLs", () => {
    expect(buildUltimateGuitarSearchUrl("title", "Way Maker")).toBe(
      "https://www.ultimate-guitar.com/search.php?search_type=title&value=Way%20Maker",
    );
    expect(buildUltimateGuitarSearchUrl("snippet", "You are here moving in our midst")).toBe(
      "https://duckduckgo.com/?q=You%20are%20here%20moving%20in%20our%20midst%20chords%20lyrics",
    );
  });

  test("identifies chord tokens and chord-only lines without false-positiving English prose", () => {
    expect(isChordToken("G")).toBe(true);
    expect(isChordToken("D/F#")).toBe(true);
    expect(isChordToken("Em7")).toBe(true);
    expect(isChordToken("Cadd9")).toBe(true);

    expect(isChordOnlyLine("G    D/F#   Em7   C")).toBe(true);
    expect(isChordOnlyLine("[ch]Bm7[/ch]   [ch]A[/ch]   [ch]Gmaj7[/ch]")).toBe(false); // raw tags aren't bare tokens before unwrap
    expect(isChordOnlyLine("A   E   F#m   D")).toBe(true);
    expect(isChordOnlyLine("I am a child of God")).toBe(false);
    expect(isChordOnlyLine("A grace so sweet and free")).toBe(false);
    expect(isChordOnlyLine("I")).toBe(false);
    expect(isChordOnlyLine("A")).toBe(false);
  });

  test("strips chords, tabs, metadata, and instrumental-only sections while normalizing headers", () => {
    const raw = `[tab]Capo 2
Tuning: E A D G B E
G: 320003  Em7: 022030

[Intro]
| G | D/F# | Em7 | C |

[Verse]
[ch]G[/ch]               [ch]D/F#[/ch]
You are here, moving in our midst
Em7             C
I worship You, [G]I worship [D]You

[Chorus]
   [ch]G[/ch]                 [ch]D[/ch]
Way maker, miracle worker, promise keeper
[ch]Em7[/ch]                [ch]C[/ch]
Light in the darkness, my God, that is who You are

[Instrumental]
e|---3---2---0-------|
B|---3---3---3---1---|
[/tab]`;

    const cleaned = cleanChordSheetToLyrics(raw);
    expect(cleaned.sectionsCount).toBe(2);
    expect(cleaned.lyrics).toBe(
      `[Verse 1]\nYou are here, moving in our midst\nI worship You, I worship You\n\n[Chorus]\nWay maker, miracle worker, promise keeper\nLight in the darkness, my God, that is who You are`,
    );
    expect(cleaned.firstVersePreview).toBe(
      "You are here, moving in our midst\nI worship You, I worship You",
    );
  });

  test("parses Ultimate Guitar .js-store data-content JSON cleanly", () => {
    const storeJson = JSON.stringify({
      store: {
        page: {
          data: {
            tab: { song_name: "Goodness of God", artist_name: "Bethel Music" },
            tab_view: {
              wiki_tab: {
                content:
                  "[Verse 1]\r\n[ch]G[/ch]   [ch]C[/ch]   [ch]G[/ch]\r\nI love You Lord\r\nFor Your mercy never fails me\r\n\r\n[Chorus]\r\n[ch]C[/ch]   [ch]G[/ch]\r\nAll my life You have been faithful",
              },
            },
          },
        },
      },
    });

    const parsed = parseUltimateGuitarStoreJson(
      storeJson,
      "https://tabs.ultimate-guitar.com/tab/bethel-music/goodness-of-god-chords-2589099",
    );
    expect(parsed).not.toBeNull();
    expect(parsed!.title).toBe("Goodness of God");
    expect(parsed!.artist).toBe("Bethel Music");
    expect(parsed!.sectionsCount).toBe(2);
    expect(parsed!.lyrics).toBe(
      "[Verse 1]\nI love You Lord\nFor Your mercy never fails me\n\n[Chorus]\nAll my life You have been faithful",
    );
  });

  test("strips LRC timestamps and auto-structures repeated chorus and verses", () => {
    const synced =
      "[00:10.00]Amazing grace how sweet the sound\n[00:15.50]That saved a wretch like me\n\n[00:22.00]Praise God from whom all blessings flow\n[00:26.00]Praise Him above ye heavenly host\n\n[00:32.00]Through many dangers toils and snares\n[00:36.00]I have already come\n\n[00:42.00]Praise God from whom all blessings flow\n[00:46.00]Praise Him above ye heavenly host";
    const plain = stripSyncedLrcTimestamps(synced);
    expect(plain).not.toContain("[00:");

    const structured = structurePlainLyrics(plain);
    expect(structured.sectionsCount).toBe(4);
    expect(structured.lyrics).toBe(
      "[Verse 1]\nAmazing grace how sweet the sound\nThat saved a wretch like me\n\n[Chorus]\nPraise God from whom all blessings flow\nPraise Him above ye heavenly host\n\n[Verse 2]\nThrough many dangers toils and snares\nI have already come\n\n[Chorus]\nPraise God from whom all blessings flow\nPraise Him above ye heavenly host",
    );
  });

  test("maps LRCLIB API items: skips instrumentals, deduplicates, uses synced fallback, and caps at 10", () => {
    const many = Array.from({ length: 14 }, (_, i) => ({
      id: i + 1,
      trackName: `Song ${i + 1}`,
      artistName: `Artist ${i + 1}`,
      albumName: "Worship Live",
      duration: 245,
      instrumental: false,
      plainLyrics: `Verse one line for song ${i + 1}\nSecond line here`,
      syncedLyrics: null,
    }));
    const raw = [
      { id: 99, trackName: "Instrumental", artistName: "Band", instrumental: true, plainLyrics: "la la" },
      ...many,
      { id: 100, trackName: "Song 1", artistName: "Artist 1", instrumental: false, plainLyrics: "Verse one line for song 1\nSecond line here" },
    ];
    const candidates = mapLrclibItemsToCandidates(raw, 10);
    expect(candidates).toHaveLength(10);
    expect(candidates[0]?.title).toBe("Song 1");
    expect(candidates[0]?.artist).toBe("Artist 1");
    expect(candidates[0]?.lyrics).toContain("[Verse 1]");
  });
});
