import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { unzipSync, strToU8, zipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { parsePresetDefinitions } from "../../src/main/slides/pptx/geometry";
import { readPptxDeck, type PptxResources } from "../../src/main/slides/pptx/reader";
import { parseTableStyles } from "../../src/main/slides/pptx/table-style";
import {
  applyEditsToPptxBuffer,
  buildBlankPptxBuffer,
  convertModelSlidesToPptxBuffer,
  loadEditablePptx,
} from "../../src/main/slides/pptx-editor";
import type { SlideModel } from "../../src/shared/types/slide-model";

const PNG_1X1_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PNG_1X1_BYTES = new Uint8Array(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  ),
);

const ooxmlDir = path.join(__dirname, "../../resources/ooxml");
let resources: PptxResources;
let tmpDir: string;

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pptx-editor-test-"));
  resources = {
    presets: parsePresetDefinitions(fs.readFileSync(path.join(ooxmlDir, "presetShapeDefinitions.xml"), "utf8")),
    tableStyles: parseTableStyles(fs.readFileSync(path.join(ooxmlDir, "tableStyles.xml"), "utf8")),
    tagSlideIds: true,
  };
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function slidePlainText(model: SlideModel): string {
  return model.elements
    .filter((e) => e.kind === "shape" && e.text)
    .flatMap((e) => (e.kind === "shape" && e.text ? e.text.paragraphs : []))
    .map((p) => p.runs.map((r) => (r.kind === "text" ? r.text : "")).join(""))
    .join("\n");
}

