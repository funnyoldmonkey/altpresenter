import { useEffect, useMemo, useState } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Button, Icon, Input } from "@renderer/components/ui";
import { cn } from "@renderer/lib/utils";
import { matchReference } from "@renderer/lib/bible-reference";
import type { BibleBookDTO } from "@shared/types/bible";
import { rpc } from "../client";
import { PickRow, TabSection, type RemoteContext } from "../RemoteApp";

type Version = { id: number; name: string; code: string };
type Verse = { verse: number; text: string };

/**
 * Books, chapters and verses on the phone, or a typed reference read by the PC's own parser («John 3:16-18»). Range
 * picks several verses without a Shift key: tap the first, then the last. Browsing here never moves the PC's Bible
 * tab; only GO LIVE does, as it would from the PC.
 */
export function BibleTab({ context }: { context: RemoteContext }) {
  const t = useT();
  const [versions, setVersions] = useState<Version[]>([]);
  const [versionId, setVersionId] = useState<number | null>(null);
  const [books, setBooks] = useState<BibleBookDTO[]>([]);
  const [book, setBook] = useState<BibleBookDTO | null>(null);
  const [chapter, setChapter] = useState<number | null>(null);
  const [verses, setVerses] = useState<Verse[] | null>(null);
  const [range, setRange] = useState(false);
  const [rangeStart, setRangeStart] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    void rpc<{ versions: Version[]; current: number | null }>({ op: "bible.versions" })
      .then(({ current, versions: list }) => {
        setVersions(list);
        setVersionId(current ?? list[0]?.id ?? null);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (versionId === null) return;
    let alive = true;
    void rpc<BibleBookDTO[]>({ op: "bible.books", versionId })
      .then((list) => {
        if (!alive) return;
        setBooks(list);
        setBook((was) => (was ? (list.find((b) => b.position === was.position) ?? null) : null));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [versionId]);

  useEffect(() => {
    if (!book || chapter === null) {
      setVerses(null);
      return;
    }
    let alive = true;
    setVerses(null);
    void rpc<Verse[]>({ op: "bible.chapter", bookId: book.id, chapter })
      .then((list) => {
        if (alive) setVerses(list);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [book, chapter]);

  const versionCode = versions.find((v) => v.id === versionId)?.code.toUpperCase() ?? "";

  function pickVerses(from: number, to: number) {
    if (!book || chapter === null) return;
    const label = `${book.name} ${chapter}:${from}${to > from ? `-${to}` : ""}`;
    context.pick({
      label: versionCode ? `${label} · ${versionCode}` : label,
      target: { kind: "bible", bookId: book.id, chapter, verseFrom: from, verseTo: to },
    });
  }

  function tapVerse(verse: number) {
    if (range && rangeStart === null) {
      setRangeStart(verse);
      return;
    }
    if (range && rangeStart !== null) {
      pickVerses(Math.min(rangeStart, verse), Math.max(rangeStart, verse));
      setRangeStart(null);
      return;
    }
    pickVerses(verse, verse);
  }

  function findTyped() {
    const open = book && chapter !== null ? { book, chapter } : undefined;
    const match = matchReference(books, query, "en", open)[0];
    if (!match || match.chapter === null) {
      setNotFound(true);
      return;
    }
    setNotFound(false);
    setBook(match.book);
    setChapter(match.chapter);
    if (match.verseFrom !== null) {
      const from = match.verseFrom;
      const to = match.verseTo ?? from;
      const label = `${match.book.name} ${match.chapter}:${from}${to > from ? `-${to}` : ""}`;
      context.pick({
        label: versionCode ? `${label} · ${versionCode}` : label,
        target: { kind: "bible", bookId: match.book.id, chapter: match.chapter, verseFrom: from, verseTo: to },
      });
    }
  }

  const picked = context.ready?.target.kind === "bible" ? context.ready.target : null;
  const testaments = useMemo(
    () => [
      { label: t("remote.oldTestament"), books: books.filter((b) => b.testament === "OT") },
      { label: t("remote.newTestament"), books: books.filter((b) => b.testament === "NT") },
    ],
    [books, t],
  );

  return (
    <div className="flex flex-col">
      <TabSection>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            findTyped();
          }}
        >
          <Input
            aria-label={t("remote.reference")}
            autoCapitalize="words"
            className="h-12 flex-1 text-base"
            data-testid="remote-bible-reference"
            enterKeyHint="go"
            onChange={(e) => {
              setQuery(e.target.value);
              setNotFound(false);
            }}
            placeholder={t("remote.referencePlaceholder")}
            value={query}
          />
          <Button data-testid="remote-bible-find" disabled={!query.trim()} size="touch" type="submit" variant="outline">
            <Icon name="search" />
          </Button>
        </form>
        {notFound ? <p className="text-xs text-danger-ink">{t("remote.referenceNotFound")}</p> : null}
        {versions.length > 1 ? (
          <select
            aria-label={t("remote.version")}
            className="focus-ring h-12 rounded-md border border-border bg-surface px-3 text-base text-foreground"
            onChange={(e) => setVersionId(Number(e.target.value))}
            value={versionId ?? undefined}
          >
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        ) : null}
      </TabSection>

      {book === null ? (
        testaments.map((group) =>
          group.books.length > 0 ? (
            <TabSection key={group.label} title={group.label}>
              <div className="grid grid-cols-3 gap-2">
                {group.books.map((b) => (
                  <Button className="px-1" data-testid="remote-bible-book" key={b.id} onClick={() => { setBook(b); setChapter(null); }} size="touch" variant="outline">
                    <span className="truncate">{b.name}</span>
                  </Button>
                ))}
              </div>
            </TabSection>
          ) : null,
        )
      ) : chapter === null ? (
        <TabSection
          title={book.name}
          trailing={
            <Button onClick={() => setBook(null)} size="sm" variant="ghost">
              <Icon name="arrowLeft" />
              {t("remote.books")}
            </Button>
          }
        >
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: book.chapterCount }, (_, i) => i + 1).map((n) => (
              <Button className="px-0" data-testid="remote-bible-chapter" key={n} onClick={() => setChapter(n)} size="touch" variant="outline">
                {n}
              </Button>
            ))}
          </div>
        </TabSection>
      ) : (
        <TabSection
          title={`${book.name} ${chapter}`}
          trailing={
            <div className="flex items-center gap-1">
              <Button
                data-testid="remote-bible-range"
                onClick={() => {
                  setRange((was) => !was);
                  setRangeStart(null);
                }}
                size="sm"
                toggled={range}
                variant="outline"
              >
                {t("remote.range")}
              </Button>
              <Button onClick={() => setChapter(null)} size="sm" variant="ghost">
                <Icon name="arrowLeft" />
                {t("remote.chapters")}
              </Button>
            </div>
          }
        >
          {range ? <p className="text-xs text-accent-ink">{rangeStart === null ? t("remote.rangeFirst") : t("remote.rangeLast")}</p> : null}
          {verses === null ? <p className="text-sm text-muted-foreground">{t("remote.loading")}</p> : null}
          <div className="flex flex-col gap-1">
            {verses?.map((verse) => {
              const inPick =
                picked !== null && picked.bookId === book.id && picked.chapter === chapter && verse.verse >= picked.verseFrom && verse.verse <= picked.verseTo;
              return (
                <PickRow
                  autoScroll={picked !== null && picked.bookId === book.id && picked.chapter === chapter && verse.verse === picked.verseFrom}
                  key={verse.verse}
                  leading={<span className="w-7 text-right text-xs font-semibold text-muted-foreground">{verse.verse}</span>}
                  onPick={() => tapVerse(verse.verse)}
                  picked={inPick || rangeStart === verse.verse}
                  testId="remote-bible-verse"
                >
                  <span className={cn("line-clamp-3 whitespace-normal")}>{verse.text}</span>
                </PickRow>
              );
            })}
          </div>
        </TabSection>
      )}
    </div>
  );
}
