import { describe, expect, test } from "vitest";
import { blendStops } from "../../src/renderer/src/components/shared/slide-view/slide-paint";

describe("slide-paint blendStops", () => {
  test("parses hex gradient stops accurately without green channel overflow", () => {
    const pairs: [string, string][] = [
      ["#0A142B", "#16254A"],
      ["#1A1C1B", "#252826"],
      ["#141026", "#261E45"],
      ["#09071C", "#1E1042"],
    ];

    for (const [c1, c2] of pairs) {
      const stops = blendStops([
        { pos: 0, color: c1 },
        { pos: 1, color: c2 },
      ]);
      expect(stops.length).toBeGreaterThan(2);
      for (const stop of stops.slice(1, -1)) {
        const m = /^rgba?\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(stop.color);
        expect(m, stop.color).not.toBeNull();
        const r = Number(m![1]);
        const g = Number(m![2]);
        const b = Number(m![3]);
        expect(r).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThanOrEqual(80);
        expect(g).toBeGreaterThanOrEqual(0);
        expect(g).toBeLessThanOrEqual(80);
        expect(b).toBeGreaterThanOrEqual(0);
        expect(b).toBeLessThanOrEqual(120);
      }
    }
  });
});
