import { describe, expect, test } from "vitest";
import {
  buildUltimateGuitarSearchUrl,
  buildWebLyricsSearchUrl,
  cleanChordSheetToLyrics,
  decodeHtmlEntities,
  extractUltimateGuitarStoreJsonFromHtml,
  isChordOnlyLine,
  isChordToken,
  parseUltimateGuitarSearchResults,
  parseUltimateGuitarStoreJson,
  stripSyncedLrcTimestamps,
  structurePlainLyrics,
} from "../../src/shared/lyrics-cleaner";

describe("lyrics-cleaner", () => {
  test("builds title UG search URL and web Lyrics search URLs without doubling Lyrics", () => {
    expect(buildUltimateGuitarSearchUrl("title", "Way Maker")).toBe(
      "https://www.ultimate-guitar.com/search.php?search_type=title&value=Way%20Maker",
    );
    expect(buildWebLyricsSearchUrl("title", "Way Maker")).toBe(
      "https://duckduckgo.com/?q=Way%20Maker%20Lyrics",
    );
    expect(buildWebLyricsSearchUrl("snippet", "You are here moving in our midst lyrics")).toBe(
      "https://duckduckgo.com/?q=You%20are%20here%20moving%20in%20our%20midst%20lyrics",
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

  test("extracts UG .js-store HTML, deduplicates community Chords by votes in order, and cleans UG formatting edge cases", () => {
    const searchPayload = {
      store: {
        page: {
          data: {
            results: [
              { id: 1, song_name: "Way Maker Pro", artist_name: "Sinach", type: "Official", marketing_type: "pro", votes: 999, tab_url: "https://tabs.ultimate-guitar.com/tab/pro" },
              { id: 2, song_name: "Way Maker", artist_name: "Sinach", type: "Chords", version: 1, rating: 4.5, votes: 25, tab_url: "https://tabs.ultimate-guitar.com/tab/sinach/v1" },
              { id: 3, song_name: "Way Maker", artist_name: "Leeland", type: "Chords", version: 1, rating: 4.7, votes: 80, tab_url: "https://tabs.ultimate-guitar.com/tab/leeland/v1" },
              { id: 4, song_name: "Way Maker", artist_name: "Sinach", type: "Chords", version: 3, rating: 4.9, votes: 561, tab_url: "https://tabs.ultimate-guitar.com/tab/sinach/v3" },
            ],
          },
        },
      },
    };
    const encoded = JSON.stringify(searchPayload).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    const html = `<html><body><div class="js-store" data-content="${encoded}"></div></body></html>`;
    const extractedJson = extractUltimateGuitarStoreJsonFromHtml(html);
    expect(extractedJson).not.toBeNull();

    const parsed = parseUltimateGuitarSearchResults(extractedJson!, 10);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]?.artist).toBe("Sinach");
    expect(parsed[0]?.version).toBe(3);
    expect(parsed[0]?.votes).toBe(561);
    expect(parsed[1]?.artist).toBe("Leeland");

    expect(decodeHtmlEntities("I&rsquo;ve seen &ldquo;His&rdquo; grace")).toBe("I've seen \"His\" grace");

    const messyUgTab = `Sinach studio version -- half step down
Allan capo 4 standard tuning
https://www.youtube.com/watch?v=example

[Intro]
([ch]E[/ch]) [ch]A2/C#[/ch]

[Verse 1] (fingerpicking)
[tab][ch]G[/ch]    [ch]D[/ch]
I&rsquo;ve seen Your faithfulness[/tab]

[Instrumental]
[ch]G[/ch]  [ch]C[/ch]
Worthy

[Chorus] - x2
Way maker, miracle worker

[Bridge 1] (x4)
Even when I don't see it, You're working

[Chorus]
Way maker, miracle worker

[Bridge/Outro]
That is who You are`;

    const cleaned = cleanChordSheetToLyrics(messyUgTab);
    expect(cleaned.lyrics).toBe(
      `[Verse 1]\nI've seen Your faithfulness\n\n[Chorus]\nWay maker, miracle worker\n\n[Bridge]\nEven when I don't see it, You're working\n\n[Chorus]\nWay maker, miracle worker\n\n[Bridge]\nThat is who You are`,
    );
    expect(cleaned.sectionsCount).toBe(5);
  });

  test("classifies The Perfect Love of Jesus with ad-lib variations and bridge vamps into Verse, Chorus, and Bridge", () => {
    const perfectLove = `Better than I ever considered
Your forgiveness heals the depths of my being
This is where I find acceptance
No exceptions, undeniably free

After all I've seen, it's so clear to me
Without the love of Jesus, I don't know where I would be
Overwhelming grace covers all my days
Oh, the perfect love of Jesus is everything to me

I don't have to strive for perfection
In Your presence, I have all that I need
You hear me and all of my questions
And You listen, oh, You're patient with me

After all I've seen, it's so clear to me
Without the love of Jesus, I don't know where I would be
Overwhelming grace covers all my days
Oh, the perfect love of Jesus is everything to me, oh, oh

I'm loved, I'm chosen
Your arms are wide open
I could never mess it up
Oh, I could never mess it up
I'm loved, I'm chosen
Your arms are wide open
I could never mess it up, oh

After all I've seen, it's so clear to me
Without the love of Jesus, I don't know where I would be
Overwhelming grace covers all my days
Oh, the perfect love of Jesus is everything

I'm loved, I'm chosen
Your arms are wide open
I could never mess it up
I could never mess it up`;

    const res = structurePlainLyrics(perfectLove);
    expect(res.lyrics).toContain("[Verse 1]\nBetter than I ever considered");
    expect(res.lyrics).toContain("[Verse 2]\nI don't have to strive for perfection");
    expect(res.lyrics).toContain("[Chorus]\nAfter all I've seen, it's so clear to me");
    expect(res.lyrics).toContain("[Bridge]\nI'm loved, I'm chosen");
    expect(res.lyrics).not.toContain("[Verse 3]");
  });

  test("collapses consecutive bridge vamps and pairs split chorus blocks without mislabeling bridge as chorus", () => {
    const perfectLoveSplit = `Better than I ever considered
Your forgiveness
Heals the depths of my being

This where I find acceptance
No exceptions
Undeniably free

After all I've seen
It's so clear to me
Without the love of Jesus
I don't know where I would be

Overwhelming grace
Covers all my days
Oh the perfect love of Jesus
Is everything to me

I don't have to strive for perfection
In your presence
I have all that I need

After all I've seen
It's so clear to me
Without the love of Jesus
I don't know where I would be

Overwhelming grace
Covers all my days
Oh the perfect love of Jesus
Is everything

I'm loved
I'm chosen
Your arms are wide open
I could never mess it up

I'm loved
I'm chosen
Your arms are wide open
I could never mess it up

I'm loved
I'm chosen
Your arms are wide open
I could never mess it up

After all I've seen
It's so clear to me
Without the love of Jesus
I don't know where I would be

Overwhelming grace
Covers all my days
Oh the perfect love of Jesus
Is everything

I'm loved
I'm chosen
Your arms are wide open
I could never mess it up

I'm loved
I'm chosen
Your arms are wide open
I could never mess it up`;

    const res = structurePlainLyrics(perfectLoveSplit);
    expect(res.lyrics).toContain("[Chorus]\nAfter all I've seen");
    expect(res.lyrics).toContain("[Bridge]\nI'm loved");
    expect(res.lyrics).not.toContain("[Bridge 2]");
    expect(res.sectionsCount).toBe(8);
  });

  test("keeps distinct Way Maker verses separate while labeling Chorus and Bridge correctly", () => {
    const wayMaker = `You are here
Moving in our midst
I worship You
I worship You

You are here
Working in this place
I worship You
I worship You

You are
Way maker
Miracle worker
Promise keeper
Light in the darkness
My God
That is who You are

You are
Way maker
Miracle worker
Promise keeper
Light in the darkness
My God
That is who You are

You are here, touching every heart
I worship You
I worship You

Way maker
Miracle worker
Promise keeper
Light in the darkness
My God
That is who You are

By faith, I believe that
Even when I don't see it, You're working
Even when I don't feel it, You're working
You never stop
You never stop working

Even when I don't see it, You're working
Even when I don't feel it, You're working
You never stop
You never stop working`;

    const res = structurePlainLyrics(wayMaker);
    expect(res.lyrics).toContain("[Verse 1]\nYou are here\nMoving in our midst");
    expect(res.lyrics).toContain("[Verse 2]\nYou are here\nWorking in this place");
    expect(res.lyrics).toContain("[Verse 3]\nYou are here, touching every heart");
    expect(res.lyrics).toContain("[Chorus]\nWay maker");
    expect(res.lyrics).toContain("[Bridge]\n");
  });

  test("classifies Goodness of God with trailing ad-libs into Verse, Chorus, and Bridge", () => {
    const goodnessOfGod = `I love You, Lord
For Your mercy never failed me
All my days, I've been held in Your hands

All my life, You have been faithful
And all my life, You have been so, so good
With every breath that I am able
I will sing of the goodness of God

I love Your voice
You have led me through the fire
In darkest nights, You are close like no other

All my life, You have been faithful
And all my life, You have been so, so good
With every breath that I am able
I will sing of the goodness of God

Your goodness is running after, it's running after me
Your goodness is running after, it's running after me
With my life laid down, I'm surrendered now
I give You everything
Your goodness is running after, it's running after me, yeah

Your goodness is running after, it's running after me
Your goodness is running after, it's running after me
With my life laid down, I'm surrendered now
I give You everything
Your goodness is running after, it's running after me

All my life, You have been faithful
And all my life, You have been so, so good
With every breath that I am able
Oh, I will sing of the goodness of God`;

    const res = structurePlainLyrics(goodnessOfGod);
    expect(res.lyrics).toContain("[Verse 1]\nI love You, Lord");
    expect(res.lyrics).toContain("[Verse 2]\nI love Your voice");
    expect(res.lyrics).toContain("[Chorus]\nAll my life, You have been faithful");
    expect(res.lyrics).toContain("[Bridge]\nYour goodness is running after");
  });
});
