import { claimLiveIntent } from "@renderer/lib/actions/live-intent";
import {
  bibleVersionLabel,
  parallelAt,
  parallelVersionFor,
  sameVersification,
  twinChapterVerses,
  useBibleStore,
  warnParallelVersification,
} from "@renderer/stores/bible.store";
import { useProjectionStore } from "@renderer/stores/projection.store";
import { useProgramStore } from "@renderer/stores/program.store";
import { useSettingsStore } from "@renderer/stores/settings.store";
import { previewVerse } from "@renderer/lib/actions/preview";
import { usePreviewStore } from "@renderer/stores/preview.store";
import { api } from "@renderer/lib/api";
import type { DraggedVerse } from "@renderer/lib/dnd";
import { canonAbbrev } from "@shared/bible-canon";
import { passageReference, passageText, type BibleSearchHit } from "@shared/types/bible";
import type { BaseContent, BibleParallel } from "@shared/types/projection";
import type { ProgramItemDTO } from "@shared/types/program";

export type BibleScheduleItem = Extract<ProgramItemDTO, { kind: "bible" }>;
/** Where a passage is: what `scheduleItemParallel` reads of a row, or of the Bible tab's verse. */
type PassageSource = Pick<BibleScheduleItem, "bibleVersionId" | "bibleBookId" | "chapter" | "verseFrom" | "verseTo">;

/** The verse on air and where it came from, so a parallel chosen while it is live reaches it
 *  (`chooseParallelVersion`). Stale as soon as anything else goes live: `base` is compared by identity. */
let liveVerse: { base: BaseContent; source: PassageSource } | null = null;
let parallelChoice = 0;

/** Called right after a verse goes live, with where it came from. */
export function recordLiveVerse(source: PassageSource): void {
  const { base } = useProjectionStore.getState();
  liveVerse = base?.kind === "bible" ? { base, source } : null;
}

/**
 * Chooses the parallel version: the Bible tab's chapter and PREVIEW at once, and the verse already live in place,
 * without a new scene, as a restyled verse (owner, 2026-11-19). A newer choice, or anything else going live
 * meanwhile, wins over a lookup still on its way.
 */
export async function chooseParallelVersion(versionId: number | null): Promise<void> {
  const choice = ++parallelChoice;
  await useBibleStore.getState().setParallelVersion(versionId);
  const live = liveVerse;
  if (live === null || useProjectionStore.getState().base !== live.base) return;
  const parallel = await scheduleItemParallel(live.source);
  if (choice !== parallelChoice || useProjectionStore.getState().base !== live.base) return;
  useProjectionStore.getState().setLiveParallel(parallel);
  recordLiveVerse(live.source);
}

/**
 * A schedule row's passage in the parallel version, or `null`: none is set, it
 * is the row's own version, or that version lacks the passage. The row names
 * its book by id, so its own version's books give the abbrev every version
 * shares (`canonAbbrev`).
 */
export async function scheduleItemParallel(item: PassageSource): Promise<BibleParallel | null> {
  const { bibleBookId, bibleVersionId, chapter, verseFrom, verseTo } = item;
  const { versions } = useBibleStore.getState();
  const setting = useSettingsStore.getState().settings["bible.parallelVersionId"];
  const parallelId = parallelVersionFor(setting, versions, bibleVersionId);
  if (parallelId === null || bibleVersionId === null || bibleBookId === null) return null;
  if (chapter === null || verseFrom === null) return null;
  try {
    const books = await api.bible.books(bibleVersionId);
    const book = books.find((b) => b.id === bibleBookId);
    if (!book) return null;
    const [ours, twins] = await Promise.all([
      api.bible.chapter(book.id, chapter),
      twinChapterVerses(parallelId, books, book.id, chapter),
    ]);
    if (!sameVersification(ours, twins)) {
      warnParallelVersification(parallelId, bibleVersionLabel(versions, parallelId) ?? "", `${book.name} ${chapter}`);
      return null;
    }
    const abbrev = canonAbbrev(book, books.length);
    const passage = await api.bible.passage(parallelId, abbrev, chapter, verseFrom, verseTo ?? verseFrom);
    return passage && { ...passage, versionLabel: bibleVersionLabel(versions, parallelId) };
  } catch (error) {
    // The verse still goes out, alone.
    console.error("[bible] parallel lookup failed", error);
    return null;
  }
}

/** Projects consecutive verses `startIndex..endIndex` and marks the range current — the single
 *  implementation behind `goLive()` on a verse target and the global ←/→
 *  shortcut (use-global-shortcuts.ts) while scripture is on the projector.
 *
 *  `walk` is a move within what is already live (←/→, the live grid, the
 *  remote): text hidden with T stays hidden until T again. `goLive()` leaves it
 *  out, so a verse sent from PREVIEW always shows its text. */
