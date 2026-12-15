import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { getDefaultPixabayApiKey, resolvePixabayApiKey } from "../../src/main/services/pixabay-key";
import {
  buildPixabaySearchUrl,
  extensionFromMimeOrUrl,
  IMAGE_MIN_WIDTH,
  IMAGE_SEARCH_LIMIT,
  imageFileStem,
  mapPixabayResults,
  normalizePixabayKey,
  sanitizeImageBaseName,
  titleFromTags,
} from "../../src/shared/image-finder-utils";
import { DEFAULT_SETTINGS, SETTINGS_VALIDATORS } from "../../src/shared/types/settings";

function hit(id: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    tags: "sunset, mountains, sky, nature",
    user: "jdoe",
    imageWidth: 6000,
    imageHeight: 4000,
    largeImageURL: `https://pixabay.com/get/large-${id}.jpg`,
    webformatURL: `https://pixabay.com/get/web-${id}_640.jpg`,
    previewURL: `https://cdn.pixabay.com/photo/preview-${id}_150.jpg`,
    ...extra,
  };
}

describe("Image Finder (Pixabay)", () => {
  test("search URL asks for landscape, safe-search photos at least 1280 px wide, 10 per page", () => {
    const url = new URL(buildPixabaySearchUrl("https://pixabay.com/", "KEY-123", "  wooden cross "));
    expect(url.origin + url.pathname).toBe("https://pixabay.com/api/");
    expect(url.searchParams.get("key")).toBe("KEY-123");
    expect(url.searchParams.get("q")).toBe("wooden cross");
    expect(url.searchParams.get("image_type")).toBe("photo");
    expect(url.searchParams.get("orientation")).toBe("horizontal");
    expect(url.searchParams.get("safesearch")).toBe("true");
    expect(url.searchParams.get("min_width")).toBe(String(IMAGE_MIN_WIDTH));
    expect(url.searchParams.get("per_page")).toBe(String(IMAGE_SEARCH_LIMIT));
  });

  test("a pasted key loses blanks and line breaks", () => {
    expect(normalizePixabayKey("  1234-abcd\r\n")).toBe("1234-abcd");
    expect(normalizePixabayKey("   ")).toBe("");
  });

  test("maps hits, preferring Full HD over 1280 px and webformat over preview thumbnails", () => {
    const [plain, fullHd] = mapPixabayResults({
      hits: [hit(1), hit(2, { fullHDURL: "https://pixabay.com/get/fullhd-2.jpg" })],
    });
    expect(plain).toEqual({
      id: "1",
      title: "Sunset Mountains Sky",
      creator: "jdoe",
      width: 6000,
      height: 4000,
      downloadUrls: ["https://pixabay.com/get/large-1.jpg"],
      thumbnailUrl: "https://pixabay.com/get/web-1_640.jpg",
    });
    expect(fullHd?.downloadUrls).toEqual(["https://pixabay.com/get/fullhd-2.jpg", "https://pixabay.com/get/large-2.jpg"]);
  });

  test("drops duplicates, broken hits and anything past the limit", () => {
    const hits = [
      hit(1),
      hit(1),
      { id: 3, tags: "x" },
      hit(4, { largeImageURL: "javascript:alert(1)" }),
      null,
      ...Array.from({ length: 20 }, (_, i) => hit(100 + i)),
    ];
    const mapped = mapPixabayResults({ hits });
    expect(mapped).toHaveLength(IMAGE_SEARCH_LIMIT);
    expect(mapped[0]?.id).toBe("1");
    expect(mapped.map((m) => m.id)).not.toContain("3");
    expect(mapped.map((m) => m.id)).not.toContain("4");
    expect(mapPixabayResults({ hits: "nope" })).toEqual([]);
    expect(mapPixabayResults(null)).toEqual([]);
  });

  test("titles come from the first three tags", () => {
    expect(titleFromTags("cross, lake, sunset, holy spirit")).toBe("Cross Lake Sunset");
    expect(titleFromTags("")).toBe("Pixabay image");
    expect(titleFromTags(undefined)).toBe("Pixabay image");
  });

  test("file stems are safe on every OS and end with the Pixabay id", () => {
    expect(imageFileStem('Light: "Rays"/Cross?', "3643027")).toBe("Light Rays Cross - pixabay-3643027");
    expect(imageFileStem("", "../9")).toBe("Pixabay - pixabay-9");
    expect(sanitizeImageBaseName("...", "fallback")).toBe("fallback");
    expect(sanitizeImageBaseName("a".repeat(200), "x")).toHaveLength(60);
  });

  test("extension follows the MIME type, then the URL, then JPEG", () => {
    expect(extensionFromMimeOrUrl("image/png; charset=binary", "https://x/y.jpg")).toBe("png");
    expect(extensionFromMimeOrUrl(null, "https://x/y.webp")).toBe("webp");
    expect(extensionFromMimeOrUrl("application/octet-stream", "not a url")).toBe("jpg");
  });

  test("the key setting starts empty and only accepts a string or null", () => {
    expect(DEFAULT_SETTINGS["images.pixabayKey"]).toBeNull();
    expect(SETTINGS_VALIDATORS["images.pixabayKey"]("1234-abcd")).toBe(true);
    expect(SETTINGS_VALIDATORS["images.pixabayKey"](null)).toBe(true);
    expect(SETTINGS_VALIDATORS["images.pixabayKey"](42)).toBe(false);
    expect(SETTINGS_VALIDATORS["images.pixabayKey"]("x".repeat(500))).toBe(false);
  });

  test("reconstructs the built-in default Pixabay key without storing a plaintext secret in source", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "../../src/main/services/pixabay-key.ts"),
      "utf8",
    );
    expect(src).not.toContain("59106437-");

    const decoded = getDefaultPixabayApiKey();
    expect(decoded.length).toBe(34);
    expect(resolvePixabayApiKey(null)).toEqual({ apiKey: decoded, source: "default" });
    expect(resolvePixabayApiKey("   ")).toEqual({ apiKey: decoded, source: "default" });
    expect(resolvePixabayApiKey("  custom-pix-key\n")).toEqual({
      apiKey: "custom-pix-key",
      source: "custom",
    });
  });
});
