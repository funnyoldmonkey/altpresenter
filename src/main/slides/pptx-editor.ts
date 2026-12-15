import fs from "node:fs";
import path from "node:path";
import { unzipSync, zipSync } from "fflate";
import type {
  DeckEditorImageExt,
  DeckEditorSlidePayload,
  EditableBorder,
  EditableDashStyle,
  EditableElement,
  EditableImageElement,
  EditableShapeElement,
  EditableShapeKind,
  EditableSlide,
  EditableSlideBackground,
  EditableTextElement,
} from "@shared/types/deck-editor";
import type {
  Fill,
  Line,
  ShapeElement,
  SlideElement,
  SlideModel,
} from "@shared/types/slide-model";
import { parseMsoShapes, type MsoShapeTable } from "./ppt/escher";
import { readPptModelDeck } from "./ppt/model-reader";
import { readBinaryPart } from "./ppt/parts";
import { readBinaryDeck, readBinaryPictures } from "./ppt-binary";
import { parsePresetDefinitions, type PresetTable } from "./pptx/geometry";
import { openPptx, relTarget, resolvePart } from "./pptx/package";
import { readPptxDeck, type PptxResources } from "./pptx/reader";
import { parseTableStyles, type TableStyleTable } from "./pptx/table-style";
import { attr, child, path as xmlPath, type XmlElement } from "./pptx/xml";

const DEFAULT_WIDTH_EMU = 12192000; // 16:9 widescreen (13.333 in)
const DEFAULT_HEIGHT_EMU = 6858000; // 7.5 in
const MASTER_UNIT_TO_EMU = 914400 / 576; // 1587.5

const REL_TYPE_SLIDE =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide";
const REL_TYPE_SLIDE_LAYOUT =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout";
const REL_TYPE_SLIDE_MASTER =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster";
const REL_TYPE_THEME =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme";
const REL_TYPE_OFFICE_DOC =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument";
const REL_TYPE_IMAGE =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";

const CT_SLIDE =
  "application/vnd.openxmlformats-officedocument.presentationml.slide+xml";
const CT_PRESENTATION =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml";
const CT_MASTER =
  "application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml";
const CT_LAYOUT =
  "application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml";
const CT_THEME = "application/vnd.openxmlformats-officedocument.theme+xml";

const MIME_BY_EXT: Record<DeckEditorImageExt, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

type LoadedResources = PptxResources & { msoShapes: MsoShapeTable };
const resourcesCache = new Map<string, LoadedResources>();

function loadResources(ooxmlDir: string): LoadedResources {
  let cached = resourcesCache.get(ooxmlDir);
  if (cached) return cached;
  const presets: PresetTable = parsePresetDefinitions(
    fs.readFileSync(path.join(ooxmlDir, "presetShapeDefinitions.xml"), "utf8"),
  );
  const tableStyles: TableStyleTable = parseTableStyles(
    fs.readFileSync(path.join(ooxmlDir, "tableStyles.xml"), "utf8"),
  );
  const msoShapes = parseMsoShapes(
    fs.readFileSync(path.join(ooxmlDir, "mso-shapes.json"), "utf8"),
  );
  cached = { presets, tableStyles, msoShapes, tagSlideIds: true };
  resourcesCache.set(ooxmlDir, cached);
  return cached;
}

// ---------------------------------------------------------------------------
// Low-level string / color / XML helpers
// ---------------------------------------------------------------------------

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Converts `#RGB`, `#RRGGBB`, `rgb(r,g,b)`, or `rgba(r,g,b,a)` to `#RRGGBB`. */
export function normalizeHex(color: string | null | undefined, fallback = "#FFFFFF"): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(trimmed);
  if (hexMatch) {
    const raw = hexMatch[1]!.toUpperCase();
    if (raw.length === 3) {
      return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`;
    }
    return `#${raw.slice(0, 6)}`;
  }
  const rgbMatch = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(trimmed);
  if (rgbMatch) {
    const toByte = (s: string) =>
      Math.max(0, Math.min(255, Math.round(Number(s))))
        .toString(16)
        .padStart(2, "0")
        .toUpperCase();
    return `#${toByte(rgbMatch[1]!)}${toByte(rgbMatch[2]!)}${toByte(rgbMatch[3]!)}`;
  }
  return fallback;
}

function hex6(color: string | null | undefined, fallback = "FFFFFF"): string {
  return normalizeHex(color, `#${fallback}`).slice(1);
}

/** Parses CSS `rgb(...)`, `rgba(...)`, or `#RRGGBB` into `#RRGGBB` + 0..100 opacity. */
export function parseCssColorOpacity(
  color: string | null | undefined,
  fallback = "#FFFFFF",
): { color: string; opacity: number } {
  if (!color) return { color: fallback, opacity: 100 };
  const rgbaMatch =
    /^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)$/i.exec(color.trim());
  const opacity = rgbaMatch
    ? Math.max(0, Math.min(100, Math.round(Number(rgbaMatch[1]) * 100)))
    : 100;
  return { color: normalizeHex(color, fallback), opacity };
}

function buildSrgbClrXml(color: string, opacity = 100): string {
  const clamped = Math.max(0, Math.min(100, Math.round(opacity)));
  if (clamped >= 100) {
    return `<a:srgbClr val="${hex6(color)}"/>`;
  }
  return `<a:srgbClr val="${hex6(color)}"><a:alpha val="${clamped * 1000}"/></a:srgbClr>`;
}

function buildLineXml(border: EditableBorder | null | undefined): string {
  if (!border || border.widthPt <= 0) {
    return `<a:ln><a:noFill/></a:ln>`;
  }
  const w = Math.max(6350, Math.round(border.widthPt * 12700));
  const prstDash =
    border.dash === "dash" ? "dash" : border.dash === "dot" ? "sysDot" : "solid";
  return (
    `<a:ln w="${w}" cap="flat">` +
    `<a:solidFill>${buildSrgbClrXml(border.color, border.opacity ?? 100)}</a:solidFill>` +
    `<a:prstDash val="${prstDash}"/>` +
    `</a:ln>`
  );
}

function buildGeomXml(shapeKind: EditableShapeKind, cornerRadius = 0): string {
  if (shapeKind === "ellipse") {
    return `<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>`;
  }
  if (shapeKind === "line") {
    return `<a:prstGeom prst="line"><a:avLst/></a:prstGeom>`;
  }
  const rad = Math.max(0, Math.min(50, Math.round(cornerRadius)));
  if (shapeKind === "roundRect" || rad > 0) {
    const val = Math.max(1000, rad * 1000);
    return `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${val}"/></a:avLst></a:prstGeom>`;
  }
  return `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`;
}

function buildEffectLstXml(shadow: boolean | undefined): string {
  if (!shadow) return `<a:effectLst/>`;
  return (
    `<a:effectLst>` +
    `<a:outerShdw blurRad="101600" dist="38100" dir="5400000" algn="tl" rotWithShape="0">` +
    `<a:srgbClr val="000000"><a:alpha val="38000"/></a:srgbClr>` +
    `</a:outerShdw>` +
    `</a:effectLst>`
  );
}

function localNameOf(tagName: string): string {
  const colon = tagName.indexOf(":");
  return colon >= 0 ? tagName.slice(colon + 1) : tagName;
}

function matchesTagName(actual: string, wanted: string): boolean {
  if (actual === wanted) return true;
  if (wanted.includes(":")) return localNameOf(actual) === localNameOf(wanted);
  return localNameOf(actual) === wanted;
}

export type XmlBlock = {
  tag: string;
  start: number;
  openEnd: number;
  end: number;
  selfClosing: boolean;
};

/** Skips quoted attributes inside a `<tag ...>` header and returns the index of `>` and whether it ends with `/>`. */
function scanTagEnd(xml: string, openStart: number): { gt: number; selfClosing: boolean; tagName: string } | null {
  let i = openStart + 1;
  const len = xml.length;
  while (i < len && !/[\s/>]/.test(xml[i]!)) i += 1;
  const tagName = xml.slice(openStart + 1, i);
  if (!tagName) return null;

  let quote: '"' | "'" | null = null;
  while (i < len) {
    const ch = xml[i]!;
    if (quote) {
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      i += 1;
      continue;
    }
    if (ch === ">") {
      const selfClosing = i > openStart && xml[i - 1] === "/";
      return { gt: i, selfClosing, tagName };
    }
    i += 1;
  }
  return null;
}

function skipSpecialToken(xml: string, ltIndex: number): number | null {
  if (xml.startsWith("<!--", ltIndex)) {
    const close = xml.indexOf("-->", ltIndex + 4);
    return close < 0 ? xml.length : close + 3;
  }
  if (xml.startsWith("<![CDATA[", ltIndex)) {
    const close = xml.indexOf("]]>", ltIndex + 9);
    return close < 0 ? xml.length : close + 3;
  }
  if (xml.startsWith("<?", ltIndex)) {
    const close = xml.indexOf("?>", ltIndex + 2);
    return close < 0 ? xml.length : close + 2;
  }
  if (xml.startsWith("<!", ltIndex)) {
    const close = xml.indexOf(">", ltIndex + 2);
    return close < 0 ? xml.length : close + 1;
  }
  return null;
}

/**
 * Depth-aware XML block finder (skips comments, CDATA, PIs, and quoted attribute values).
 */
