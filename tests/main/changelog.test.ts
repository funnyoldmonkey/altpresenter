import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  compareSemver,
  extractChangelogMarkdown,
  parseChangelogMarkdown,
  parseInlineMarkdown,
} from "../../src/shared/changelog";

describe("changelog parser", () => {
  test("compares semver strings accurately across optional v prefix", () => {
    expect(compareSemver("v1.0.19", "1.0.18")).toBeGreaterThan(0);
    expect(compareSemver("1.0.19", "v1.0.19")).toBe(0);
    expect(compareSemver("v1.0.0", "1.0.18")).toBeLessThan(0);
    expect(compareSemver("1.1.0", "1.0.99")).toBeGreaterThan(0);
  });

  test("extracts and parses the real repository README.md changelogs down to v1.0.0", () => {
    const readme = fs.readFileSync(path.resolve("README.md"), "utf8");
    const sliced = extractChangelogMarkdown(readme);
    expect(sliced).toContain("### `v1.0.20`");
    expect(sliced).toContain("### `v1.0.0`");
    expect(sliced).not.toContain("## Updates & Data Safety");

    const entries = parseChangelogMarkdown(readme);
    expect(entries.length).toBeGreaterThanOrEqual(21);
    expect(entries[0]?.version).toBe("1.0.20");
    expect(entries[0]?.headline).toBeTruthy();
    expect(entries[0]?.items.length).toBeGreaterThan(0);
    expect(entries[entries.length - 1]?.version).toBe("1.0.0");

    const v115 = entries.find((e) => e.version === "1.0.15");
    expect(v115?.items.some((item) => item.subItems.length > 0)).toBe(true);
  });

  test("parses inline bold, italic, code, and strips raw links cleanly", () => {
    const tokens = parseInlineMarkdown(
      "Use **Changelogs** in `README.md` from [GitHub](https://github.com/funnyoldmonkey/altpresenter) and *enjoy*.",
    );
    expect(tokens).toEqual([
      { kind: "text", value: "Use " },
      { kind: "bold", value: "Changelogs" },
      { kind: "text", value: " in " },
      { kind: "code", value: "README.md" },
      { kind: "text", value: " from GitHub and " },
      { kind: "italic", value: "enjoy" },
      { kind: "text", value: "." },
    ]);
  });
});
