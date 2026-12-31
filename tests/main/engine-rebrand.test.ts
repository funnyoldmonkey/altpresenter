/** The published Windows engine carries AltPresenter's name in its version resource (v1.0.29). */
import { describe, expect, test } from "vitest";
import { rebrandWindowsEngine } from "../../scripts/engine-rebrand";

const wide = (text: string) => Buffer.from(text, "utf16le");

describe("rebrandWindowsEngine", () => {
  test("swaps the names in place, keeps the size and the copyright", () => {
    const exe = Buffer.concat([
      Buffer.from([0x4d, 0x5a, 0, 0]),
      wide("CompanyName\0Himnova Live\0"),
      wide("FileDescription\0Himnova Live media engine\0"),
      wide("LegalCopyright\0Nicolas Amorosi, GPL-3.0-or-later\0"),
      wide("ProductName\0Himnova Live\0"),
      Buffer.from("Himnova Live (narrow, untouched)"),
    ]);
    const { data, swapped } = rebrandWindowsEngine(exe);
    expect(swapped).toBe(3);
    expect(data.length).toBe(exe.length);
    expect(data.includes(wide("Himnova"))).toBe(false);
    expect(data.includes(wide("FileDescription\0AltPresenter Media Engine\0"))).toBe(true);
    expect(data.includes(wide("CompanyName\0AltPresenter\0"))).toBe(true);
    expect(data.includes(wide("Nicolas Amorosi, GPL-3.0-or-later"))).toBe(true);
    expect(data.includes(Buffer.from("Himnova Live (narrow, untouched)"))).toBe(true);
  });

  test("an engine that already says AltPresenter is left as it is", () => {
    const exe = wide("FileDescription\0AltPresenter Media Engine\0");
    const { data, swapped } = rebrandWindowsEngine(exe);
    expect(swapped).toBe(0);
    expect(data.equals(exe)).toBe(true);
  });
});
