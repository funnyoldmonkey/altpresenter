/**
 * Section keys (owner, 2026-12-17): a tapped letter is section 1 (C: Chorus 1) and a digit tapped while the letter is
 * held is that numbered one (hold C, tap 2: Chorus 2) — nothing moves on the letter's press, so Chorus 1 never flashes
 * on the way. Pressing again where you already are goes back to that section's first line.
 */
import { beforeEach, expect, test } from "vitest";
import { releaseShortcut, runShortcut } from "@renderer/lib/hooks/use-global-shortcuts";
import { useProjectionStore } from "@renderer/stores/projection.store";
import { resolveSong } from "@renderer/stores/song.store";
import { parseLyrics, sectionKey } from "@shared/song-text";
import { DEFAULT_SONG_THEME, type Song } from "@shared/types/song";

const initial = useProjectionStore.getState();

function goLiveWith(lyrics: string): void {
  const song: Song = {
    id: 1,
    title: "Test",
    number: null,
    authors: null,
    copyright: null,
    ccliNumber: null,
    notes: null,
    sections: parseLyrics(lyrics, "en").sections,
    order: [],
    themeId: null,
    sourceFolder: null,
    file: null,
    updatedAt: 1,
  };
  const store = useProjectionStore.getState();
  store.beginScene();
  store.setBase({
    kind: "song",
    songId: 1,
    song: resolveSong(song, DEFAULT_SONG_THEME, null),
    slideIndex: 1,
    detour: null,
    lyricsHidden: false,
    enterSeq: 0,
    theme: DEFAULT_SONG_THEME,
    sizeCqw: 4,
    backgroundVideo: null,
    language: "both",
  });
}

function liveSection(): string | undefined {
  const { base } = useProjectionStore.getState();
  if (base?.kind !== "song") return undefined;
  return base.detour?.sectionKey ?? base.song.slides[base.slideIndex - 1]?.sectionKey;
}

beforeEach(() => {
  useProjectionStore.setState(initial, true);
});

const tap = (letter: string) => {
  runShortcut(letter, false, false, `Key${letter.toUpperCase()}`);
  releaseShortcut(letter);
};
const digit = (n: number) => runShortcut(String(n), false, false, `Digit${n}`);
const holdWith = (letter: string, n: number) => {
  runShortcut(letter, false, false, `Key${letter.toUpperCase()}`);
  digit(n);
  releaseShortcut(letter);
};

test("a tap of C is Chorus 1; holding C and tapping 2 is Chorus 2, with nothing in between", () => {
  goLiveWith("[Verse 1]\none\n\n[Chorus 1]\ntwo\n\n[Verse 2]\nthree\n\n[Chorus 2]\nfour");
  tap("c");
  expect(liveSection()).toBe(sectionKey("chorus", 1));
  // A number on its own is nobody's: verses are V and V+2 like every other section.
  digit(2);
  expect(liveSection()).toBe(sectionKey("chorus", 1));
  tap("v");
  expect(liveSection()).toBe(sectionKey("verse", 1));
  holdWith("v", 2);
  expect(liveSection()).toBe(sectionKey("verse", 2));
  tap("v");
  expect(liveSection()).toBe(sectionKey("verse", 1));
  // The letter's press alone moves nothing: only the digit does.
  runShortcut("c", false, false, "KeyC");
  expect(liveSection()).toBe(sectionKey("verse", 1));
  digit(2);
  expect(liveSection()).toBe(sectionKey("chorus", 2));
  releaseShortcut("c");
  expect(liveSection()).toBe(sectionKey("chorus", 2));
});

test("pressing again where you already are goes back to that section's first line, and no further", () => {
  goLiveWith("[Verse 1]\none\n\nmore\n\n[Chorus]\nl1\n\nl2\n\n[Verse 2]\nthree");
  const slide = () => {
    const { base } = useProjectionStore.getState();
    return base?.kind === "song" ? base.song.slides[base.slideIndex - 1] : undefined;
  };
  tap("c");
  expect(slide()?.sectionKey).toBe(sectionKey("chorus", 1));
  runShortcut("ArrowRight", false, false, "ArrowRight");
  // A few lines down the chorus…
  expect(slide()?.sectionKey).toBe(sectionKey("chorus", 1));
  expect(slide()?.indexInSection).toBe(1);
  // …C again is the chorus's first line; again and again, still there.
  tap("c");
  expect(slide()?.sectionKey).toBe(sectionKey("chorus", 1));
  expect(slide()?.indexInSection).toBe(0);
  tap("c");
  tap("c");
  expect(slide()?.indexInSection).toBe(0);
  // The same for a verse.
  tap("v");
  runShortcut("ArrowRight", false, false, "ArrowRight");
  expect(slide()?.sectionKey).toBe(sectionKey("verse", 1));
  expect(slide()?.indexInSection).toBe(1);
  tap("v");
  expect(slide()?.indexInSection).toBe(0);
});

test("hold P and tap 3 is Bridge 3; a number the song does not have moves nothing", () => {
  goLiveWith("[Verse 1]\none\n\n[Bridge 1]\na\n\n[Bridge 2]\nb\n\n[Bridge 3]\nc\n\n[Verse 2]\nd");
  holdWith("p", 3);
  expect(liveSection()).toBe(sectionKey("bridge", 3));
  holdWith("p", 4);
  expect(liveSection()).toBe(sectionKey("bridge", 3));
  tap("p");
  expect(liveSection()).toBe(sectionKey("bridge", 1));
});
