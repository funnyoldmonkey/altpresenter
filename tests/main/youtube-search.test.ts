import { describe, expect, test } from "vitest";
import {
  YOUTUBE_SEARCH_MAX_RESULTS,
  formatYoutubeViews,
  mapYoutubeSearchEntries,
  normalizeYoutubeQuery,
  youtubeSearchArgs,
  youtubeThumbnailUrl,
} from "../../src/shared/youtube-search";

describe("in-app YouTube search", () => {
  test("asks yt-dlp for one flat page at a time", () => {
    expect(youtubeSearchArgs("way maker", 1)).toEqual([
      "ytsearch20:way maker",
      "--flat-playlist",
      "--dump-single-json",
      "--no-warnings",
      "--playlist-items",
      "1:20",
    ]);
    expect(youtubeSearchArgs("way maker", 3).slice(0, 1)).toEqual(["ytsearch60:way maker"]);
    expect(youtubeSearchArgs("way maker", 3).at(-1)).toBe("41:60");
    // Never past the cap.
    expect(youtubeSearchArgs("x", 999)[0]).toBe(`ytsearch${YOUTUBE_SEARCH_MAX_RESULTS}:x`);
  });

  test("a query is one trimmed line", () => {
    expect(normalizeYoutubeQuery("  amazing\n grace  ")).toBe("amazing grace");
    expect(normalizeYoutubeQuery("   ")).toBe("");
    expect(normalizeYoutubeQuery("a".repeat(500))).toHaveLength(200);
  });

  test("maps yt-dlp's flat entries to videos, in order, without live streams, channels or duplicates", () => {
    const raw = {
      _type: "playlist",
      entries: [
        { _type: "url", ie_key: "Youtube", id: "aaaaaaaaaaa", url: "https://www.youtube.com/watch?v=aaaaaaaaaaa", title: " Way Maker ", channel: "Leeland", duration: 323.0, view_count: 1234567, live_status: "not_live" },
        { _type: "url", ie_key: "Youtube", id: "bbbbbbbbbbb", url: "https://www.youtube.com/shorts/bbbbbbbbbbb", title: "Short clip", uploader: "Someone", duration: 41, view_count: 900 },
        { _type: "url", ie_key: "Youtube", id: "ccccccccccc", url: "https://www.youtube.com/watch?v=ccccccccccc", title: "Live worship", live_status: "is_live" },
        { _type: "url", ie_key: "Youtube", id: "ddddddddddd", url: "https://www.youtube.com/watch?v=ddddddddddd", title: "Premiere", live_status: "is_upcoming" },
        { _type: "url", ie_key: "YoutubeTab", id: "UCxxxxxxxxxxxxxxxxxxxxxx", url: "https://www.youtube.com/channel/UCxxxxxxxxxxxxxxxxxxxxxx", title: "A channel" },
        { _type: "url", ie_key: "Youtube", id: "aaaaaaaaaaa", url: "https://www.youtube.com/watch?v=aaaaaaaaaaa", title: "Way Maker (again)" },
        { _type: "url", ie_key: "Youtube", id: "eeeeeeeeeee", url: "https://www.youtube.com/watch?v=eeeeeeeeeee", title: "", channel: "No title" },
        null,
      ],
    };
    expect(mapYoutubeSearchEntries(raw)).toEqual([
      {
        id: "aaaaaaaaaaa",
        url: "https://www.youtube.com/watch?v=aaaaaaaaaaa",
        title: "Way Maker",
        channel: "Leeland",
        durationSeconds: 323,
        viewCount: 1234567,
        isShort: false,
      },
      {
        id: "bbbbbbbbbbb",
        url: "https://www.youtube.com/shorts/bbbbbbbbbbb",
        title: "Short clip",
        channel: "Someone",
        durationSeconds: 41,
        viewCount: 900,
        isShort: true,
      },
    ]);
    expect(mapYoutubeSearchEntries(null)).toEqual([]);
    expect(mapYoutubeSearchEntries({ entries: "nope" })).toEqual([]);
  });

  test("the still and the view count, as YouTube shows them", () => {
    expect(youtubeThumbnailUrl("aaaaaaaaaaa")).toBe("https://i.ytimg.com/vi/aaaaaaaaaaa/mqdefault.jpg");
    expect(formatYoutubeViews(1_234_567)).toBe("1.2M views");
    expect(formatYoutubeViews(3_400)).toBe("3.4K views");
    expect(formatYoutubeViews(1)).toBe("1 view");
    expect(formatYoutubeViews(null)).toBeNull();
  });
});