export function findTagBlock(
  xml: string,
  tagName: string,
  searchFrom = 0,
  searchUntil = xml.length,
): XmlBlock | null {
  let i = searchFrom;
  while (i < searchUntil) {
    const lt = xml.indexOf("<", i);
    if (lt < 0 || lt >= searchUntil) return null;
    const skipped = skipSpecialToken(xml, lt);
    if (skipped !== null) {
      i = skipped;
      continue;
    }
    if (xml[lt + 1] === "/") {
      const closeGt = xml.indexOf(">", lt + 2);
      i = closeGt < 0 ? searchUntil : closeGt + 1;
      continue;
    }
    const open = scanTagEnd(xml, lt);
    if (!open) return null;
    if (!matchesTagName(open.tagName, tagName)) {
      i = open.gt + 1;
      continue;
    }
    if (open.selfClosing) {
      return { tag: open.tagName, start: lt, openEnd: open.gt + 1, end: open.gt + 1, selfClosing: true };
    }

    // Track depth for matching nested same-named elements
    let depth = 1;
    let cursor = open.gt + 1;
    while (cursor < searchUntil) {
      const nextLt = xml.indexOf("<", cursor);
      if (nextLt < 0 || nextLt >= searchUntil) return null;
      const spec = skipSpecialToken(xml, nextLt);
      if (spec !== null) {
        cursor = spec;
        continue;
      }
      if (xml[nextLt + 1] === "/") {
        const closeGt = xml.indexOf(">", nextLt + 2);
        if (closeGt < 0) return null;
        const closeName = xml.slice(nextLt + 2, closeGt).trim();
        if (matchesTagName(closeName, open.tagName)) {
          depth -= 1;
          if (depth === 0) {
            return {
              tag: open.tagName,
              start: lt,
              openEnd: open.gt + 1,
              end: closeGt + 1,
              selfClosing: false,
            };
          }
        }
        cursor = closeGt + 1;
        continue;
      }
      const nested = scanTagEnd(xml, nextLt);
      if (!nested) return null;
      if (!nested.selfClosing && matchesTagName(nested.tagName, open.tagName)) {
        depth += 1;
      }
      cursor = nested.gt + 1;
    }
    return null;
  }
  return null;
}

export type DirectChildElement = XmlBlock & { xmlId: string | null };

/**
 * Lists direct child elements of a parent block (such as `<p:spTree>`), plus each shape's `cNvPr/@id`.
 */
