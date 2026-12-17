/**
 * Minimized editors (owner, 2026-12-17): three at most in the top bar, in the order they were minimized, each gone
 * when restored or closed; the presentation editor's own minimize joins the same list.
 */
import { beforeEach, expect, test } from "vitest";
import { EDITOR_KEYS, MAX_MINIMIZED_EDITORS, useUiStore } from "@renderer/stores/ui.store";

const initial = useUiStore.getState();
const pill = (key: string) => ({ key, icon: "song" as const, label: key, dirty: false });

beforeEach(() => useUiStore.setState(initial, true));

test("three at most, in the order they were minimized", () => {
  const ui = useUiStore.getState();
  ui.minimizeEditor(pill("a"));
  ui.minimizeEditor(pill("b"));
  ui.minimizeEditor(pill("c"));
  ui.minimizeEditor(pill("d"));
  expect(MAX_MINIMIZED_EDITORS).toBe(3);
  expect(useUiStore.getState().minimizedEditors.map((e) => e.key)).toEqual(["a", "b", "c"]);
});

test("restored or closed, its pill goes; the others keep their places", () => {
  const ui = useUiStore.getState();
  ui.minimizeEditor(pill("a"));
  ui.minimizeEditor(pill("b"));
  ui.minimizeEditor(pill("c"));
  ui.restoreEditor("b");
  ui.forgetEditor("a");
  expect(useUiStore.getState().minimizedEditors.map((e) => e.key)).toEqual(["c"]);
});

test("the presentation editor counts toward the three, and leaves when it closes", () => {
  const ui = useUiStore.getState();
  ui.requestOpenPresentationEditor({ assetId: null, folderPath: null });
  ui.minimizeEditor(pill("a"));
  ui.minimizePresentationEditor();
  expect(useUiStore.getState().minimizedEditors.map((e) => e.key)).toEqual(["a", EDITOR_KEYS.presentation]);
  expect(useUiStore.getState().presentationEditor.minimized).toBe(true);
  ui.restorePresentationEditor();
  expect(useUiStore.getState().presentationEditor.minimized).toBe(false);
  ui.minimizePresentationEditor();
  ui.closePresentationEditor();
  expect(useUiStore.getState().minimizedEditors.map((e) => e.key)).toEqual(["a"]);
});

test("a Lyrics Finder import while the new song is minimized with changes waits for the operator", () => {
  const ui = useUiStore.getState();
  ui.openNewSongWithDraft({ title: "First" });
  ui.minimizeEditor({ ...pill(EDITOR_KEYS.newSong), dirty: true });
  ui.openNewSongWithDraft({ title: "Second" });
  expect(useUiStore.getState().replacingNewSongDraft).toEqual({ title: "Second" });
  expect(useUiStore.getState().pendingNewSongDraft).toEqual({ title: "First" });
  ui.answerReplacingNewSong(true);
  expect(useUiStore.getState().pendingNewSongDraft).toEqual({ title: "Second" });
  expect(useUiStore.getState().minimizedEditors).toEqual([]);
});
