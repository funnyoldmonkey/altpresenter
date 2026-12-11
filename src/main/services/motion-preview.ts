import { randomUUID } from "node:crypto";

/**
 * The Motion BG Finder's moving previews. The control window's CSP allows no
 * remote media, and stays that way: a result's smallest rendition is streamed
 * through `worship://motion-preview/<token>` instead. The token is a capability,
 * like every other `worship://` URL — handed out only for the results of a
 * Pixabay search main itself ran, so the renderer can never make main fetch an
 * address of its own choosing.
 */
/** Above the search cache's own reach (50 searches × 10 results), so a cached answer's previews still play. */
const MAX_TOKENS = 600;
const tokens = new Map<string, string>();

/** A `worship://` URL that streams `sourceUrl`, valid for this session. */
export function motionPreviewUrl(sourceUrl: string): string {
  const token = randomUUID();
  tokens.set(token, sourceUrl);
  while (tokens.size > MAX_TOKENS) {
    const oldest = tokens.keys().next().value;
    if (oldest === undefined) break;
    tokens.delete(oldest);
  }
  return `worship://motion-preview/${token}`;
}

const PASSED_HEADERS = ["content-type", "content-length", "content-range", "accept-ranges", "last-modified", "etag"];

/** Streams a preview, forwarding `Range` so the `<video>` can start at once and loop. Nothing is written to disk. */
export async function serveMotionPreview(request: Request, token: string | undefined): Promise<Response> {
  const sourceUrl = token ? tokens.get(token) : undefined;
  if (!sourceUrl) return new Response("Not found", { status: 404 });
  const range = request.headers.get("range");
  try {
    const upstream = await fetch(sourceUrl, {
      method: request.method === "HEAD" ? "HEAD" : "GET",
      headers: {
        "User-Agent": "AltPresenter/1.0.11 (https://github.com/funnyoldmonkey/altpresenter)",
        ...(range ? { Range: range } : {}),
      },
      redirect: "follow",
      signal: request.signal,
    });
    if (!upstream.ok) return new Response("Not found", { status: 404 });
    const contentType = upstream.headers.get("content-type") ?? "";
    if (contentType && !contentType.startsWith("video/") && contentType !== "application/octet-stream") {
      return new Response("Not found", { status: 404 });
    }
    const headers = new Headers({ "Cache-Control": "no-store" });
    for (const name of PASSED_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (!headers.has("accept-ranges")) headers.set("accept-ranges", "bytes");
    return new Response(request.method === "HEAD" ? null : upstream.body, { status: upstream.status, headers });
  } catch {
    return new Response("Unavailable", { status: 502 });
  }
}