export function findDirectChildBlocks(xml: string, parent: XmlBlock): DirectChildElement[] {
  if (parent.selfClosing) return [];
  const results: DirectChildElement[] = [];
  let cursor = parent.openEnd;
  const limit = xml.lastIndexOf("<", parent.end - 1);

  while (cursor < limit) {
    const lt = xml.indexOf("<", cursor);
    if (lt < 0 || lt >= limit) break;
    const spec = skipSpecialToken(xml, lt);
    if (spec !== null) {
      cursor = spec;
      continue;
    }
    if (xml[lt + 1] === "/") {
      const gt = xml.indexOf(">", lt + 2);
      cursor = gt < 0 ? limit : gt + 1;
      continue;
    }
    const open = scanTagEnd(xml, lt);
    if (!open) break;

    let end = open.gt + 1;
    if (!open.selfClosing) {
      let depth = 1;
      let scan = open.gt + 1;
      while (scan < limit) {
        const nLt = xml.indexOf("<", scan);
        if (nLt < 0 || nLt >= limit) {
          scan = limit;
          break;
        }
        const nSpec = skipSpecialToken(xml, nLt);
        if (nSpec !== null) {
          scan = nSpec;
          continue;
        }
        if (xml[nLt + 1] === "/") {
          const nGt = xml.indexOf(">", nLt + 2);
          if (nGt < 0) {
            scan = limit;
            break;
          }
          const closeName = xml.slice(nLt + 2, nGt).trim();
          if (matchesTagName(closeName, open.tagName)) {
            depth -= 1;
            if (depth === 0) {
              end = nGt + 1;
              break;
            }
          }
          scan = nGt + 1;
          continue;
        }
        const nested = scanTagEnd(xml, nLt);
        if (!nested) {
          scan = limit;
          break;
        }
        if (!nested.selfClosing && matchesTagName(nested.tagName, open.tagName)) {
          depth += 1;
        }
        scan = nested.gt + 1;
      }
    }

    const fragment = xml.slice(lt, end);
    const idMatch = /<[^>\s/]*:?cNvPr\b[^>]*\bid=["'](\d+)["']/i.exec(fragment);
    results.push({
      tag: open.tagName,
      start: lt,
      openEnd: open.gt + 1,
      end,
      selfClosing: open.selfClosing,
      xmlId: idMatch ? idMatch[1]! : null,
    });
    cursor = end;
  }

  return results;
}

function replaceBlock(xml: string, block: XmlBlock, replacement: string): string {
  return xml.slice(0, block.start) + replacement + xml.slice(block.end);
}

function ensureNonSelfClosing(xml: string, block: XmlBlock): string {
  if (!block.selfClosing) return xml;
  const openInner = xml.slice(block.start, block.end - 2);
  return xml.slice(0, block.start) + `${openInner}></${block.tag}>` + xml.slice(block.end);
}

/** Updates `<a:xfrm>` inside `<p:spPr>` (creating `<p:spPr>` or `<a:xfrm>` if absent). */
function patchXfrmInsideSpPr(
  shapeOrPicXml: string,
  x: number,
  y: number,
  w: number,
  h: number,
  rot: number,
): string {
  let out = shapeOrPicXml;
  let spPr = findTagBlock(out, "p:spPr");
  const rotRaw = Math.round(rot * 60000);
  const rotAttr = rotRaw !== 0 ? ` rot="${rotRaw}"` : "";
  const xfrmXml = `<a:xfrm${rotAttr}><a:off x="${Math.round(x)}" y="${Math.round(y)}"/><a:ext cx="${Math.max(1, Math.round(w))}" cy="${Math.max(1, Math.round(h))}"/></a:xfrm>`;

  if (!spPr) {
    const closeIdx = out.lastIndexOf("</");
    if (closeIdx < 0) return out;
    return out.slice(0, closeIdx) + `<p:spPr>${xfrmXml}</p:spPr>` + out.slice(closeIdx);
  }
  if (spPr.selfClosing) {
    out = ensureNonSelfClosing(out, spPr);
    spPr = findTagBlock(out, "p:spPr")!;
  }
  const xfrm = findTagBlock(out, "a:xfrm", spPr.openEnd, spPr.end);
  if (xfrm) {
    // Preserve flipH/flipV attributes if present on the original shape
    const origOpen = out.slice(xfrm.start, xfrm.openEnd);
    const flipH = /\bflipH=["']([^"']+)["']/.exec(origOpen)?.[1];
    const flipV = /\bflipV=["']([^"']+)["']/.exec(origOpen)?.[1];
    const extra = `${flipH ? ` flipH="${flipH}"` : ""}${flipV ? ` flipV="${flipV}"` : ""}`;
    const nextXfrm = `<a:xfrm${rotAttr}${extra}><a:off x="${Math.round(x)}" y="${Math.round(y)}"/><a:ext cx="${Math.max(1, Math.round(w))}" cy="${Math.max(1, Math.round(h))}"/></a:xfrm>`;
    return replaceBlock(out, xfrm, nextXfrm);
  }
  return out.slice(0, spPr.openEnd) + xfrmXml + out.slice(spPr.openEnd);
}

function patchFillInsideSpPr(
  shapeXml: string,
  fillColor: string | null,
  fillOpacity = 100,
): string {
  let out = shapeXml;
  const spPr = findTagBlock(out, "p:spPr");
  if (!spPr) return out;
  const children = findDirectChildBlocks(out, spPr);
  const fillTags = new Set(["noFill", "solidFill", "gradFill", "blipFill", "pattFill", "grpFill"]);
  const toRemove = children.filter((c) => fillTags.has(localNameOf(c.tag)));
  for (let i = toRemove.length - 1; i >= 0; i -= 1) {
    out = replaceBlock(out, toRemove[i]!, "");
  }

  const spPrAfter = findTagBlock(out, "p:spPr")!;
  const afterChildren = findDirectChildBlocks(out, spPrAfter);
  const anchor =
    afterChildren.find((c) => {
      const ln = localNameOf(c.tag);
      return ln === "prstGeom" || ln === "custGeom";
    }) ?? afterChildren.find((c) => localNameOf(c.tag) === "xfrm");
  const fillXml =
    fillColor === null
      ? `<a:noFill/>`
      : `<a:solidFill>${buildSrgbClrXml(fillColor, fillOpacity)}</a:solidFill>`;
  const insertAt = anchor ? anchor.end : spPrAfter.openEnd;
  return out.slice(0, insertAt) + fillXml + out.slice(insertAt);
}

function patchGeomInsideSpPr(
  shapeXml: string,
  shapeKind: EditableShapeKind,
  cornerRadius = 0,
): string {
  let out = shapeXml;
  const spPr = findTagBlock(out, "p:spPr");
  if (!spPr) return out;
  if (spPr.selfClosing) {
    out = ensureNonSelfClosing(out, spPr);
  }
  const spPrNow = findTagBlock(out, "p:spPr")!;
  const children = findDirectChildBlocks(out, spPrNow);
  const toRemove = children.filter((c) => {
    const ln = localNameOf(c.tag);
    return ln === "prstGeom" || ln === "custGeom";
  });
  for (let i = toRemove.length - 1; i >= 0; i -= 1) {
    out = replaceBlock(out, toRemove[i]!, "");
  }
  const spPrAfter = findTagBlock(out, "p:spPr")!;
  const afterChildren = findDirectChildBlocks(out, spPrAfter);
  const xfrm = afterChildren.find((c) => localNameOf(c.tag) === "xfrm");
  const insertAt = xfrm ? xfrm.end : spPrAfter.openEnd;
  return out.slice(0, insertAt) + buildGeomXml(shapeKind, cornerRadius) + out.slice(insertAt);
}

function patchLineInsideSpPr(
  shapeXml: string,
  border: EditableBorder | null | undefined,
): string {
  let out = shapeXml;
  const spPr = findTagBlock(out, "p:spPr");
  if (!spPr) return out;
  if (spPr.selfClosing) {
    out = ensureNonSelfClosing(out, spPr);
  }
  const spPrNow = findTagBlock(out, "p:spPr")!;
  const children = findDirectChildBlocks(out, spPrNow);
  const toRemove = children.filter((c) => localNameOf(c.tag) === "ln");
  for (let i = toRemove.length - 1; i >= 0; i -= 1) {
    out = replaceBlock(out, toRemove[i]!, "");
  }
  const spPrAfter = findTagBlock(out, "p:spPr")!;
  const afterChildren = findDirectChildBlocks(out, spPrAfter);
  const anchorTags = new Set([
    "noFill",
    "solidFill",
    "gradFill",
    "blipFill",
    "pattFill",
    "grpFill",
    "prstGeom",
    "custGeom",
    "xfrm",
  ]);
  const anchor = [...afterChildren].reverse().find((c) => anchorTags.has(localNameOf(c.tag)));
  const insertAt = anchor ? anchor.end : spPrAfter.openEnd;
  return out.slice(0, insertAt) + buildLineXml(border) + out.slice(insertAt);
}

function patchEffectsInsideSpPr(shapeXml: string, shadow: boolean | undefined): string {
  let out = shapeXml;
  const spPr = findTagBlock(out, "p:spPr");
  if (!spPr) return out;
  if (spPr.selfClosing) {
    out = ensureNonSelfClosing(out, spPr);
  }
  const spPrNow = findTagBlock(out, "p:spPr")!;
  const children = findDirectChildBlocks(out, spPrNow);
  const toRemove = children.filter((c) => {
    const ln = localNameOf(c.tag);
    return ln === "effectLst" || ln === "effectDag";
  });
  for (let i = toRemove.length - 1; i >= 0; i -= 1) {
    out = replaceBlock(out, toRemove[i]!, "");
  }
  const spPrAfter = findTagBlock(out, "p:spPr")!;
  const closeIdx = out.lastIndexOf("</", spPrAfter.end - 1);
  if (closeIdx < spPrAfter.openEnd) return out;
  return out.slice(0, closeIdx) + buildEffectLstXml(shadow) + out.slice(closeIdx);
}

function buildTxBodyXml(el: EditableTextElement, existingBodyOpen?: string | null): string {
  const font = escapeXml(el.fontFamily || "Arial");
  const sz = Math.max(600, Math.round(el.fontSize * 100));
  const color = hex6(el.color, "FFFFFF");
  const b = el.bold ? "1" : "0";
  const i = el.italic ? "1" : "0";
  const u = el.underline ? "sng" : "none";
  const capAttr = el.allCaps ? ` cap="all"` : "";
  const spcAttr =
    el.letterSpacing !== undefined && el.letterSpacing !== 0
      ? ` spc="${Math.round(el.letterSpacing * 100)}"`
      : "";
  const rPrAttrs = `lang="en-US" sz="${sz}" b="${b}" i="${i}" u="${u}"${capAttr}${spcAttr} dirty="0"`;
  const rPrInner = `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="${font}"/><a:ea typeface="${font}"/><a:cs typeface="${font}"/>`;

  let bodyPr = `<a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720" anchor="${el.valign}"/>`;
  if (existingBodyOpen) {
    // Keep anchor aligned with edited valign while preserving insets/wrap if present
    const stripped = existingBodyOpen
      .replace(/\s+anchor=["'][^"']*["']/g, "")
      .replace(/\/?>$/, "");
    const selfClosed = existingBodyOpen.endsWith("/>");
    bodyPr = `${stripped} anchor="${el.valign}"${selfClosed ? "/>" : ">"}`;
    if (!selfClosed) bodyPr += `</a:bodyPr>`;
  }

  const lnSpcXml =
    el.lineSpacing !== undefined && Math.abs(el.lineSpacing - 1.2) > 0.005
      ? `<a:lnSpc><a:spcPct val="${Math.max(50000, Math.round((el.lineSpacing / 1.2) * 100000))}"/></a:lnSpc>`
      : "";

  const lines = el.text.split(/\r?\n/);
  const paragraphs = lines
    .map((line) => {
      const pPr = lnSpcXml
        ? `<a:pPr algn="${el.align}">${lnSpcXml}</a:pPr>`
        : `<a:pPr algn="${el.align}"/>`;
      if (line.length === 0) {
        return `<a:p>${pPr}<a:endParaRPr ${rPrAttrs}>${rPrInner}</a:endParaRPr></a:p>`;
      }
      return `<a:p>${pPr}<a:r><a:rPr ${rPrAttrs}>${rPrInner}</a:rPr><a:t xml:space="preserve">${escapeXml(line)}</a:t></a:r><a:endParaRPr ${rPrAttrs}>${rPrInner}</a:endParaRPr></a:p>`;
    })
    .join("");

  return `<p:txBody>${bodyPr}<a:lstStyle/>${paragraphs}</p:txBody>`;
}

export function patchShapeXml(rawShapeXml: string, el: EditableTextElement): string {
  let out = patchXfrmInsideSpPr(rawShapeXml, el.x, el.y, el.w, el.h, el.rot);
  if (el.fillDirty || el.styleDirty) {
    out = patchFillInsideSpPr(out, el.fillColor, el.fillOpacity ?? 100);
  }
  if (el.styleDirty) {
    out = patchGeomInsideSpPr(out, (el.cornerRadius ?? 0) > 0 ? "roundRect" : "rect", el.cornerRadius ?? 0);
    out = patchLineInsideSpPr(out, el.border ?? null);
    out = patchEffectsInsideSpPr(out, el.shadow);
  }
  if (el.textDirty) {
    const existingTxBody = findTagBlock(out, "p:txBody");
    let existingBodyPrTag: string | null = null;
    if (existingTxBody && !existingTxBody.selfClosing) {
      const bodyPrBlock = findTagBlock(out, "a:bodyPr", existingTxBody.openEnd, existingTxBody.end);
      if (bodyPrBlock) {
        existingBodyPrTag = out.slice(bodyPrBlock.start, bodyPrBlock.openEnd);
      }
    }
    const nextTxBody = buildTxBodyXml(el, existingBodyPrTag);
    if (existingTxBody) {
      out = replaceBlock(out, existingTxBody, nextTxBody);
    } else {
      const closeIdx = out.lastIndexOf("</");
      if (closeIdx >= 0) out = out.slice(0, closeIdx) + nextTxBody + out.slice(closeIdx);
    }
  }
  return out;
}

export function patchShapeElementXml(rawShapeXml: string, el: EditableShapeElement): string {
  const isLine = el.shapeKind === "line";
  const xfrmY = isLine ? Math.round(el.y + el.h / 2) : el.y;
  const xfrmH = isLine ? 0 : el.h;
  let out = patchXfrmInsideSpPr(rawShapeXml, el.x, xfrmY, el.w, xfrmH, el.rot);
  if (el.styleDirty || el.dirty) {
    out = patchGeomInsideSpPr(out, el.shapeKind, el.cornerRadius);
    out = patchFillInsideSpPr(out, isLine ? null : el.fillColor, el.fillOpacity);
    out = patchLineInsideSpPr(out, el.border);
    out = patchEffectsInsideSpPr(out, el.shadow);
  }
  return out;
}

function patchBlipAlpha(picXml: string, opacity: number | undefined): string {
  const blip = findTagBlock(picXml, "a:blip");
  if (!blip) return picXml;
  let out = picXml;
  const clamped = Math.max(0, Math.min(100, Math.round(opacity ?? 100)));
  if (blip.selfClosing) {
    if (clamped >= 100) return out;
    out = ensureNonSelfClosing(out, blip);
  }
  const blipNow = findTagBlock(out, "a:blip")!;
  const children = findDirectChildBlocks(out, blipNow);
  const toRemove = children.filter((c) => localNameOf(c.tag) === "alphaModFix");
  for (let i = toRemove.length - 1; i >= 0; i -= 1) {
    out = replaceBlock(out, toRemove[i]!, "");
  }
  if (clamped >= 100) return out;
  const blipAfter = findTagBlock(out, "a:blip")!;
  return (
    out.slice(0, blipAfter.openEnd) +
    `<a:alphaModFix amt="${clamped * 1000}"/>` +
    out.slice(blipAfter.openEnd)
  );
}

export function patchPictureXml(rawPicXml: string, el: EditableImageElement): string {
  let out = patchXfrmInsideSpPr(rawPicXml, el.x, el.y, el.w, el.h, el.rot);
  if (el.styleDirty) {
    out = patchBlipAlpha(out, el.opacity);
    out = patchGeomInsideSpPr(out, (el.cornerRadius ?? 0) > 0 ? "roundRect" : "rect", el.cornerRadius ?? 0);
    out = patchLineInsideSpPr(out, el.border ?? null);
    out = patchEffectsInsideSpPr(out, el.shadow);
  }
  return out;
}

export function buildNewTextBoxXml(xmlId: number, el: EditableTextElement): string {
  const rotRaw = Math.round(el.rot * 60000);
  const rotAttr = rotRaw !== 0 ? ` rot="${rotRaw}"` : "";
  const fillXml =
    el.fillColor !== null
      ? `<a:solidFill>${buildSrgbClrXml(el.fillColor, el.fillOpacity ?? 100)}</a:solidFill>`
      : `<a:noFill/>`;
  const geomXml = buildGeomXml((el.cornerRadius ?? 0) > 0 ? "roundRect" : "rect", el.cornerRadius ?? 0);
  const lineXml = buildLineXml(el.border ?? null);
  const effXml = buildEffectLstXml(el.shadow);
  return (
    `<p:sp>` +
    `<p:nvSpPr><p:cNvPr id="${xmlId}" name="TextBox ${xmlId}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm${rotAttr}><a:off x="${Math.round(el.x)}" y="${Math.round(el.y)}"/><a:ext cx="${Math.max(1, Math.round(el.w))}" cy="${Math.max(1, Math.round(el.h))}"/></a:xfrm>` +
    `${geomXml}${fillXml}${lineXml}${effXml}</p:spPr>` +
    buildTxBodyXml(el) +
    `</p:sp>`
  );
}

export function buildNewShapeXml(xmlId: number, el: EditableShapeElement): string {
  const isLine = el.shapeKind === "line";
  const xfrmY = isLine ? Math.round(el.y + el.h / 2) : Math.round(el.y);
  const xfrmH = isLine ? 0 : Math.max(1, Math.round(el.h));
  const rotRaw = Math.round(el.rot * 60000);
  const rotAttr = rotRaw !== 0 ? ` rot="${rotRaw}"` : "";
  const geomXml = buildGeomXml(el.shapeKind, el.cornerRadius);
  const fillXml =
    isLine || el.fillColor === null
      ? `<a:noFill/>`
      : `<a:solidFill>${buildSrgbClrXml(el.fillColor, el.fillOpacity)}</a:solidFill>`;
  const lineXml = buildLineXml(el.border);
  const effXml = buildEffectLstXml(el.shadow);
  const name = isLine ? `Line ${xmlId}` : `Shape ${xmlId}`;
  return (
    `<p:sp>` +
    `<p:nvSpPr><p:cNvPr id="${xmlId}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm${rotAttr}><a:off x="${Math.round(el.x)}" y="${xfrmY}"/><a:ext cx="${Math.max(1, Math.round(el.w))}" cy="${xfrmH}"/></a:xfrm>` +
    `${geomXml}${fillXml}${lineXml}${effXml}</p:spPr>` +
    `</p:sp>`
  );
}

export function buildNewPictureXml(xmlId: number, rId: string, el: EditableImageElement): string {
  const rotRaw = Math.round(el.rot * 60000);
  const rotAttr = rotRaw !== 0 ? ` rot="${rotRaw}"` : "";
  const clampedOpacity = Math.max(0, Math.min(100, Math.round(el.opacity ?? 100)));
  const blipXml =
    clampedOpacity < 100
      ? `<a:blip r:embed="${rId}"><a:alphaModFix amt="${clampedOpacity * 1000}"/></a:blip>`
      : `<a:blip r:embed="${rId}"/>`;
  const geomXml = buildGeomXml((el.cornerRadius ?? 0) > 0 ? "roundRect" : "rect", el.cornerRadius ?? 0);
  const lineXml = buildLineXml(el.border ?? null);
  const effXml = buildEffectLstXml(el.shadow);
  return (
    `<p:pic>` +
    `<p:nvPicPr><p:cNvPr id="${xmlId}" name="Picture ${xmlId}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
    `<p:blipFill>${blipXml}<a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
    `<p:spPr><a:xfrm${rotAttr}><a:off x="${Math.round(el.x)}" y="${Math.round(el.y)}"/><a:ext cx="${Math.max(1, Math.round(el.w))}" cy="${Math.max(1, Math.round(el.h))}"/></a:xfrm>` +
    `${geomXml}${lineXml}${effXml}</p:spPr>` +
    `</p:pic>`
  );
}

function stripAltBgOverlay(slideXml: string): string {
  const spTree = findTagBlock(slideXml, "p:spTree");
  if (!spTree || spTree.selfClosing) return slideXml;
  const children = findDirectChildBlocks(slideXml, spTree);
  const toRemove = children.filter((c) => {
    if (localNameOf(c.tag) !== "sp") return false;
    return /\bname=["']AltBgOverlay["']/i.test(slideXml.slice(c.start, c.end));
  });
  let out = slideXml;
  for (let i = toRemove.length - 1; i >= 0; i -= 1) {
    out = replaceBlock(out, toRemove[i]!, "");
  }
  return out;
}

export function patchSlideBackgroundXml(
  slideXml: string,
  bg: EditableSlideBackground,
  bgRId: string | null,
  slideSize?: { w: number; h: number },
): string {
  if (bg.kind === "original") return slideXml;
  let out = stripAltBgOverlay(slideXml);
  const cSld = findTagBlock(out, "p:cSld");
  if (!cSld) return out;

  const ang60k =
    bg.kind === "gradient" ? Math.round((((bg.angle % 360) + 360) % 360) * 60000) : 0;

  const bgXml =
    bg.kind === "solid"
      ? `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${hex6(bg.color, "0F172A")}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`
      : bg.kind === "gradient"
        ? `<p:bg><p:bgPr><a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="${hex6(bg.color1, "0F172A")}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${hex6(bg.color2, "1E3A8A")}"/></a:gs></a:gsLst><a:lin ang="${ang60k}" scaled="1"/></a:gradFill><a:effectLst/></p:bgPr></p:bg>`
        : bgRId
          ? `<p:bg><p:bgPr><a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="${bgRId}"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:effectLst/></p:bgPr></p:bg>`
          : null;
  if (!bgXml) return out;

  const existingBg = findTagBlock(out, "p:bg", cSld.openEnd, cSld.end);
  if (existingBg) {
    out = replaceBlock(out, existingBg, bgXml);
  } else {
    out = out.slice(0, cSld.openEnd) + bgXml + out.slice(cSld.openEnd);
  }

  // Optional background image tint overlay at the bottom of spTree
  if (bg.kind === "image" && bg.overlayColor && (bg.overlayOpacity ?? 0) > 0) {
    const spTree = findTagBlock(out, "p:spTree");
    if (spTree && !spTree.selfClosing) {
      let maxShapeId = 1;
      for (const m of out.slice(spTree.start, spTree.end).matchAll(/<[^>\s/]*:?cNvPr\b[^>]*\bid=["'](\d+)["']/g)) {
        maxShapeId = Math.max(maxShapeId, Number(m[1]));
      }
      const w = Math.max(1, Math.round(slideSize?.w ?? DEFAULT_WIDTH_EMU));
      const h = Math.max(1, Math.round(slideSize?.h ?? DEFAULT_HEIGHT_EMU));
      const overlayXml =
        `<p:sp>` +
        `<p:nvSpPr><p:cNvPr id="${maxShapeId + 1}" name="AltBgOverlay"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
        `<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>` +
        `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` +
        `<a:solidFill>${buildSrgbClrXml(bg.overlayColor, bg.overlayOpacity)}</a:solidFill><a:ln><a:noFill/></a:ln></p:spPr>` +
        `</p:sp>`;
      const spTreeKids = findDirectChildBlocks(out, spTree);
      const grpSpPr = spTreeKids.find((c) => localNameOf(c.tag) === "grpSpPr");
      const insertAt = grpSpPr ? grpSpPr.end : spTree.openEnd;
      out = out.slice(0, insertAt) + overlayXml + out.slice(insertAt);
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// Package / Relationship / Content-Types XML helpers
// ---------------------------------------------------------------------------

function addRelationship(
  relsXml: string,
  typeUri: string,
  target: string,
): { xml: string; rId: string } {
  let maxId = 0;
  for (const m of relsXml.matchAll(/\bId=["']rId(\d+)["']/g)) {
    maxId = Math.max(maxId, Number(m[1]));
  }
  const rId = `rId${maxId + 1}`;
  const tag = `<Relationship Id="${rId}" Type="${escapeXml(typeUri)}" Target="${escapeXml(target)}"/>`;
  const closeIdx = relsXml.lastIndexOf("</");
  if (closeIdx < 0) {
    return {
      rId,
      xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tag}</Relationships>`,
    };
  }
  return { rId, xml: relsXml.slice(0, closeIdx) + tag + relsXml.slice(closeIdx) };
}

function removeRelationshipsByTarget(relsXml: string, targetMatches: (target: string) => boolean): string {
  return relsXml.replace(/<Relationship\b[^>]*\/?>/g, (tag) => {
    const t = /\bTarget=["']([^"']+)["']/.exec(tag)?.[1];
    if (t !== undefined && targetMatches(t)) return "";
    return tag;
  });
}

function ensureContentTypeDefault(ctXml: string, ext: string, contentType: string): string {
  const escapedExt = ext.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const has = new RegExp(`<Default\\b[^>]*\\bExtension=["']${escapedExt}["']`, "i").test(ctXml);
  if (has) return ctXml;
  const closeIdx = ctXml.lastIndexOf("</");
  if (closeIdx < 0) return ctXml;
  return (
    ctXml.slice(0, closeIdx) +
    `<Default Extension="${escapeXml(ext)}" ContentType="${escapeXml(contentType)}"/>` +
    ctXml.slice(closeIdx)
  );
}

function ensureContentTypeOverride(ctXml: string, partName: string, contentType: string): string {
  const normalized = partName.startsWith("/") ? partName : `/${partName}`;
  const escaped = normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp(`<Override\\b[^>]*\\bPartName=["']${escaped}["']`, "i").test(ctXml)) {
    return ctXml;
  }
  const closeIdx = ctXml.lastIndexOf("</");
  if (closeIdx < 0) return ctXml;
  return (
    ctXml.slice(0, closeIdx) +
    `<Override PartName="${escapeXml(normalized)}" ContentType="${escapeXml(contentType)}"/>` +
    ctXml.slice(closeIdx)
  );
}

function removeContentTypeOverride(ctXml: string, partName: string): string {
  const normalized = partName.startsWith("/") ? partName : `/${partName}`;
  const escaped = normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return ctXml.replace(
    new RegExp(`<Override\\b[^>]*\\bPartName=["']${escaped}["'][^>]*/?>`, "gi"),
    "",
  );
}

function decodeDataUrl(dataUrl: string): { ext: DeckEditorImageExt; bytes: Uint8Array } | null {
  const m = /^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i.exec(dataUrl.trim());
  if (!m) return null;
  const rawExt = m[1]!.toLowerCase();
  const ext: DeckEditorImageExt =
    rawExt === "jpeg" || rawExt === "jpg"
      ? "jpg"
      : rawExt === "webp"
        ? "webp"
        : rawExt === "gif"
          ? "gif"
          : "png";
  const buf = Buffer.from(m[2]!, "base64");
  return { ext, bytes: new Uint8Array(buf) };
}

function relsPathFor(partPath: string): string {
  const dir = path.posix.dirname(partPath);
  const base = path.posix.basename(partPath);
  return dir === "." ? `_rels/${base}.rels` : `${dir}/_rels/${base}.rels`;
}

// ---------------------------------------------------------------------------
// Blank .pptx generator
// ---------------------------------------------------------------------------

function blankSlideXml(): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
    `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
    `<p:cSld><p:spTree>` +
    `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
    `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
    `</p:spTree></p:cSld>` +
    `<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>` +
    `</p:sld>`
  );
}

function minimalThemeXml(): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="AltPresenter">` +
    `<a:themeElements>` +
    `<a:clrScheme name="AltPresenter">` +
    `<a:dk1><a:srgbClr val="000000"/></a:dk1>` +
    `<a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>` +
    `<a:dk2><a:srgbClr val="1F2937"/></a:dk2>` +
    `<a:lt2><a:srgbClr val="E5E7EB"/></a:lt2>` +
    `<a:accent1><a:srgbClr val="3B82F6"/></a:accent1>` +
    `<a:accent2><a:srgbClr val="10B981"/></a:accent2>` +
    `<a:accent3><a:srgbClr val="F59E0B"/></a:accent3>` +
    `<a:accent4><a:srgbClr val="EF4444"/></a:accent4>` +
    `<a:accent5><a:srgbClr val="8B5CF6"/></a:accent5>` +
    `<a:accent6><a:srgbClr val="EC4899"/></a:accent6>` +
    `<a:hlink><a:srgbClr val="3B82F6"/></a:hlink>` +
    `<a:folHlink><a:srgbClr val="6366F1"/></a:folHlink>` +
    `</a:clrScheme>` +
    `<a:fontScheme name="AltPresenter">` +
    `<a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>` +
    `<a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>` +
    `</a:fontScheme>` +
    `<a:fmtScheme name="AltPresenter">` +
    `<a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>` +
    `<a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>` +
    `<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>` +
    `<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>` +
    `</a:fmtScheme>` +
    `</a:themeElements></a:theme>`
  );
}

/** Creates a minimal valid widescreen OOXML `.pptx` buffer with one blank slide. */
export function buildBlankPptxBuffer(
  width = DEFAULT_WIDTH_EMU,
  height = DEFAULT_HEIGHT_EMU,
): Uint8Array {
  const enc = (s: string) => new TextEncoder().encode(s);
  const cx = Math.max(914400, Math.round(width));
  const cy = Math.max(914400, Math.round(height));

  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": enc(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/ppt/presentation.xml" ContentType="${CT_PRESENTATION}"/>` +
        `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${CT_MASTER}"/>` +
        `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${CT_LAYOUT}"/>` +
        `<Override PartName="/ppt/theme/theme1.xml" ContentType="${CT_THEME}"/>` +
        `<Override PartName="/ppt/slides/slide1.xml" ContentType="${CT_SLIDE}"/>` +
        `</Types>`,
    ),
    "_rels/.rels": enc(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${REL_TYPE_OFFICE_DOC}" Target="ppt/presentation.xml"/>` +
        `</Relationships>`,
    ),
    "ppt/presentation.xml": enc(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
        `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
        `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
        `<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
        `<p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst>` +
        `<p:sldSz cx="${cx}" cy="${cy}"/>` +
        `<p:notesSz cx="6858000" cy="9144000"/>` +
        `</p:presentation>`,
    ),
    "ppt/_rels/presentation.xml.rels": enc(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${REL_TYPE_SLIDE_MASTER}" Target="slideMasters/slideMaster1.xml"/>` +
        `<Relationship Id="rId2" Type="${REL_TYPE_SLIDE}" Target="slides/slide1.xml"/>` +
        `</Relationships>`,
    ),
    "ppt/theme/theme1.xml": enc(minimalThemeXml()),
    "ppt/slideMasters/slideMaster1.xml": enc(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
        `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
        `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
        `<p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` +
        `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
        `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>` +
        `<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>` +
        `<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>` +
        `</p:sldMaster>`,
    ),
    "ppt/slideMasters/_rels/slideMaster1.xml.rels": enc(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${REL_TYPE_SLIDE_LAYOUT}" Target="../slideLayouts/slideLayout1.xml"/>` +
        `<Relationship Id="rId2" Type="${REL_TYPE_THEME}" Target="../theme/theme1.xml"/>` +
        `</Relationships>`,
    ),
    "ppt/slideLayouts/slideLayout1.xml": enc(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
        `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
        `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">` +
        `<p:cSld name="Blank"><p:spTree>` +
        `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
        `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
        `</p:spTree></p:cSld>` +
        `<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>` +
        `</p:sldLayout>`,
    ),
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels": enc(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${REL_TYPE_SLIDE_MASTER}" Target="../slideMasters/slideMaster1.xml"/>` +
        `</Relationships>`,
    ),
    "ppt/slides/slide1.xml": enc(blankSlideXml()),
    "ppt/slides/_rels/slide1.xml.rels": enc(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${REL_TYPE_SLIDE_LAYOUT}" Target="../slideLayouts/slideLayout1.xml"/>` +
        `</Relationships>`,
    ),
  };

  return zipSync(files, { level: 6 });
}

