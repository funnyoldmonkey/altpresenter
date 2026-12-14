import { describe, expect, test } from "vitest";
import { relativeSubfolderLabel, searchLocationLabel } from "../../src/shared/folder-path";

describe("folder-path searchLocationLabel", () => {
  test("returns current folder short name for direct children of search root", () => {
    expect(
      searchLocationLabel("C:\\Worship\\Presentations", "C:\\Worship\\Presentations\\Sermon.pptx"),
    ).toBe("Presentations");
    expect(searchLocationLabel("/Users/team/Videos", "/Users/team/Videos/intro.mp4")).toBe("Videos");
  });

  test("returns full relative subfolder path for nested matches (Windows & POSIX)", () => {
    expect(
      searchLocationLabel(
        "C:\\Worship\\Presentations",
        "C:\\Worship\\Presentations\\2026\\December\\Week 2\\Sermon.pptx",
      ),
    ).toBe("2026 / December / Week 2");

    expect(
      searchLocationLabel(
        "/Users/team/Images",
        "/Users/team/Images/Sunday/Youth/flyer.png",
      ),
    ).toBe("Sunday / Youth");
  });

  test("handles matched subfolders cleanly", () => {
    expect(
      searchLocationLabel("C:\\Worship\\Media", "C:\\Worship\\Media\\Archive"),
    ).toBe("Media");
    expect(
      searchLocationLabel("C:\\Worship\\Media", "C:\\Worship\\Media\\Archive\\2026"),
    ).toBe("Archive");
  });

  test("preserves relativeSubfolderLabel behavior when directory is root itself", () => {
    expect(relativeSubfolderLabel("C:\\Worship\\Media", "c:\\worship\\media")).toBe("");
  });

  test("handles deeply nested numeric subfolders (5-6 levels deep) accurately", () => {
    expect(
      relativeSubfolderLabel(
        "C:\\Worship\\Videos",
        "C:\\Worship\\Videos\\1\\2\\3\\4\\5\\6",
      ),
    ).toBe("1 / 2 / 3 / 4 / 5 / 6");
    expect(
      searchLocationLabel(
        "C:\\Worship\\Videos",
        "C:\\Worship\\Videos\\1\\2\\3\\4\\5\\clip.mp4",
      ),
    ).toBe("1 / 2 / 3 / 4 / 5");
  });
});