describe("pptx-editor", () => {
  test("buildBlankPptxBuffer produces a valid 16:9 presentation readable by readPptxDeck", () => {
    const buf = buildBlankPptxBuffer();
    const outPath = path.join(tmpDir, "blank.pptx");
    fs.writeFileSync(outPath, buf);

    const parsed = readPptxDeck(outPath, resources);
    expect(parsed.width).toBe(12192000);
    expect(parsed.height).toBe(6858000);
    expect(parsed.slides).toHaveLength(1);
    expect(parsed.slides[0]?.model.damaged).toBeUndefined();
  });

  test("surgical edits preserve untouched XML & notes, support add/duplicate/reorder/delete/image/background", () => {
    // Build a custom base .pptx containing an editable title box, an untouched star shape with custom marker, and a notesSlide rel
    const baseZip = unzipSync(buildBlankPptxBuffer());
    const untouchedShape = `<p:sp data-untouched="keep-me"><p:nvSpPr><p:cNvPr id="7" name="KeepStar"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="500000" y="500000"/><a:ext cx="600000" cy="600000"/></a:xfrm><a:prstGeom prst="star5"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="F59E0B"/></a:solidFill></p:spPr></p:sp>`;
    const editableShape = `<p:sp><p:nvSpPr><p:cNvPr id="2" name="TitleBox"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="1000000" y="1000000"/><a:ext cx="8000000" cy="1200000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="3600" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:latin typeface="Arial"/></a:rPr><a:t>Original Heading</a:t></a:r></a:p></p:txBody></p:sp>`;
    baseZip["ppt/slides/slide1.xml"] = strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${editableShape}${untouchedShape}</p:spTree></p:cSld></p:sld>`,
    );
    baseZip["ppt/slides/_rels/slide1.xml.rels"] = strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/></Relationships>`,
    );

    const srcPath = path.join(tmpDir, "source.pptx");
    fs.writeFileSync(srcPath, zipSync(baseZip));

    const loaded = loadEditablePptx(srcPath, 10, 20, ooxmlDir);
    expect(loaded.slides).toHaveLength(1);
    const slide1 = loaded.slides[0]!;
    expect(slide1.sourcePart).toBe("ppt/slides/slide1.xml");
    const titleEl = slide1.elements.find((e) => e.kind === "text");
    expect(titleEl?.kind === "text" && titleEl.text).toBe("Original Heading");

    // Edit title text + color + move it slightly, duplicate slide, add blank slide with image, and reorder
    const editedTitle = {
      ...titleEl!,
      kind: "text" as const,
      dirty: true,
      textDirty: true,
      fillDirty: true,
      text: "Updated Title\nSecond Line",
      color: "#10B981",
      fillColor: "#1E293B",
      x: 1200000,
    };

    const duplicatedSlide = {
      uid: "dup-slide",
      sourcePart: slide1.sourcePart,
      elements: [
        {
          ...editedTitle,
          id: "dup-title",
          text: "Duplicated Slide First",
        },
      ],
      deletedXmlIds: [],
      backgroundOverride: { kind: "solid" as const, color: "#172554" },
    };

    const newBlankWithImage = {
      uid: "new-slide",
      sourcePart: null,
      elements: [
        {
          id: "new-img",
          kind: "image" as const,
          xmlId: null,
          sourceElementIndex: null,
          dirty: true,
          x: 2000000,
          y: 1500000,
          w: 3000000,
          h: 2000000,
          rot: 0,
          part: null,
          dataUrl: PNG_1X1_DATA_URL,
          mimeExt: "png" as const,
        },
        {
          id: "new-txt",
          kind: "text" as const,
          xmlId: null,
          sourceElementIndex: null,
          dirty: true,
          textDirty: true,
          fillDirty: true,
          x: 1000000,
          y: 4000000,
          w: 8000000,
          h: 1000000,
          rot: 0,
          text: "Added TextBox",
          fontFamily: "Georgia",
          fontSize: 28,
          bold: false,
          italic: true,
          underline: true,
          color: "#FFFFFF",
          align: "l" as const,
          valign: "t" as const,
          fillColor: null,
        },
      ],
      deletedXmlIds: [],
      backgroundOverride: { kind: "image" as const, dataUrl: PNG_1X1_DATA_URL, mimeExt: "png" as const },
    };

    // Put duplicated slide FIRST, blank+image SECOND, edited original THIRD (reordered!)
    const editedBytes = applyEditsToPptxBuffer(new Uint8Array(fs.readFileSync(srcPath)), [
      duplicatedSlide,
      newBlankWithImage,
      {
        uid: slide1.uid,
        sourcePart: slide1.sourcePart,
        elements: [editedTitle],
        deletedXmlIds: [],
        backgroundOverride: { kind: "original" },
      },
    ]);

    const editedPath = path.join(tmpDir, "edited.pptx");
    fs.writeFileSync(editedPath, editedBytes);

    // Re-read with AltPresenter's real OOXML reader
    const reRead = readPptxDeck(editedPath, resources);
    expect(reRead.slides).toHaveLength(3);
    expect(reRead.slides.every((s) => !s.model.damaged)).toBe(true);

    expect(slidePlainText(reRead.slides[0]!.model)).toContain("Duplicated Slide First");
    expect(reRead.slides[0]!.model.background).toEqual({ kind: "solid", color: "rgb(23,37,84)" });

    expect(reRead.slides[1]!.model.background?.kind).toBe("image");
    expect(reRead.slides[1]!.model.elements.some((e) => e.kind === "picture")).toBe(true);
    expect(slidePlainText(reRead.slides[1]!.model)).toContain("Added TextBox");

    expect(slidePlainText(reRead.slides[2]!.model)).toContain("Updated Title");
    expect(slidePlainText(reRead.slides[2]!.model)).toContain("Second Line");

    // Verify untouched XML attribute on shape 7 was preserved AND duplicated slide dropped notesSlide rel
    const outZip = unzipSync(editedBytes);
    const reusedSlideXml = Buffer.from(outZip["ppt/slides/slide1.xml"]!).toString("utf8");
    expect(reusedSlideXml).toContain('data-untouched="keep-me"');
    const dupRelsXml = Buffer.from(outZip["ppt/slides/_rels/slide2.xml.rels"]!).toString("utf8");
    expect(dupRelsXml).not.toContain("notesSlide");
  });

  test("convertModelSlidesToPptxBuffer builds a valid .pptx from parsed slide models and binary parts", () => {
    const models: SlideModel[] = [
      {
        width: 9144000,
        height: 6858000,
        background: { kind: "solid", color: "#1E293B" },
        fonts: [],
        elements: [
          {
            kind: "shape",
            frame: { x: 914400, y: 914400, w: 7315200, h: 1200000, rot: 0, flipH: false, flipV: false },
            paths: [],
            fill: null,
            line: null,
            effects: { shadow: null, glow: null, softEdge: null, reflection: null, overlay: null },
            textRect: { l: 0, t: 0, r: 7315200, b: 1200000 },
            text: {
              insets: { l: 0, t: 0, r: 0, b: 0 },
              anchor: "ctr",
              anchorCenter: false,
              wrap: true,
              vertical: "horz",
              autofit: { kind: "none" },
              columns: { count: 1, spacing: 0 },
              rotation: 0,
              upright: false,
              paragraphs: [
                {
                  align: "ctr",
                  marginLeft: 0,
                  indent: 0,
                  lineSpacing: { pct: 100 },
                  spaceBefore: { pts: 0 },
                  spaceAfter: { pts: 0 },
                  rtl: false,
                  bullet: null,
                  endSize: 28,
                  tabs: [],
                  defaultTab: 914400,
                  runs: [
                    {
                      kind: "text",
                      text: "Converted From Legacy PPT",
                      font: "Arial",
                      size: 32,
                      bold: true,
                      italic: false,
                      underline: false,
                      strike: false,
                      caps: "none",
                      baseline: 0,
                      spacing: 0,
                      fill: { kind: "solid", color: "#FFFFFF" },
                      outline: null,
                      highlight: null,
                      effects: { shadow: null, glow: null, softEdge: null, reflection: null, overlay: null },
                    },
                  ],
                },
              ],
            },
          },
          {
            kind: "picture",
            frame: { x: 2000000, y: 2500000, w: 4000000, h: 3000000, rot: 0, flipH: false, flipV: false },
            image: { part: "ppt/p/0/10/raw.png", crop: null, fill: null, alpha: 1, effects: [] },
            fill: null,
            clip: null,
            line: null,
            effects: { shadow: null, glow: null, softEdge: null, reflection: null, overlay: null },
          },
        ],
      },
    ];

    const convertedBytes = convertModelSlidesToPptxBuffer(9144000, 6858000, models, (part) =>
      part === "ppt/p/0/10/raw.png" ? { bytes: PNG_1X1_BYTES, ext: "png" } : null,
    );
    const outPath = path.join(tmpDir, "converted.pptx");
    fs.writeFileSync(outPath, convertedBytes);

    const parsed = readPptxDeck(outPath, resources);
    expect(parsed.slides).toHaveLength(1);
    expect(parsed.slides[0]?.model.background).toEqual({ kind: "solid", color: "rgb(30,41,59)" });
    expect(slidePlainText(parsed.slides[0]!.model)).toContain("Converted From Legacy PPT");
    expect(parsed.slides[0]?.model.elements.some((e) => e.kind === "picture")).toBe(true);
  });

  test("round-trips shapes (rect/roundRect/ellipse/line), borders, opacity, gradients, image tint, typography & z-order", () => {
    const blank = buildBlankPptxBuffer();
    const firstBytes = applyEditsToPptxBuffer(blank, [
      {
        uid: "s1",
        sourcePart: null,
        backgroundOverride: {
          kind: "gradient",
          color1: "#0B1938",
          color2: "#162C5E",
          angle: 135,
        },
        deletedXmlIds: [],
        elements: [
          {
            id: "sh-rect",
            kind: "shape",
            shapeKind: "roundRect",
            xmlId: null,
            sourceElementIndex: null,
            dirty: true,
            styleDirty: true,
            x: 1000000,
            y: 1000000,
            w: 6000000,
            h: 3000000,
            rot: 0,
            fillColor: "#1E293B",
            fillOpacity: 60,
            border: { color: "#F59E0B", widthPt: 2.5, dash: "dash", opacity: 80 },
            cornerRadius: 15,
            shadow: true,
          },
          {
            id: "sh-ellipse",
            kind: "shape",
            shapeKind: "ellipse",
            xmlId: null,
            sourceElementIndex: null,
            dirty: true,
            styleDirty: true,
            x: 7500000,
            y: 1000000,
            w: 1800000,
            h: 1800000,
            rot: 15,
            fillColor: "#E11D48",
            fillOpacity: 90,
            border: null,
            cornerRadius: 0,
            shadow: false,
          },
          {
            id: "sh-line",
            kind: "shape",
            shapeKind: "line",
            xmlId: null,
            sourceElementIndex: null,
            dirty: true,
            styleDirty: true,
            x: 1000000,
            y: 4400000,
            w: 8000000,
            h: 200000,
            rot: 0,
            fillColor: null,
            fillOpacity: 100,
            border: { color: "#22D3EE", widthPt: 3, dash: "dot" },
            cornerRadius: 0,
            shadow: false,
          },
          {
            id: "txt-rich",
            kind: "text",
            xmlId: null,
            sourceElementIndex: null,
            dirty: true,
            textDirty: true,
            fillDirty: true,
            styleDirty: true,
            x: 1200000,
            y: 1400000,
            w: 5000000,
            h: 1400000,
            rot: 0,
            text: "Grace Alone",
            fontFamily: "Montserrat",
            fontSize: 36,
            bold: true,
            italic: false,
            underline: false,
            color: "#FFFFFF",
            align: "ctr",
            valign: "ctr",
            fillColor: "#0F172A",
            fillOpacity: 75,
            border: { color: "#FFFFFF", widthPt: 1, dash: "solid", opacity: 50 },
            cornerRadius: 8,
            shadow: true,
            allCaps: true,
            letterSpacing: 3,
            lineSpacing: 1.5,
          },
        ],
      },
      {
        uid: "s2",
        sourcePart: null,
        backgroundOverride: {
          kind: "image",
          dataUrl: PNG_1X1_DATA_URL,
          mimeExt: "png",
          overlayColor: "#000000",
          overlayOpacity: 45,
        },
        deletedXmlIds: [],
        elements: [],
      },
    ]);

    const outPath = path.join(tmpDir, "rich-elements.pptx");
    fs.writeFileSync(outPath, firstBytes);

    const readBack = readPptxDeck(outPath, resources);
    expect(readBack.slides).toHaveLength(2);
    expect(readBack.slides[0]?.model.background?.kind).toBe("linear");
    expect(readBack.slides[1]?.model.background?.kind).toBe("image");

    const loaded = loadEditablePptx(outPath, 1, 1, ooxmlDir);
    const s1 = loaded.slides[0]!;
    expect(s1.elements).toHaveLength(4);
    const rr = s1.elements[0]!;
    expect(rr.kind === "shape" && rr.shapeKind).toBe("roundRect");
    expect(rr.kind === "shape" && rr.fillOpacity).toBe(60);
    expect(rr.kind === "shape" && rr.cornerRadius).toBe(15);
    expect(rr.kind === "shape" && rr.border?.dash).toBe("dash");
    expect(rr.kind === "shape" && rr.shadow).toBe(true);

    const elEllipse = s1.elements[1]!;
    expect(elEllipse.kind === "shape" && elEllipse.shapeKind).toBe("ellipse");
    expect(elEllipse.rot).toBe(15);

    const elLine = s1.elements[2]!;
    expect(elLine.kind === "shape" && elLine.shapeKind).toBe("line");
    expect(elLine.kind === "shape" && elLine.border?.dash).toBe("dot");
    expect(elLine.kind === "shape" && elLine.border?.widthPt).toBe(3);

    const elTxt = s1.elements[3]!;
    expect(elTxt.kind === "text" && elTxt.allCaps).toBe(true);
    expect(elTxt.kind === "text" && elTxt.letterSpacing).toBe(3);
    expect(elTxt.kind === "text" && elTxt.lineSpacing).toBeCloseTo(1.5, 1);
    expect(elTxt.kind === "text" && elTxt.fillOpacity).toBe(75);

    // Background overlay shape on slide 2 should be hidden from editable foreground elements
    expect(loaded.slides[1]!.elements).toHaveLength(0);
    expect(loaded.slides[1]!.bgOverlayXmlId).toBeTruthy();

    // Reverse element Z-order and save with orderDirty = true
    const reversedBytes = applyEditsToPptxBuffer(firstBytes, [
      {
        uid: s1.uid,
        sourcePart: s1.sourcePart,
        backgroundOverride: { kind: "original" },
        deletedXmlIds: [],
        orderDirty: true,
        elements: [...s1.elements].reverse(),
      },
    ]);
    const reorderedPath = path.join(tmpDir, "reordered.pptx");
    fs.writeFileSync(reorderedPath, reversedBytes);
    const reloaded = loadEditablePptx(reorderedPath, 2, 2, ooxmlDir);
    expect(reloaded.slides[0]!.elements.map((e) => e.xmlId)).toEqual(
      [...s1.elements].reverse().map((e) => e.xmlId),
    );
  });
});