// ---------------------------------------------------------------------------
// Surgical save pipeline
// ---------------------------------------------------------------------------

function resolvePresentationPart(files: Record<string, Uint8Array>): string {
  const rootRelsBytes = files["_rels/.rels"];
  if (rootRelsBytes) {
    const rootRels = Buffer.from(rootRelsBytes).toString("utf8");
    const m = /<Relationship\b[^>]*Type=["'][^"']*\/officeDocument["'][^>]*Target=["']([^"']+)["']/i.exec(rootRels) ??
      /<Relationship\b[^>]*Target=["']([^"']+)["'][^>]*Type=["'][^"']*\/officeDocument["']/i.exec(rootRels);
    if (m) return resolvePart("", m[1]!);
  }
  return "ppt/presentation.xml";
}

function findBlankLayoutRelTarget(files: Record<string, Uint8Array>, presPart: string, presRelsXml: string): string {
  // Prefer an existing slide layout typed "blank", else the first layout in the package
  const layouts = Object.keys(files).filter((k) => /^ppt\/slideLayouts\/slideLayout\d+\.xml$/i.test(k));
  for (const layoutPart of layouts) {
    const text = Buffer.from(files[layoutPart]!).toString("utf8");
    if (/\btype=["']blank["']/i.test(text)) {
      return `../slideLayouts/${path.posix.basename(layoutPart)}`;
    }
  }
  // Fall back to the first existing slide's layout relationship
  const presDir = path.posix.dirname(presPart);
  for (const m of presRelsXml.matchAll(/<Relationship\b[^>]*Target=["']([^"']+)["']/g)) {
    const target = resolvePart(presDir, m[1]!);
    const sRelsBytes = files[relsPathFor(target)];
    if (!sRelsBytes) continue;
    const sRels = Buffer.from(sRelsBytes).toString("utf8");
    const lm = /<Relationship\b[^>]*Type=["'][^"']*\/slideLayout["'][^>]*Target=["']([^"']+)["']/i.exec(sRels) ??
      /<Relationship\b[^>]*Target=["']([^"']+)["'][^>]*Type=["'][^"']*\/slideLayout["']/i.exec(sRels);
    if (lm) return lm[1]!;
  }
  if (layouts[0]) return `../slideLayouts/${path.posix.basename(layouts[0])}`;
  return "../slideLayouts/slideLayout1.xml";
}

/**
 * Applies slide additions, deletions, duplications, reorders, element edits, and background
 * overrides surgically to an existing `.pptx` ZIP buffer, leaving untouched OOXML parts intact.
 */
export function applyEditsToPptxBuffer(
  sourceBytes: Uint8Array,
  slides: readonly DeckEditorSlidePayload[],
): Uint8Array {
  if (slides.length === 0) {
    throw new Error("Presentation must contain at least one slide.");
  }

  const original = unzipSync(sourceBytes);
  const out: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries(original)) {
    out[k] = new Uint8Array(v);
  }

  const enc = (s: string) => new TextEncoder().encode(s);
  const dec = (b: Uint8Array | undefined, fallback = "") => (b ? Buffer.from(b).toString("utf8") : fallback);

  const presPart = resolvePresentationPart(original);
  const presDir = path.posix.dirname(presPart);
  const presRelsPart = relsPathFor(presPart);

  let presXml = dec(original[presPart]);
  let presRelsXml = dec(
    original[presRelsPart],
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`,
  );
  let ctXml = dec(original["[Content_Types].xml"]);

  const blankLayoutRelTarget = findBlankLayoutRelTarget(original, presPart, presRelsXml);

  // Discover existing slide numbers, rIds, sldIds, and media index to allocate without collisions
  let maxSlideNum = 0;
  for (const name of Object.keys(original)) {
    const m = /\/slide(\d+)\.xml$/i.exec(name);
    if (m) maxSlideNum = Math.max(maxSlideNum, Number(m[1]));
  }
  let maxSldId = 255;
  for (const m of presXml.matchAll(/<[^>\s/]*:?sldId\b[^>]*\bid=["'](\d+)["']/g)) {
    maxSldId = Math.max(maxSldId, Number(m[1]));
  }
  let maxMediaSeq = 0;
  for (const name of Object.keys(original)) {
    const m = /alt_(?:img|bg)_(\d+)\./i.exec(name);
    if (m) maxMediaSeq = Math.max(maxMediaSeq, Number(m[1]));
  }

  // Map existing slidePart -> sldId & rId
  const existingSlideRels = new Map<string, string>(); // slidePart -> rId
  const existingSlideIds = new Map<string, string>(); // rId -> sldId
  for (const m of presRelsXml.matchAll(/<Relationship\b([^>]+)\/?>/g)) {
    const attrs = m[1]!;
    const id = /\bId=["']([^"']+)["']/.exec(attrs)?.[1];
    const type = /\bType=["']([^"']+)["']/.exec(attrs)?.[1] ?? "";
    const target = /\bTarget=["']([^"']+)["']/.exec(attrs)?.[1];
    if (id && target && type.endsWith("/slide")) {
      existingSlideRels.set(resolvePart(presDir, target), id);
    }
  }
  for (const m of presXml.matchAll(/<[^>\s/]*:?sldId\b([^>]+)\/?>/g)) {
    const attrs = m[1]!;
    const id = /\bid=["'](\d+)["']/.exec(attrs)?.[1];
    const rId = /\br:id=["']([^"']+)["']/.exec(attrs)?.[1] ?? /\bid=["']([^"']+)["']/.exec(attrs)?.[1];
    if (id && rId) existingSlideIds.set(rId, id);
  }

  const slideSizeMatch = /<[^>\s/]*:?sldSz\b[^>]*>/i.exec(presXml);
  const slideWidth = Number(/\bcx=["'](\d+)["']/.exec(slideSizeMatch?.[0] ?? "")?.[1] ?? DEFAULT_WIDTH_EMU);
  const slideHeight = Number(/\bcy=["'](\d+)["']/.exec(slideSizeMatch?.[0] ?? "")?.[1] ?? DEFAULT_HEIGHT_EMU);

  const claimedOriginalParts = new Set<string>();
  const finalSlideEntries: { targetPart: string; sldId: string; rId: string }[] = [];

  for (const slide of slides) {
    let targetPart: string;
    let slideXml: string;
    let slideRelsXml: string;
    let sldId: string;
    let rId: string;

    const canReuseOriginal =
      slide.sourcePart !== null &&
      original[slide.sourcePart] !== undefined &&
      !claimedOriginalParts.has(slide.sourcePart);

    if (canReuseOriginal && slide.sourcePart) {
      claimedOriginalParts.add(slide.sourcePart);
      targetPart = slide.sourcePart;
      slideXml = dec(original[targetPart]);
      slideRelsXml = dec(
        original[relsPathFor(targetPart)],
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`,
      );
      rId = existingSlideRels.get(targetPart) ?? "";
      if (!rId) {
        const relTargetPath = path.posix.relative(presDir, targetPart);
        const added = addRelationship(presRelsXml, REL_TYPE_SLIDE, relTargetPath);
        presRelsXml = added.xml;
        rId = added.rId;
      }
      sldId = existingSlideIds.get(rId) ?? String(++maxSldId);
    } else if (slide.sourcePart !== null && original[slide.sourcePart] !== undefined) {
      // Duplicate an existing slide
      maxSlideNum += 1;
      const slidesFolder = presDir ? `${presDir}/slides` : "slides";
      targetPart = `${slidesFolder}/slide${maxSlideNum}.xml`;
      slideXml = dec(original[slide.sourcePart]);
      slideRelsXml = removeRelationshipsByTarget(
        dec(
          original[relsPathFor(slide.sourcePart)],
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`,
        ),
        (t) => /notesSlide/i.test(t),
      );
      ctXml = ensureContentTypeOverride(ctXml, targetPart, CT_SLIDE);
      const relTargetPath = path.posix.relative(presDir, targetPart);
      const added = addRelationship(presRelsXml, REL_TYPE_SLIDE, relTargetPath);
      presRelsXml = added.xml;
      rId = added.rId;
      sldId = String(++maxSldId);
    } else {
      // Newly added blank slide
      maxSlideNum += 1;
      const slidesFolder = presDir ? `${presDir}/slides` : "slides";
      targetPart = `${slidesFolder}/slide${maxSlideNum}.xml`;
      slideXml = blankSlideXml();
      slideRelsXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${REL_TYPE_SLIDE_LAYOUT}" Target="${escapeXml(blankLayoutRelTarget)}"/>` +
        `</Relationships>`;
      ctXml = ensureContentTypeOverride(ctXml, targetPart, CT_SLIDE);
      const relTargetPath = path.posix.relative(presDir, targetPart);
      const added = addRelationship(presRelsXml, REL_TYPE_SLIDE, relTargetPath);
      presRelsXml = added.xml;
      rId = added.rId;
      sldId = String(++maxSldId);
    }

    // --- Patch elements on slideXml ---
    const spTree = findTagBlock(slideXml, "p:spTree");
    if (spTree) {
      if (spTree.selfClosing) {
        slideXml = ensureNonSelfClosing(slideXml, spTree);
      }
      const spTreeOpen = findTagBlock(slideXml, "p:spTree")!;
      const directChildren = findDirectChildBlocks(slideXml, spTreeOpen);

      let maxShapeId = 1;
      for (const m of slideXml.slice(spTreeOpen.start, spTreeOpen.end).matchAll(/<[^>\s/]*:?cNvPr\b[^>]*\bid=["'](\d+)["']/g)) {
        maxShapeId = Math.max(maxShapeId, Number(m[1]));
      }

      const deletedSet = new Set(slide.deletedXmlIds);
      const byXmlId = new Map<string, EditableElement>();
      for (const el of slide.elements) {
        if (el.xmlId) byXmlId.set(el.xmlId, el);
      }

      const slideDir = path.posix.dirname(targetPart);
      const mediaFolder = presDir ? `${presDir}/media` : "media";
      const buildNewXml = (el: EditableElement): string | null => {
        if (el.kind === "text") {
          return buildNewTextBoxXml(++maxShapeId, el);
        }
        if (el.kind === "shape") {
          return buildNewShapeXml(++maxShapeId, el);
        }
        if (el.kind === "image" && el.dataUrl) {
          const decoded = decodeDataUrl(el.dataUrl);
          if (!decoded) return null;
          maxMediaSeq += 1;
          const mediaPart = `${mediaFolder}/alt_img_${maxMediaSeq}.${decoded.ext}`;
          out[mediaPart] = decoded.bytes;
          ctXml = ensureContentTypeDefault(ctXml, decoded.ext, MIME_BY_EXT[decoded.ext]);
          const relTargetToMedia = path.posix.relative(slideDir, mediaPart);
          const addedImgRel = addRelationship(slideRelsXml, REL_TYPE_IMAGE, relTargetToMedia);
          slideRelsXml = addedImgRel.xml;
          return buildNewPictureXml(++maxShapeId, addedImgRel.rId, el);
        }
        return null;
      };

      const patchExistingBlock = (rawBlock: string, ln: string, modelEl: EditableElement): string => {
        if (!modelEl.dirty) return rawBlock;
        if (modelEl.kind === "text" && ln === "sp") return patchShapeXml(rawBlock, modelEl);
        if (modelEl.kind === "shape" && ln === "sp") return patchShapeElementXml(rawBlock, modelEl);
        if (modelEl.kind === "image" && ln === "pic") return patchPictureXml(rawBlock, modelEl);
        return rawBlock;
      };

      if (slide.orderDirty) {
        const headerBlocks: string[] = [];
        const untouchedBlocks: string[] = [];
        const existingPatchedById = new Map<string, string>();

        for (const childBlock of directChildren) {
          const ln = localNameOf(childBlock.tag);
          const rawBlock = slideXml.slice(childBlock.start, childBlock.end);
          if (ln === "nvGrpSpPr" || ln === "grpSpPr") {
            headerBlocks.push(rawBlock);
            continue;
          }
          if (childBlock.xmlId && deletedSet.has(childBlock.xmlId)) {
            continue;
          }
          if (childBlock.xmlId && byXmlId.has(childBlock.xmlId) && (ln === "sp" || ln === "pic")) {
            existingPatchedById.set(
              childBlock.xmlId,
              patchExistingBlock(rawBlock, ln, byXmlId.get(childBlock.xmlId)!),
            );
          } else {
            untouchedBlocks.push(rawBlock);
          }
        }

        const orderedFragments: string[] = [];
        for (const el of slide.elements) {
          if (el.xmlId !== null) {
            const existing = existingPatchedById.get(el.xmlId);
            if (existing) orderedFragments.push(existing);
          } else {
            const built = buildNewXml(el);
            if (built) orderedFragments.push(built);
          }
        }

        const spTreeCloseIdx = slideXml.lastIndexOf("</", spTreeOpen.end - 1);
        const closeTag = spTreeCloseIdx >= spTreeOpen.openEnd ? slideXml.slice(spTreeCloseIdx, spTreeOpen.end) : "</p:spTree>";
        const nextSpTree =
          slideXml.slice(spTreeOpen.start, spTreeOpen.openEnd) +
          headerBlocks.join("") +
          untouchedBlocks.join("") +
          orderedFragments.join("") +
          closeTag;
        slideXml = replaceBlock(slideXml, spTreeOpen, nextSpTree);
      } else {
        // Compute block replacements in descending offset order
        const edits: { start: number; end: number; replacement: string }[] = [];
        for (const childBlock of directChildren) {
          if (!childBlock.xmlId) continue;
          const ln = localNameOf(childBlock.tag);
          if (ln !== "sp" && ln !== "pic") continue;

          if (deletedSet.has(childBlock.xmlId)) {
            edits.push({ start: childBlock.start, end: childBlock.end, replacement: "" });
            continue;
          }
          const modelEl = byXmlId.get(childBlock.xmlId);
          if (!modelEl || !modelEl.dirty) continue;

          const rawBlock = slideXml.slice(childBlock.start, childBlock.end);
          const patched = patchExistingBlock(rawBlock, ln, modelEl);
          if (patched !== rawBlock) {
            edits.push({ start: childBlock.start, end: childBlock.end, replacement: patched });
          }
        }

        edits.sort((a, b) => b.start - a.start);
        for (const edit of edits) {
          slideXml = slideXml.slice(0, edit.start) + edit.replacement + slideXml.slice(edit.end);
        }

        // Append newly added elements before </p:spTree>
        const newFragments: string[] = [];
        for (const el of slide.elements) {
          if (el.xmlId !== null) continue;
          const built = buildNewXml(el);
          if (built) newFragments.push(built);
        }

        if (newFragments.length > 0) {
          const spTreeNow = findTagBlock(slideXml, "p:spTree");
          if (spTreeNow && !spTreeNow.selfClosing) {
            const closeIdx = slideXml.lastIndexOf("</", spTreeNow.end - 1);
            if (closeIdx >= spTreeNow.openEnd) {
              slideXml = slideXml.slice(0, closeIdx) + newFragments.join("") + slideXml.slice(closeIdx);
            }
          }
        }
      }
    }

    // --- Patch slide background override ---
    if (slide.backgroundOverride.kind !== "original") {
      let bgRId: string | null = null;
      if (slide.backgroundOverride.kind === "image") {
        const decoded = decodeDataUrl(slide.backgroundOverride.dataUrl);
        if (decoded) {
          maxMediaSeq += 1;
          const slideDir = path.posix.dirname(targetPart);
          const mediaFolder = presDir ? `${presDir}/media` : "media";
          const mediaPart = `${mediaFolder}/alt_bg_${maxMediaSeq}.${decoded.ext}`;
          out[mediaPart] = decoded.bytes;
          ctXml = ensureContentTypeDefault(ctXml, decoded.ext, MIME_BY_EXT[decoded.ext]);
          const relTargetToMedia = path.posix.relative(slideDir, mediaPart);
          const addedBgRel = addRelationship(slideRelsXml, REL_TYPE_IMAGE, relTargetToMedia);
          slideRelsXml = addedBgRel.xml;
          bgRId = addedBgRel.rId;
        }
      }
      slideXml = patchSlideBackgroundXml(slideXml, slide.backgroundOverride, bgRId, {
        w: slideWidth,
        h: slideHeight,
      });
    }

    out[targetPart] = enc(slideXml);
    out[relsPathFor(targetPart)] = enc(slideRelsXml);
    finalSlideEntries.push({ targetPart, sldId, rId });
  }

  // Remove any original slides that were deleted and not reused
  for (const [origPart, origRId] of existingSlideRels.entries()) {
    if (claimedOriginalParts.has(origPart)) continue;
    delete out[origPart];
    delete out[relsPathFor(origPart)];
    ctXml = removeContentTypeOverride(ctXml, origPart);
    presRelsXml = presRelsXml.replace(
      new RegExp(`<Relationship\\b[^>]*\\bId=["']${origRId}["'][^>]*/?>`, "g"),
      "",
    );
  }

  // Rewrite <p:sldIdLst> in new slide order
  const sldIdTags = finalSlideEntries
    .map((entry) => `<p:sldId id="${entry.sldId}" r:id="${entry.rId}"/>`)
    .join("");
  const sldIdLst = findTagBlock(presXml, "p:sldIdLst");
  if (sldIdLst) {
    presXml = replaceBlock(presXml, sldIdLst, `<p:sldIdLst>${sldIdTags}</p:sldIdLst>`);
  } else {
    const closeIdx = presXml.lastIndexOf("</");
    if (closeIdx >= 0) {
      presXml = presXml.slice(0, closeIdx) + `<p:sldIdLst>${sldIdTags}</p:sldIdLst>` + presXml.slice(closeIdx);
    }
  }

  out[presPart] = enc(presXml);
  out[presRelsPart] = enc(presRelsXml);
  out["[Content_Types].xml"] = enc(ctXml);

  return zipSync(out, { level: 6 });
}

// ---------------------------------------------------------------------------
// Load editable .pptx snapshot
// ---------------------------------------------------------------------------

type ShapeXmlMeta = {
  name: string | null;
  prst: string | null;
  cornerRadius: number;
};

function scanSlideXmlMeta(slideRoot: XmlElement | null): Map<string, ShapeXmlMeta> {
  const map = new Map<string, ShapeXmlMeta>();
  const spTree = xmlPath(slideRoot, "p:cSld", "p:spTree");
  if (!spTree) return map;
  for (const node of spTree.children) {
    if (node.name !== "p:sp" && node.name !== "p:pic") continue;
    const nv = child(node, node.name === "p:sp" ? "p:nvSpPr" : "p:nvPicPr");
    const cNvPr = child(nv, "p:cNvPr");
    const id = attr(cNvPr, "id");
    if (!id) continue;
    const name = attr(cNvPr, "name");
    const prstGeom = xmlPath(node, "p:spPr", "a:prstGeom");
    const prst = attr(prstGeom, "prst");
    let cornerRadius = 0;
    if (prst === "roundRect") {
      const adj = child(child(prstGeom, "a:avLst"), "a:gd");
      const fmla = attr(adj, "fmla") ?? "";
      const valMatch = /^val\s+(\d+)$/i.exec(fmla.trim());
      cornerRadius = valMatch ? Math.max(0, Math.min(50, Math.round(Number(valMatch[1]) / 1000))) : 16;
    }
    map.set(id, { name, prst, cornerRadius });
  }
  return map;
}

function extractBorder(line: Line | null | undefined): EditableBorder | null {
  if (!line || !line.fill || line.fill.kind !== "solid") return null;
  const { color, opacity } = parseCssColorOpacity(line.fill.color, "#FFFFFF");
  if (opacity <= 0) return null;
  const widthPt = Math.max(0.25, Math.round((line.width / 12700) * 100) / 100);
  let dash: EditableDashStyle = "solid";
  if (line.dash && line.dash.length > 0) {
    dash = (line.dash[0] ?? 4) <= 2 ? "dot" : "dash";
  }
  return { color, widthPt, dash, ...(opacity < 100 ? { opacity } : {}) };
}

function extractEditableElement(
  el: SlideElement,
  sourceElementIndex: number,
  metaMap: Map<string, ShapeXmlMeta>,
): EditableElement | null {
  if (el.kind === "shape" && el.sourceId) {
    const meta = metaMap.get(el.sourceId);
    if (meta?.name === "AltBgOverlay") return null;

    if (el.text !== null) {
      const lines = el.text.paragraphs.map((p) =>
        p.runs.map((r) => (r.kind === "text" ? r.text : "\n")).join(""),
      );
      const firstTextRun =
        el.text.paragraphs.flatMap((p) => p.runs).find((r) => r.kind === "text" && r.text.length > 0) ??
        el.text.paragraphs.flatMap((p) => p.runs).find((r) => r.kind === "text");
      const firstPara = el.text.paragraphs[0];
      const primaryFontRaw = firstTextRun?.kind === "text" ? firstTextRun.font.split(",")[0] ?? "Arial" : "Arial";
      const fontFamily = primaryFontRaw.trim().replace(/^["']|["']$/g, "") || "Arial";
      const fontSize =
        firstTextRun?.kind === "text" ? firstTextRun.size : firstPara?.endSize || 24;
      const rawColor =
        firstTextRun?.kind === "text" && firstTextRun.fill?.kind === "solid"
          ? firstTextRun.fill.color
          : "#FFFFFF";
      const fillParsed =
        el.fill?.kind === "solid" ? parseCssColorOpacity(el.fill.color) : null;
      const align: "l" | "ctr" | "r" =
        firstPara?.align === "ctr" ? "ctr" : firstPara?.align === "r" ? "r" : "l";
      const rawLnSpc = firstPara?.lineSpacing;
      const lineSpacing =
        rawLnSpc && "pct" in rawLnSpc
          ? Math.round(rawLnSpc.pct * 1.2 * 100) / 100
          : 1.2;

      return {
        id: `el-${sourceElementIndex}-${el.sourceId}`,
        kind: "text",
        xmlId: el.sourceId,
        sourceElementIndex,
        dirty: false,
        textDirty: false,
        fillDirty: false,
        styleDirty: false,
        x: el.frame.x,
        y: el.frame.y,
        w: el.frame.w,
        h: el.frame.h,
        rot: el.frame.rot,
        text: lines.join("\n"),
        fontFamily,
        fontSize,
        bold: firstTextRun?.kind === "text" ? firstTextRun.bold : false,
        italic: firstTextRun?.kind === "text" ? firstTextRun.italic : false,
        underline: firstTextRun?.kind === "text" ? firstTextRun.underline : false,
        color: normalizeHex(rawColor, "#FFFFFF"),
        align,
        valign: el.text.anchor,
        fillColor: fillParsed?.color ?? null,
        fillOpacity: fillParsed?.opacity ?? 100,
        border: extractBorder(el.line),
        cornerRadius: meta?.cornerRadius ?? 0,
        shadow: Boolean(el.effects.shadow),
        allCaps: firstTextRun?.kind === "text" ? firstTextRun.caps === "all" : false,
        letterSpacing: firstTextRun?.kind === "text" ? firstTextRun.spacing : 0,
        lineSpacing,
      };
    }

    const prst = meta?.prst ?? "rect";
    if (prst === "rect" || prst === "roundRect" || prst === "ellipse" || prst === "line") {
      const fillParsed =
        el.fill?.kind === "solid" ? parseCssColorOpacity(el.fill.color) : null;
      const isLine = prst === "line";
      const minLineHitH = 240000;
      const h = isLine && el.frame.h < minLineHitH ? minLineHitH : el.frame.h;
      const y = isLine && el.frame.h < minLineHitH
        ? Math.round(el.frame.y + el.frame.h / 2 - minLineHitH / 2)
        : el.frame.y;
      return {
        id: `el-${sourceElementIndex}-${el.sourceId}`,
        kind: "shape",
        shapeKind: prst,
        xmlId: el.sourceId,
        sourceElementIndex,
        dirty: false,
        styleDirty: false,
        x: el.frame.x,
        y,
        w: el.frame.w,
        h,
        rot: el.frame.rot,
        fillColor: isLine ? null : (fillParsed?.color ?? null),
        fillOpacity: fillParsed?.opacity ?? 100,
        border: extractBorder(el.line),
        cornerRadius: meta?.cornerRadius ?? (prst === "roundRect" ? 16 : 0),
        shadow: Boolean(el.effects.shadow),
      };
    }
  }

  if (el.kind === "picture" && el.sourceId) {
    const meta = metaMap.get(el.sourceId);
    return {
      id: `el-${sourceElementIndex}-${el.sourceId}`,
      kind: "image",
      xmlId: el.sourceId,
      sourceElementIndex,
      dirty: false,
      styleDirty: false,
      x: el.frame.x,
      y: el.frame.y,
      w: el.frame.w,
      h: el.frame.h,
      rot: el.frame.rot,
      part: el.image.part,
      dataUrl: null,
      mimeExt: null,
      opacity: Math.max(0, Math.min(100, Math.round(el.image.alpha * 100))),
      border: extractBorder(el.line),
      cornerRadius: meta?.cornerRadius ?? 0,
      shadow: Boolean(el.effects.shadow),
    };
  }

  return null;
}

export function loadEditablePptx(
  filePath: string,
  assetId: number,
  deckId: number,
  ooxmlDirPath: string,
): {
  assetId: number;
  deckId: number;
  filePath: string;
  title: string;
  width: number;
  height: number;
  slides: EditableSlide[];
} {
  const resources = loadResources(ooxmlDirPath);
  const deck = readPptxDeck(filePath, resources);
  const pkg = openPptx(filePath);
  const presPart = relTarget(pkg, "", "officeDocument") ?? "ppt/presentation.xml";
  const pres = pkg.xml(presPart);
  const presRels = pkg.rels(presPart);

  const slideParts: string[] = [];
  const sldIdLst = pres?.children.find((c) => c.name === "p:sldIdLst");
  for (const sldId of sldIdLst?.children ?? []) {
    if (sldId.name !== "p:sldId") continue;
    const rId = sldId.attrs["r:id"];
    const rel = rId ? presRels.get(rId) : undefined;
    if (rel && !rel.external) slideParts.push(rel.target);
  }

  const slides: EditableSlide[] = deck.slides.map((s, index) => {
    const sourcePart = slideParts[index] ?? null;
    const metaMap = scanSlideXmlMeta(sourcePart ? pkg.xml(sourcePart) : null);
    let bgOverlayXmlId: string | null = null;
    for (const [id, m] of metaMap.entries()) {
      if (m.name === "AltBgOverlay") {
        bgOverlayXmlId = id;
        break;
      }
    }
    const elements: EditableElement[] = [];
    s.model.elements.forEach((el, elIdx) => {
      const extracted = extractEditableElement(el, elIdx, metaMap);
      if (extracted) elements.push(extracted);
    });
    return {
      uid: `slide-${index + 1}-${Date.now()}`,
      sourcePart,
      baseModel: s.model,
      elements,
      deletedXmlIds: [],
      backgroundOverride: { kind: "original" },
      bgOverlayXmlId,
    };
  });

  return {
    assetId,
    deckId,
    filePath,
    title: path.basename(filePath, path.extname(filePath)),
    width: deck.width,
    height: deck.height,
    slides,
  };
}

// ---------------------------------------------------------------------------
// Legacy .ppt -> .pptx converter
// ---------------------------------------------------------------------------

export type RasterizeImageFn = (bytes: Uint8Array, ext: string) => Uint8Array | null;

function toImageDataUrl(
  bytes: Uint8Array,
  rawExt: string,
  rasterize?: RasterizeImageFn,
): { dataUrl: string; mimeExt: DeckEditorImageExt } | null {
  const ext = rawExt.toLowerCase();
  if (ext === "png") {
    return {
      dataUrl: `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`,
      mimeExt: "png",
    };
  }
  if (ext === "jpg" || ext === "jpeg" || ext === "jpe") {
    return {
      dataUrl: `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`,
      mimeExt: "jpg",
    };
  }
  if (ext === "gif") {
    return {
      dataUrl: `data:image/gif;base64,${Buffer.from(bytes).toString("base64")}`,
      mimeExt: "gif",
    };
  }
  if (ext === "webp") {
    return {
      dataUrl: `data:image/webp;base64,${Buffer.from(bytes).toString("base64")}`,
      mimeExt: "webp",
    };
  }
  if (rasterize) {
    const pngBytes = rasterize(bytes, ext);
    if (pngBytes) {
      return {
        dataUrl: `data:image/png;base64,${Buffer.from(pngBytes).toString("base64")}`,
        mimeExt: "png",
      };
    }
  }
  return null;
}

function collectFlattenedElements(
  elements: readonly SlideElement[],
  ox = 0,
  oy = 0,
  sx = 1,
  sy = 1,
  readPartBytes: (part: string) => { bytes: Uint8Array; ext: string } | null,
  rasterize?: RasterizeImageFn,
  out: EditableElement[] = [],
): EditableElement[] {
  for (const el of elements) {
    if (el.kind === "group") {
      const fx = ox + el.frame.x * sx;
      const fy = oy + el.frame.y * sy;
      const fw = el.frame.w * sx;
      const fh = el.frame.h * sy;
      const nsx = fw / Math.max(1, el.childFrame.w);
      const nsy = fh / Math.max(1, el.childFrame.h);
      for (const childEl of el.children) {
        const mapped: SlideElement = {
          ...childEl,
          frame: {
            ...childEl.frame,
            x: childEl.frame.x - el.childFrame.x,
            y: childEl.frame.y - el.childFrame.y,
          },
        };
        collectFlattenedElements([mapped], fx, fy, nsx, nsy, readPartBytes, rasterize, out);
      }
      continue;
    }

    const x = Math.round(ox + el.frame.x * sx);
    const y = Math.round(oy + el.frame.y * sy);
    const w = Math.max(10000, Math.round(el.frame.w * sx));
    const h = Math.max(10000, Math.round(el.frame.h * sy));

    if (el.kind === "shape") {
      const fillColor = el.fill?.kind === "solid" ? normalizeHex(el.fill.color) : null;
      if (!el.text && !fillColor) continue;
      const converted = convertShapeModelToEditable(el, x, y, w, h, out.length);
      if (converted) out.push(converted);
    } else if (el.kind === "picture") {
      const raw = readPartBytes(el.image.part);
      if (!raw) continue;
      const img = toImageDataUrl(raw.bytes, raw.ext, rasterize);
      if (!img) continue;
      out.push({
        id: `conv-pic-${out.length}`,
        kind: "image",
        xmlId: null,
        sourceElementIndex: null,
        dirty: true,
        x,
        y,
        w,
        h,
        rot: el.frame.rot,
        part: null,
        dataUrl: img.dataUrl,
        mimeExt: img.mimeExt,
      });
    }
  }
  return out;
}

function convertShapeModelToEditable(
  el: ShapeElement,
  x: number,
  y: number,
  w: number,
  h: number,
  seq: number,
): EditableTextElement | null {
  const fillColor = el.fill?.kind === "solid" ? normalizeHex(el.fill.color) : null;
  if (!el.text && !fillColor) return null;
  const paragraphs = el.text?.paragraphs ?? [];
  const lines = paragraphs.map((p) =>
    p.runs.map((r) => (r.kind === "text" ? r.text : "\n")).join(""),
  );
  const firstRun = paragraphs.flatMap((p) => p.runs).find((r) => r.kind === "text");
  const firstPara = paragraphs[0];
  const fontRaw = firstRun?.kind === "text" ? firstRun.font.split(",")[0] ?? "Arial" : "Arial";
  const fontFamily = fontRaw.trim().replace(/^["']|["']$/g, "") || "Arial";
  const fontSize = firstRun?.kind === "text" ? firstRun.size : firstPara?.endSize || 24;
  const color =
    firstRun?.kind === "text" && firstRun.fill?.kind === "solid"
      ? normalizeHex(firstRun.fill.color, "#FFFFFF")
      : "#FFFFFF";
  const align: "l" | "ctr" | "r" =
    firstPara?.align === "ctr" ? "ctr" : firstPara?.align === "r" ? "r" : "l";

  return {
    id: `conv-txt-${seq}`,
    kind: "text",
    xmlId: null,
    sourceElementIndex: null,
    dirty: true,
    textDirty: true,
    fillDirty: true,
    x,
    y,
    w,
    h,
    rot: el.frame.rot,
    text: lines.join("\n"),
    fontFamily,
    fontSize,
    bold: firstRun?.kind === "text" ? firstRun.bold : false,
    italic: firstRun?.kind === "text" ? firstRun.italic : false,
    underline: firstRun?.kind === "text" ? firstRun.underline : false,
    color,
    align,
    valign: el.text?.anchor ?? "t",
    fillColor,
  };
}

/** Converts parsed `SlideModel[]` slides + binary media parts into a valid `.pptx` buffer. */
export function convertModelSlidesToPptxBuffer(
  width: number,
  height: number,
  models: readonly SlideModel[],
  readPartBytes: (part: string) => { bytes: Uint8Array; ext: string } | null,
  rasterize?: RasterizeImageFn,
): Uint8Array {
  const safeModels =
    models.length > 0
      ? models
      : [{ width, height, background: { kind: "solid", color: "#0F172A" } satisfies Fill, elements: [], fonts: [] }];

  const payloads: DeckEditorSlidePayload[] = safeModels.map((model, idx) => {
    let backgroundOverride: EditableSlideBackground = { kind: "original" };
    if (model.background?.kind === "solid") {
      backgroundOverride = { kind: "solid", color: normalizeHex(model.background.color, "#0F172A") };
    } else if (model.background?.kind === "image") {
      const bgPart = readPartBytes(model.background.image.part);
      const img = bgPart ? toImageDataUrl(bgPart.bytes, bgPart.ext, rasterize) : null;
      if (img) {
        backgroundOverride = { kind: "image", dataUrl: img.dataUrl, mimeExt: img.mimeExt };
      }
    }

    const elements = collectFlattenedElements(
      model.elements,
      0,
      0,
      1,
      1,
      readPartBytes,
      rasterize,
    );

    return {
      uid: `conv-slide-${idx + 1}`,
      sourcePart: null,
      elements,
      deletedXmlIds: [],
      backgroundOverride,
    };
  });

  const blank = buildBlankPptxBuffer(width, height);
  return applyEditsToPptxBuffer(blank, payloads);
}

/** Converts a legacy binary `.ppt` file on disk into an editable `.pptx` buffer. */
export function convertPptToPptxBuffer(
  sourcePath: string,
  ooxmlDirPath: string,
  rasterize?: RasterizeImageFn,
): Uint8Array {
  const binary = readBinaryDeck(sourcePath);
  if (binary && !("unsupported" in binary)) {
    const { deck } = binary;
    const width = Math.max(914400, Math.round(deck.width * MASTER_UNIT_TO_EMU));
    const height = Math.max(914400, Math.round(deck.height * MASTER_UNIT_TO_EMU));
    const payloads: DeckEditorSlidePayload[] = deck.slides.map((slide, sIdx) => {
      const bufs = readBinaryPictures(sourcePath, slide.layers) ?? [];
      const elements: EditableElement[] = [];
      slide.layers.forEach((layer, lIdx) => {
        const bytes = bufs[lIdx];
        if (!bytes) return;
        const ext: DeckEditorImageExt = layer.type === "png" ? "png" : "jpg";
        elements.push({
          id: `bin-pic-${sIdx}-${lIdx}`,
          kind: "image",
          xmlId: null,
          sourceElementIndex: null,
          dirty: true,
          x: Math.round(layer.x * MASTER_UNIT_TO_EMU),
          y: Math.round(layer.y * MASTER_UNIT_TO_EMU),
          w: Math.max(10000, Math.round(layer.width * MASTER_UNIT_TO_EMU)),
          h: Math.max(10000, Math.round(layer.height * MASTER_UNIT_TO_EMU)),
          rot: 0,
          part: null,
          dataUrl: `data:${MIME_BY_EXT[ext]};base64,${bytes.toString("base64")}`,
          mimeExt: ext,
        });
      });
      return {
        uid: `bin-slide-${sIdx + 1}`,
        sourcePart: null,
        elements,
        deletedXmlIds: [],
        backgroundOverride: { kind: "solid", color: "#000000" },
      };
    });
    const blank = buildBlankPptxBuffer(width, height);
    return applyEditsToPptxBuffer(blank, payloads);
  }

  const resources = loadResources(ooxmlDirPath);
  const { deck } = readPptModelDeck(sourcePath, resources);
  const visibleModels = deck.slides.filter((s) => !s.hidden).map((s) => s.model);
  const readPartBytes = (part: string): { bytes: Uint8Array; ext: string } | null => {
    const bytes = readBinaryPart(sourcePath, part);
    if (!bytes) return null;
    const dot = part.lastIndexOf(".");
    const ext = dot >= 0 ? part.slice(dot + 1).toLowerCase() : "png";
    return { bytes, ext };
  };

  return convertModelSlidesToPptxBuffer(
    deck.width,
    deck.height,
    visibleModels.length > 0 ? visibleModels : deck.slides.map((s) => s.model),
    readPartBytes,
    rasterize,
  );
}
