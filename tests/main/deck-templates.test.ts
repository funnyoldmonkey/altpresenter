import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { parsePresetDefinitions } from "../../src/main/slides/pptx/geometry";
import { readPptxDeck, type PptxResources } from "../../src/main/slides/pptx/reader";
import { parseTableStyles } from "../../src/main/slides/pptx/table-style";
import { applyEditsToPptxBuffer, buildBlankPptxBuffer } from "../../src/main/slides/pptx-editor";
import { buildEditableSlideFromTemplate, DECK_TEMPLATES } from "../../src/shared/deck-templates";

const ooxmlDir = path.join(__dirname, "../../resources/ooxml");
let resources: PptxResources;
let tmpDir: string;

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "deck-templates-test-"));
  resources = {
    presets: parsePresetDefinitions(fs.readFileSync(path.join(ooxmlDir, "presetShapeDefinitions.xml"), "utf8")),
    tableStyles: parseTableStyles(fs.readFileSync(path.join(ooxmlDir, "tableStyles.xml"), "utf8")),
    tagSlideIds: true,
  };
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

let uidSeq = 1;
const nextUid = (prefix: string) => `${prefix}-${uidSeq++}`;

describe("DECK_TEMPLATES", () => {
  test("provides 50 unique one-word templates each with Intro, Body, and Conclusion slides", () => {
    expect(DECK_TEMPLATES).toHaveLength(50);
    const names = new Set<string>();
    const ids = new Set<string>();

    for (const tpl of DECK_TEMPLATES) {
      expect(tpl.name).toMatch(/^[A-Za-z]+$/);
      expect(names.has(tpl.name)).toBe(false);
      expect(ids.has(tpl.id)).toBe(false);
      names.add(tpl.name);
      ids.add(tpl.id);

      const specs = tpl.buildSlides(12192000, 6858000);
      expect(specs).toHaveLength(3);
      expect(specs.map((s) => s.role)).toEqual(["intro", "body", "conclusion"]);
      expect(specs.every((s) => s.elements.length >= 2)).toBe(true);
    }
  });

  test("all 50 templates compile to valid OOXML .pptx packages with zero damaged slides", () => {
    const blank = buildBlankPptxBuffer();

    for (const tpl of DECK_TEMPLATES) {
      const specs = tpl.buildSlides(12192000, 6858000);
      const editableSlides = specs.map((spec) =>
        buildEditableSlideFromTemplate(spec, 12192000, 6858000, nextUid),
      );
      const bytes = applyEditsToPptxBuffer(blank, editableSlides);
      const outPath = path.join(tmpDir, `${tpl.id}.pptx`);
      fs.writeFileSync(outPath, bytes);

      const deck = readPptxDeck(outPath, resources);
      expect(deck.slides, tpl.name).toHaveLength(3);
      for (const slide of deck.slides) {
        expect(slide.model.damaged, tpl.name).toBeUndefined();
        expect(slide.model.elements.length, tpl.name).toBeGreaterThan(0);
      }
    }
  });
});
