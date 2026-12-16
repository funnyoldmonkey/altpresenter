/**
 * A song slide's lines flow as one paragraph on the projector (owner, 2026-12-16): on 2+ lines per slide, each line
 * on its own centred row read as a forced break. A chorded slide keeps one line per row, its chords over its words.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { SongScene } from "@renderer/components/shared/song-scene";
import { DEFAULT_SONG_THEME } from "@shared/types/song";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const content = {
  backgroundUrl: null,
  footer: [],
  lines: ["Amazing grace! How sweet the sound", "That saved a wretch like me!"],
  sizeCqw: 4,
  theme: DEFAULT_SONG_THEME,
};

test("two lines are one paragraph, joined by a space", () => {
  act(() => root.render(createElement(SongScene, { content })));
  const paragraphs = host.querySelectorAll("[data-song-block] > p");
  expect(paragraphs).toHaveLength(1);
  expect(paragraphs[0]?.textContent).toBe("Amazing grace! How sweet the sound That saved a wretch like me!");
});

test("a translation flows the same way", () => {
  act(() => root.render(createElement(SongScene, { content: { ...content, translation: ["Sublime gracia", "del Señor"] } })));
  const translated = host.querySelectorAll("[data-song-translation] > p");
  expect(translated).toHaveLength(1);
  expect(translated[0]?.textContent).toBe("Sublime gracia del Señor");
});