export function projectVerse(startIndex: number, endIndex = startIndex, options?: { walk?: boolean }): void {
  const bible = useBibleStore.getState();
  const { bookId, chapter, recordRecent, setCurrentVerseIndex, versionId, verses, versions } = bible;
  if (verses.length === 0) return;
  const from = Math.max(0, Math.min(startIndex, endIndex));
  const to = Math.min(verses.length - 1, Math.max(startIndex, endIndex));
  const selected = verses.slice(from, to + 1);
  if (selected.length === 0) return;
  const first = selected[0]!;
  const last = selected[selected.length - 1]!;
  const reference = passageReference(first.bookName, first.chapter, first.verse, last.verse);
  const text = passageText(selected);
  const projectedVerses = selected.map((v) => ({ verse: v.verse, text: v.text }));
  const versionLabel = bibleVersionLabel(versions, versionId);
  claimLiveIntent();
  useProgramStore.getState().setActive(null);
  const parallel = parallelAt(bible, from, to);
  if (bible.parallelMismatch && bible.parallelVersionId !== null) {
    warnParallelVersification(
      bible.parallelVersionId,
      bibleVersionLabel(versions, bible.parallelVersionId) ?? "",
      `${first.bookName} ${first.chapter}`,
    );
  }
  const live = useProjectionStore.getState().base;
  const keepHidden = options?.walk === true && live?.kind === "bible" && live.textHidden === true;
  useProjectionStore.getState().setBase({
    kind: "bible",
    text,
    reference,
    verses: projectedVerses,
    versionLabel,
    parallel,
    ...(keepHidden ? { textHidden: true } : {}),
  });
  recordLiveVerse({
    bibleVersionId: versionId,
    bibleBookId: bookId,
    chapter,
    verseFrom: first.verse,
    verseTo: last.verse,
  });
  setCurrentVerseIndex(from, to);
  if (bookId !== null && chapter !== null) recordRecent(bookId, chapter, first.verse, last.verse);
}

/** Live navigation: Option A — when a range (e.g. 1–3) is live, → advances to the next
 *  single verse (end + 1) and ← steps back to the preceding single verse (start - 1). */
export function advanceVerse(direction: 1 | -1): void {
  const { currentVerseIndex, currentVerseEndIndex, verses } = useBibleStore.getState();
  if (currentVerseIndex === null) return;
  const from = Math.min(currentVerseIndex, currentVerseEndIndex ?? currentVerseIndex);
  const to = Math.max(currentVerseIndex, currentVerseEndIndex ?? currentVerseIndex);
  const next = direction === 1 ? to + 1 : from - 1;
  if (next < 0 || next >= verses.length) return;
  projectVerse(next, next, { walk: true });
}

/** A search hit lives outside the loaded chapter: load it, then preview the
 *  verse the operator actually clicked. */
export async function previewSearchHit(hit: BibleSearchHit): Promise<void> {
  await previewPassage(hit.bookId, hit.chapter, hit.verse);
}

/** Loads a chapter and previews a verse or range of its verses — a search hit,
 *  a favorite, a recent passage or a typed reference. False: the chapter has no
 *  matching start verse, and nothing is previewed. */
export async function previewPassage(bookId: number, chapter: number, verseFrom: number, verseTo?: number): Promise<boolean> {
  await useBibleStore.getState().setBookAndChapter(bookId, chapter);
  const verses = useBibleStore.getState().verses;
  const startIndex = verses.findIndex((v) => v.verse === verseFrom);
  if (startIndex < 0) return false;
  const rawEnd = verseTo !== undefined && verseTo > verseFrom ? verses.findIndex((v) => v.verse === verseTo) : startIndex;
  const endIndex = rawEnd >= 0 ? rawEnd : verses.length - 1;
  previewVerse(startIndex, Math.max(startIndex, endIndex));
  return true;
}

/**
 * Loads a schedule row's chapter into the Bible tab, in the row's own version,
 * and — while the row is the one on air — marks its verse there as the live
 * one, so ←/→, the LIVE transport and a remote walk on from it, as from a
 * verse of the tab. A range's cursor is its last verse: → goes on past it.
 *
 * Already there (a book id is its version's), the chapter is not reloaded,
 * which would drop the ←/→ of a verse of it that is live. `stillWanted` is
 * asked after each round trip: anything the operator did meanwhile wins.
 */
