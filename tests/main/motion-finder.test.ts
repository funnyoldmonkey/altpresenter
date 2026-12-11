import { describe, expect, test } from "vitest";
import {
  buildPixabayVideoSearchUrl,
  formatClipDuration,
  formatMegabytes,
  IMAGE_SEARCH_LIMIT,
  mapPixabayVideoResults,
  pickVideoRendition,
} from "../../src/shared/image-finder-utils";

const r = (width: number, height: number, name: string) => ({
  width,
  height,
  url: `https://cdn.pixabay.com/video/${name}.mp4`,
  size: width * 5000,
  thumbnail: `https://cdn.pixabay.com/video/${name}.jpg`,
});

function hit(id: number, videos: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return { id, type: "animation", duration: 23, tags: "worship, lights, particles, abstract", user: "motionmaker", videos, ...extra };
}

describe("Motion BG Finder (Pixabay videos)", () => {
  test("search URL asks for motion graphics only, safe search, at least 1280 px, 10 per page", () => {
    const url = new URL(buildPixabayVideoSearchUrl("https://pixabay.com", "KEY", " worship lights "));
    expect(url.origin + url.pathname).toBe("https://pixabay.com/api/videos/");
    expect(url.searchParams.get("video_type")).toBe("animation");
    expect(url.searchParams.get("safesearch")).toBe("true");
    expect(url.searchParams.get("min_width")).toBe("1280");
    expect(url.searchParams.get("per_page")).toBe(String(IMAGE_SEARCH_LIMIT));
    expect(url.searchParams.get("q")).toBe("worship lights");
  });

  test("picks the version closest to 1080p by width, never 4K, whatever Pixabay calls it", () => {
    const rend = (w: number) => ({ width: w, height: Math.round((w * 9) / 16), url: `u${w}`, sizeBytes: null, thumbnail: null });
    // A 1080p upload: «large» is 1920.
    expect(pickVideoRendition([rend(1920), rend(1280), rend(960), rend(640)]).map((x) => x.width)).toEqual([1920, 1280]);
    // A 4K upload: «small» is the 1920 one.
    expect(pickVideoRendition([rend(3840), rend(2560), rend(1920), rend(1280)]).map((x) => x.width)).toEqual([1920, 1280]);
    // Odd sizes: 1936 is over, 1290 is the widest under.
    expect(pickVideoRendition([rend(2582), rend(1936), rend(1290), rend(968)]).map((x) => x.width)).toEqual([1290, 968]);
    // Everything over 1920: the narrowest.
    expect(pickVideoRendition([rend(3840), rend(2560)]).map((x) => x.width)).toEqual([2560]);
    expect(pickVideoRendition([])).toEqual([]);
  });

  test("maps hits with the chosen size, duration and the smallest thumbnail", () => {
    const [item] = mapPixabayVideoResults({
      hits: [hit(5090, { large: r(3840, 2160, "l"), medium: r(2560, 1440, "m"), small: r(1920, 1080, "s"), tiny: r(1280, 720, "t") })],
    });
    expect(item).toEqual({
      id: "5090",
      title: "Worship Lights Particles",
      creator: "motionmaker",
      durationSeconds: 23,
      width: 1920,
      height: 1080,
      sizeBytes: 1920 * 5000,
      downloadUrls: ["https://cdn.pixabay.com/video/s.mp4", "https://cdn.pixabay.com/video/t.mp4"],
      thumbnailUrl: "https://cdn.pixabay.com/video/t.jpg",
      // The hover preview streams the smallest rendition, never the download.
      previewSourceUrl: "https://cdn.pixabay.com/video/t.mp4",
    });
  });

  test("drops portrait clips, duplicates, broken entries and anything past the limit", () => {
    const ok = (id: number) => hit(id, { large: r(1920, 1080, `v${id}`) });
    const mapped = mapPixabayVideoResults({
      hits: [
        ok(1),
        ok(1),
        hit(2, { large: r(1080, 1920, "portrait") }),
        hit(3, { large: { url: "javascript:alert(1)", width: 1920, height: 1080 } }),
        hit(4, {}),
        null,
        ...Array.from({ length: 20 }, (_, i) => ok(100 + i)),
      ],
    });
    expect(mapped).toHaveLength(IMAGE_SEARCH_LIMIT);
    expect(mapped.map((m) => m.id)).not.toContain("2");
    expect(mapped.map((m) => m.id)).not.toContain("3");
    expect(mapped.map((m) => m.id)).not.toContain("4");
    expect(mapPixabayVideoResults({ hits: {} })).toEqual([]);
  });

  test("durations and sizes read like a clip list", () => {
    expect(formatClipDuration(23)).toBe("0:23");
    expect(formatClipDuration(80)).toBe("1:20");
    expect(formatClipDuration(null)).toBeNull();
    expect(formatMegabytes(13_040_000)).toBe("13 MB");
    expect(formatMegabytes(7_000_000)).toBe("7.0 MB");
    expect(formatMegabytes(null)).toBeNull();
  });
});
