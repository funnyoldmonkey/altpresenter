import { parseChangelogMarkdown } from "@shared/changelog";
import type { ChangelogsResponse } from "@shared/types/updates";

const DEFAULT_CHANGELOG_URL = "https://raw.githubusercontent.com/funnyoldmonkey/altpresenter/main/README.md";
const FETCH_TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 5 * 60 * 1000;

let cachedRemote: { fetchedAt: number; data: ChangelogsResponse } | null = null;

function bundledChangelogs(): ChangelogsResponse {
  const raw = typeof __BUNDLED_CHANGELOG_MD__ === "string" ? __BUNDLED_CHANGELOG_MD__ : "";
  return { entries: parseChangelogMarkdown(raw), source: "bundled" };
}

/**
 * Loads structured AltPresenter changelogs from `README.md` on GitHub (or `WORSHIP_CHANGELOG_URL` in tests),
 * falling back seamlessly to the copy bundled inside this build when offline or unreachable.
 */
export async function getChangelogs(): Promise<ChangelogsResponse> {
  const overrideUrl = process.env["WORSHIP_CHANGELOG_URL"]?.trim() || null;
  const targetUrl = overrideUrl ?? DEFAULT_CHANGELOG_URL;

  if (!overrideUrl && cachedRemote && Date.now() - cachedRemote.fetchedAt < CACHE_TTL_MS) {
    return cachedRemote.data;
  }

  try {
    const res = await fetch(targetUrl, {
      headers: { Accept: "text/plain, text/markdown;q=0.9, */*;q=0.8" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return bundledChangelogs();

    const markdown = await res.text();
    const entries = parseChangelogMarkdown(markdown);
    if (entries.length === 0) return bundledChangelogs();

    const result: ChangelogsResponse = { entries, source: "remote" };
    if (!overrideUrl) cachedRemote = { fetchedAt: Date.now(), data: result };
    return result;
  } catch {
    return bundledChangelogs();
  }
}