async function openItemChapter(item: BibleScheduleItem, stillWanted: () => boolean): Promise<boolean> {
  const { bibleBookId, bibleVersionId, chapter } = item;
  if (bibleBookId === null || chapter === null) return false;
  const { setVersion, versionId } = useBibleStore.getState();
  if (bibleVersionId !== null && bibleVersionId !== versionId) await setVersion(bibleVersionId);
  if (!stillWanted()) return false;
  const tab = useBibleStore.getState();
  if (tab.bookId !== bibleBookId || tab.chapter !== chapter) await tab.setBookAndChapter(bibleBookId, chapter);
  if (!stillWanted()) return false;
  // By id: an edit of the schedule meanwhile copied every row (2026-11-15 audit, A16).
  const { activeIndex, items } = useProgramStore.getState();
  if (activeIndex !== null && items[activeIndex]?.id === item.id && useProjectionStore.getState().base?.kind === "bible") {
    const list = useBibleStore.getState().verses;
    const first = item.verseFrom ?? item.verseTo;
    const last = item.verseTo ?? item.verseFrom;
    const fromIdx = first !== null ? list.findIndex((v) => v.verse === first) : -1;
    const toIdx = last !== null ? list.findIndex((v) => v.verse === last) : fromIdx;
    if (fromIdx >= 0) useBibleStore.getState().setCurrentVerseIndex(fromIdx, toIdx >= fromIdx ? toIdx : fromIdx);
    else if (toIdx >= 0) useBibleStore.getState().setCurrentVerseIndex(toIdx, toIdx);
  }
  return true;
}

/**
 * A schedule row's verse, walked like one of the Bible tab (owner, 2026-11-06:
 * PREVIEW shows the row's whole chapter): the chapter is loaded there and that
 * verse previewed — only for a verse that exists (↓ on a chapter's last verse
 * must not reload it for nothing), and only while the operator is still on
 * that row.
 */
export async function previewItemVerse(item: BibleScheduleItem, verseFrom: number, verseTo = verseFrom): Promise<void> {
  const { bibleBookId, chapter } = item;
  if (bibleBookId === null || chapter === null) return;
  const target = usePreviewStore.getState().target;
  const stillHere = () => usePreviewStore.getState().target === target;
  const verses = await api.bible.chapter(bibleBookId, chapter);
  if (!verses.some((v) => v.verse === verseFrom) || !stillHere()) return;
  if (!(await openItemChapter(item, stillHere))) return;
  const tabVerses = useBibleStore.getState().verses;
  const startIndex = tabVerses.findIndex((v) => v.verse === verseFrom);
  if (startIndex < 0) return;
  const rawEnd = verseTo !== verseFrom ? tabVerses.findIndex((v) => v.verse === verseTo) : startIndex;
  const endIndex = rawEnd >= 0 ? rawEnd : startIndex;
  previewVerse(startIndex, endIndex, item);
}

/**
 * A schedule row's verse just went live: its chapter goes to the Bible tab at
 * once (owner, 2026-11-06), so → and a remote's PageDown walk on right away
 * instead of waiting for ↓ to hand it over. Only while that verse is still
 * what is live, and never over a verse of the tab waiting in PREVIEW: a row
 * reached by a video's «next» must not take the operator's next verse away.
 */
export async function handLiveItemToTab(item: BibleScheduleItem): Promise<void> {
  if (usePreviewStore.getState().target?.kind === "verse") return;
  const base = useProjectionStore.getState().base;
  await openItemChapter(item, () => useProjectionStore.getState().base === base);
}

/** Builds the drag/schedule payload for one verse or a range `startIndex..endIndex`
 *  of the loaded chapter — shared by the click-to-add footer button and the draggable row. */
export function buildVerseDrag(startIndex: number, endIndex = startIndex): DraggedVerse | null {
  const { bookId, chapter, verses, versionId } = useBibleStore.getState();
  if (versionId === null || bookId === null || chapter === null || verses.length === 0) return null;
  const from = Math.max(0, Math.min(startIndex, endIndex));
  const to = Math.min(verses.length - 1, Math.max(startIndex, endIndex));
  const selected = verses.slice(from, to + 1);
  if (selected.length === 0) return null;
  const first = selected[0]!;
  const last = selected[selected.length - 1]!;
  return {
    bibleVersionId: versionId,
    bibleBookId: bookId,
    chapter,
    verseFrom: first.verse,
    verseTo: last.verse,
    reference: passageReference(first.bookName, first.chapter, first.verse, last.verse),
    text: passageText(selected),
  };
}

/** Adds one verse or range `startIndex..endIndex` of the loaded chapter to the program. */
export function addVerseToSchedule(startIndex: number, endIndex = startIndex): void {
  const payload = buildVerseDrag(startIndex, endIndex);
  if (!payload) return;
  useProgramStore.getState().addItem({ kind: "bible", ...payload });
}
