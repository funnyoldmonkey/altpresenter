import type { ChangelogEntry, ChangelogItem } from "./types/updates";

export type InlineSegment = {
  kind: "text" | "bold" | "italic" | "code";
  value: string;
};

/** Compares two semantic version strings (`major.minor.patch`, optional leading `v`). */
export function compareSemver(a: string, b: string): number {
  const parse = (raw: string) =>
    raw
      .trim()
      .replace(/^v/i, "")
      .split("-")[0]!
      .split(".")
      .map((part) => Number.parseInt(part, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da !== db) return da - db;
  }
  return 0;
}

/** Extracts the `## Changelog` section from a README markdown document (stopping at the next `## ` section). */
export function extractChangelogMarkdown(readmeMd: string): string {
  const normalized = readmeMd.replace(/\r\n?/g, "\n");
  const startMatch = /^##\s+Changelog\b.*$/m.exec(normalized);
  if (!startMatch) return normalized;

  const afterStart = normalized.slice(startMatch.index + startMatch[0].length);
  const nextSection = /\n##\s+[^\n]+/.exec(afterStart);
  const slice = nextSection ? afterStart.slice(0, nextSection.index) : afterStart;
  return slice.replace(/\n+---\s*$/, "").trim();
}

/** Parses AltPresenter's `## Changelog` markdown entries into structured version sections. */
export function parseChangelogMarkdown(markdown: string): ChangelogEntry[] {
  const sectionText = /^##\s+Changelog\b/m.test(markdown)
    ? extractChangelogMarkdown(markdown)
    : markdown.replace(/\r\n?/g, "\n");

  const entries: ChangelogEntry[] = [];
  let current: ChangelogEntry | null = null;
  let lastItem: ChangelogItem | null = null;

  for (const rawLine of sectionText.split("\n")) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed === "---") continue;

    const versionMatch = /^###\s+`?v?(\d+\.\d+\.\d+)`?\s*$/.exec(trimmed);
    if (versionMatch) {
      if (current) entries.push(current);
      current = { version: versionMatch[1]!, headline: null, items: [] };
      lastItem = null;
      continue;
    }
    if (!current) continue;

    const headlineMatch = /^\*\*(.+)\*\*$/.exec(trimmed);
    if (headlineMatch && current.headline === null && current.items.length === 0) {
      current.headline = headlineMatch[1]!.trim();
      continue;
    }

    const subBulletMatch = /^\s{2,}[-*]\s+(.+)$/.exec(rawLine);
    if (subBulletMatch && lastItem) {
      lastItem.subItems.push(subBulletMatch[1]!.trim());
      continue;
    }

    const bulletMatch = /^[-*]\s+(.+)$/.exec(trimmed);
    if (bulletMatch) {
      lastItem = { text: bulletMatch[1]!.trim(), subItems: [] };
      current.items.push(lastItem);
    }
  }

  if (current) entries.push(current);
  return entries;
}

const INLINE_TOKEN_RE = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g;

/** Converts inline markdown (`[label](url)`, `` `code` ``, `**bold**`, `*italic*`) into plain UI tokens. */
export function parseInlineMarkdown(text: string): InlineSegment[] {
  const withoutLinks = text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  const out: InlineSegment[] = [];
  let cursor = 0;

  for (const match of withoutLinks.matchAll(INLINE_TOKEN_RE)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      out.push({ kind: "text", value: withoutLinks.slice(cursor, index) });
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      out.push({ kind: "code", value: token.slice(1, -1) });
    } else if (token.startsWith("**") && token.endsWith("**")) {
      out.push({ kind: "bold", value: token.slice(2, -2) });
    } else if (token.startsWith("*") && token.endsWith("*")) {
      out.push({ kind: "italic", value: token.slice(1, -1) });
    } else {
      out.push({ kind: "text", value: token });
    }
    cursor = index + token.length;
  }

  if (cursor < withoutLinks.length) {
    out.push({ kind: "text", value: withoutLinks.slice(cursor) });
  }
  return out;
}
