import { EXTRA_DECK_TEMPLATES } from "./deck-templates-extra";
import type {
  EditableBorder,
  EditableShapeElement,
  EditableShapeKind,
  EditableSlide,
  EditableSlideBackground,
  EditableTextElement,
} from "./types/deck-editor";
import type { SlideModel } from "./types/slide-model";

export type DeckTemplateCategory = "dark" | "light" | "warm" | "vibrant";
export type DeckTemplateSlideRole = "intro" | "body" | "conclusion";

export type DeckTemplateElementSpec =
  | Omit<EditableTextElement, "id">
  | Omit<EditableShapeElement, "id">;

export type DeckTemplateSlideSpec = {
  role: DeckTemplateSlideRole;
  label: "Intro" | "Body" | "Conclusion";
  background: EditableSlideBackground;
  elements: DeckTemplateElementSpec[];
};

export type DeckTemplate = {
  id: string;
  name: string;
  category: DeckTemplateCategory;
  tagline: string;
  buildSlides: (
    width: number,
    height: number,
  ) => [DeckTemplateSlideSpec, DeckTemplateSlideSpec, DeckTemplateSlideSpec];
};

type Dim = { w: number; h: number };

function px(dim: Dim, fx: number, fy: number, fw: number, fh: number) {
  return {
    x: Math.round(dim.w * fx),
    y: Math.round(dim.h * fy),
    w: Math.max(10000, Math.round(dim.w * fw)),
    h: Math.max(10000, Math.round(dim.h * fh)),
  };
}

function shape(
  dim: Dim,
  shapeKind: EditableShapeKind,
  fx: number,
  fy: number,
  fw: number,
  fh: number,
  opts: {
    fillColor?: string | null;
    fillOpacity?: number;
    border?: EditableBorder | null;
    cornerRadius?: number;
    shadow?: boolean;
    rot?: number;
  } = {},
): Omit<EditableShapeElement, "id"> {
  const box = px(dim, fx, fy, fw, fh);
  return {
    kind: "shape",
    shapeKind,
    xmlId: null,
    sourceElementIndex: null,
    dirty: true,
    styleDirty: true,
    ...box,
    rot: opts.rot ?? 0,
    fillColor: opts.fillColor === undefined ? null : opts.fillColor,
    fillOpacity: opts.fillOpacity ?? 100,
    border: opts.border ?? null,
    cornerRadius: opts.cornerRadius ?? (shapeKind === "roundRect" ? 10 : 0),
    shadow: opts.shadow ?? false,
  };
}

function hLine(
  dim: Dim,
  fx: number,
  fyCenter: number,
  fw: number,
  color: string,
  widthPt = 2,
  dash: EditableBorder["dash"] = "solid",
  opacity = 100,
): Omit<EditableShapeElement, "id"> {
  const hitFrac = 0.03;
  return shape(dim, "line", fx, fyCenter - hitFrac / 2, fw, hitFrac, {
    fillColor: null,
    fillOpacity: 100,
    border: { color, widthPt, dash, opacity },
    cornerRadius: 0,
    shadow: false,
  });
}

function txt(
  dim: Dim,
  fx: number,
  fy: number,
  fw: number,
  fh: number,
  text: string,
  opts: {
    font?: string;
    size?: number;
    bold?: boolean;
    italic?: boolean;
    color?: string;
    align?: "l" | "ctr" | "r";
    valign?: "t" | "ctr" | "b";
    fillColor?: string | null;
    fillOpacity?: number;
    border?: EditableBorder | null;
    cornerRadius?: number;
    shadow?: boolean;
    allCaps?: boolean;
    letterSpacing?: number;
    lineSpacing?: number;
  } = {},
): Omit<EditableTextElement, "id"> {
  const box = px(dim, fx, fy, fw, fh);
  return {
    kind: "text",
    xmlId: null,
    sourceElementIndex: null,
    dirty: true,
    textDirty: true,
    fillDirty: true,
    styleDirty: true,
    ...box,
    rot: 0,
    text,
    fontFamily: opts.font ?? "Montserrat",
    fontSize: opts.size ?? 24,
    bold: opts.bold ?? false,
    italic: opts.italic ?? false,
    underline: false,
    color: opts.color ?? "#FFFFFF",
    align: opts.align ?? "l",
    valign: opts.valign ?? "t",
    fillColor: opts.fillColor ?? null,
    fillOpacity: opts.fillOpacity ?? 100,
    border: opts.border ?? null,
    cornerRadius: opts.cornerRadius ?? 0,
    shadow: opts.shadow ?? false,
    allCaps: opts.allCaps ?? false,
    letterSpacing: opts.letterSpacing ?? 0,
    lineSpacing: opts.lineSpacing ?? 1.2,
  };
}

function makeThreeSlides(
  build: (dim: Dim) => [DeckTemplateSlideSpec, DeckTemplateSlideSpec, DeckTemplateSlideSpec],
): (width: number, height: number) => [DeckTemplateSlideSpec, DeckTemplateSlideSpec, DeckTemplateSlideSpec] {
  return (width, height) => build({ w: width, h: height });
}

export const BASE_DECK_TEMPLATES: readonly DeckTemplate[] = [
  // 1. Obsidian (dark) — Charcoal-black, amber-gold bars, bold Montserrat
  {
    id: "obsidian",
    name: "Obsidian",
    category: "dark",
    tagline: "Charcoal dark with amber gold accent bars",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#0B0E14" };
      const gold = "#F59E0B";
      const slate = "#151B26";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "rect", 0.06, 0.24, 0.01, 0.52, { fillColor: gold }),
            txt(d, 0.1, 0.23, 0.78, 0.08, "SUNDAY SERIES", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: gold,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            txt(d, 0.1, 0.32, 0.8, 0.26, "Walking in Steadfast Grace", {
              font: "Montserrat Black",
              size: 48,
              bold: true,
              color: "#F8FAFC",
              valign: "ctr",
              lineSpacing: 1.08,
            }),
            hLine(d, 0.1, 0.62, 0.22, gold, 3),
            txt(d, 0.1, 0.66, 0.75, 0.1, "Hebrews 12:1–3  •  Morning Worship Service", {
              font: "Open Sans",
              size: 20,
              color: "#94A3B8",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            shape(d, "rect", 0.06, 0.08, 0.08, 0.008, { fillColor: gold }),
            txt(d, 0.06, 0.1, 0.88, 0.13, "Three Anchors for the Journey", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: "#F8FAFC",
              valign: "ctr",
            }),
            shape(d, "roundRect", 0.06, 0.27, 0.88, 0.6, {
              fillColor: slate,
              cornerRadius: 6,
              border: { color: "#334155", widthPt: 1.25, dash: "solid" },
              shadow: true,
            }),
            txt(
              d,
              0.1,
              0.32,
              0.8,
              0.5,
              "01  Fix your eyes on what is eternal\n02  Lay aside every unnecessary weight\n03  Run together in community and grace",
              {
                font: "Open Sans",
                size: 24,
                color: "#E2E8F0",
                valign: "ctr",
                lineSpacing: 1.55,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.12, 0.18, 0.76, 0.64, {
              fillColor: slate,
              cornerRadius: 8,
              border: { color: gold, widthPt: 1.75, dash: "solid", opacity: 80 },
              shadow: true,
            }),
            txt(d, 0.16, 0.24, 0.68, 0.09, "KEY TAKEAWAY", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: gold,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3,
            }),
            txt(
              d,
              0.16,
              0.34,
              0.68,
              0.28,
              "He who began a good work in you will carry it on to completion.",
              {
                font: "Montserrat",
                size: 30,
                bold: true,
                color: "#FFFFFF",
                align: "ctr",
                valign: "ctr",
                lineSpacing: 1.25,
              },
            ),
            hLine(d, 0.38, 0.66, 0.24, gold, 2),
            txt(d, 0.16, 0.7, 0.68, 0.08, "Philippians 1:6", {
              font: "Open Sans",
              size: 18,
              color: "#CBD5E1",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 2. Cathedral (dark) — Royal cathedral navy, flanking gold pillars & top/bottom architectural bands
  {
    id: "cathedral",
    name: "Cathedral",
    category: "dark",
    tagline: "Cathedral navy with architectural gold pillars and serif split",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = {
        kind: "gradient",
        color1: "#0A142B",
        color2: "#16254A",
        angle: 135,
      };
      const gold = "#D9B05B";
      const ivory = "#FFFDF7";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "rect", 0.04, 0.0, 0.008, 1.0, { fillColor: gold, fillOpacity: 75 }),
            shape(d, "rect", 0.952, 0.0, 0.008, 1.0, { fillColor: gold, fillOpacity: 75 }),
            hLine(d, 0.048, 0.08, 0.904, gold, 1.25, "solid", 55),
            hLine(d, 0.048, 0.92, 0.904, gold, 1.25, "solid", 55),
            shape(d, "roundRect", 0.37, 0.19, 0.26, 0.065, {
              fillColor: "#101E3F",
              cornerRadius: 4,
              border: { color: gold, widthPt: 1, dash: "solid", opacity: 80 },
            }),
            txt(d, 0.37, 0.19, 0.26, 0.065, "ORDER OF WORSHIP", {
              font: "Montserrat SemiBold",
              size: 13,
              bold: true,
              color: gold,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3,
            }),
            txt(d, 0.11, 0.31, 0.78, 0.3, "Grace Greater Than Our Sin", {
              font: "Caladea",
              size: 50,
              bold: true,
              color: ivory,
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.1,
            }),
            hLine(d, 0.36, 0.65, 0.28, gold, 2),
            txt(d, 0.14, 0.69, 0.72, 0.1, "Romans 5:20  •  Revival Christian Ministry", {
              font: "Caladea",
              size: 21,
              italic: true,
              color: "#CBD5E1",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            shape(d, "rect", 0.0, 0.0, 1.0, 0.19, { fillColor: "#0D1936", fillOpacity: 85 }),
            hLine(d, 0.0, 0.19, 1.0, gold, 1.75, "solid", 80),
            txt(d, 0.07, 0.04, 0.86, 0.12, "Scripture Reading & Reflection", {
              font: "Caladea",
              size: 34,
              bold: true,
              color: ivory,
              valign: "ctr",
            }),
            shape(d, "roundRect", 0.07, 0.26, 0.42, 0.62, {
              fillColor: "#0C1833",
              fillOpacity: 80,
              cornerRadius: 6,
              border: { color: gold, widthPt: 1.25, dash: "solid", opacity: 65 },
            }),
            txt(
              d,
              0.1,
              0.31,
              0.36,
              0.52,
              "\"For where two or three gather in my name, there am I with them.\"\n\nMatthew 18:20",
              {
                font: "Caladea",
                size: 24,
                italic: true,
                color: ivory,
                valign: "ctr",
                lineSpacing: 1.38,
              },
            ),
            shape(d, "rect", 0.53, 0.28, 0.008, 0.58, { fillColor: gold, fillOpacity: 80 }),
            txt(
              d,
              0.56,
              0.28,
              0.37,
              0.58,
              "SERMON FOCUS\n\n• Draw near with confidence and a humble heart\n• Listen together for the Spirit's gentle leading\n• Carry Christ's peace into every household",
              {
                font: "Open Sans",
                size: 21,
                color: "#E2E8F0",
                valign: "ctr",
                lineSpacing: 1.48,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "rect", 0.0, 0.23, 1.0, 0.54, { fillColor: "#081024", fillOpacity: 88 }),
            hLine(d, 0.0, 0.23, 1.0, gold, 2.25, "solid", 90),
            hLine(d, 0.0, 0.77, 1.0, gold, 2.25, "solid", 90),
            txt(d, 0.12, 0.28, 0.76, 0.08, "BENEDICTION", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: gold,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 4,
            }),
            txt(
              d,
              0.12,
              0.38,
              0.76,
              0.24,
              "The Lord bless you and keep you; the Lord make His face shine upon you.",
              {
                font: "Caladea",
                size: 32,
                bold: true,
                color: ivory,
                align: "ctr",
                valign: "ctr",
                lineSpacing: 1.25,
              },
            ),
            txt(d, 0.12, 0.64, 0.76, 0.08, "Numbers 6:24–26  •  Amen", {
              font: "Caladea",
              size: 19,
              italic: true,
              color: gold,
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 3. Parchment (warm) — Warm ivory cream, espresso ink, terracotta editorial dividers
  {
    id: "parchment",
    name: "Parchment",
    category: "warm",
    tagline: "Warm ivory cream with terracotta editorial serif",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#F7F1E5" };
      const ink = "#2C2018";
      const terra = "#B45309";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            hLine(d, 0.08, 0.16, 0.84, terra, 2),
            txt(d, 0.08, 0.2, 0.84, 0.08, "MESSAGE NOTES", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: terra,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            txt(d, 0.08, 0.3, 0.84, 0.3, "Roots That Run Deep", {
              font: "Caladea",
              size: 52,
              bold: true,
              color: ink,
              valign: "ctr",
              lineSpacing: 1.08,
            }),
            txt(d, 0.08, 0.63, 0.84, 0.1, "Psalm 1:1–3  •  Midweek Bible Study", {
              font: "Open Sans",
              size: 20,
              color: "#6B5744",
              valign: "ctr",
            }),
            hLine(d, 0.08, 0.84, 0.84, terra, 1.25, "solid", 55),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            txt(d, 0.08, 0.1, 0.84, 0.12, "Planted by Living Water", {
              font: "Caladea",
              size: 36,
              bold: true,
              color: ink,
              valign: "ctr",
            }),
            hLine(d, 0.08, 0.24, 0.16, terra, 3),
            shape(d, "roundRect", 0.08, 0.3, 0.4, 0.56, {
              fillColor: "#EFE5D2",
              cornerRadius: 6,
              border: { color: "#D6C5A9", widthPt: 1.25, dash: "solid" },
            }),
            shape(d, "roundRect", 0.52, 0.3, 0.4, 0.56, {
              fillColor: "#EFE5D2",
              cornerRadius: 6,
              border: { color: "#D6C5A9", widthPt: 1.25, dash: "solid" },
            }),
            txt(
              d,
              0.11,
              0.34,
              0.34,
              0.48,
              "DELIGHT IN THE WORD\n\nMeditate day and night, anchoring daily decisions in unchanging truth.",
              {
                font: "Open Sans",
                size: 20,
                color: ink,
                valign: "t",
                lineSpacing: 1.4,
              },
            ),
            txt(
              d,
              0.55,
              0.34,
              0.34,
              0.48,
              "BEAR TIMELY FRUIT\n\nSteadfast character grows quietly beneath the surface before any season of harvest.",
              {
                font: "Open Sans",
                size: 20,
                color: ink,
                valign: "t",
                lineSpacing: 1.4,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "rect", 0.1, 0.18, 0.8, 0.64, {
              fillColor: "#EFE5D2",
              border: { color: terra, widthPt: 1.5, dash: "solid", opacity: 65 },
            }),
            txt(d, 0.15, 0.24, 0.7, 0.08, "REFLECTION", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: terra,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3,
            }),
            txt(
              d,
              0.15,
              0.35,
              0.7,
              0.28,
              "\"Whatever they do prospers.\"",
              {
                font: "Caladea",
                size: 38,
                bold: true,
                italic: true,
                color: ink,
                align: "ctr",
                valign: "ctr",
              },
            ),
            txt(d, 0.15, 0.66, 0.7, 0.1, "Where is God inviting deeper roots in your week ahead?", {
              font: "Open Sans",
              size: 19,
              color: "#5C4B3B",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 4. Aurora (dark) — Indigo-to-teal northern gradient, luminous cyan rules, translucent glass cards
  {
    id: "aurora",
    name: "Aurora",
    category: "dark",
    tagline: "Indigo-to-teal gradient with glowing cyan glass cards",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = {
        kind: "gradient",
        color1: "#0F172A",
        color2: "#0D5C63",
        angle: 120,
      };
      const cyan = "#22D3EE";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.08, 0.18, 0.84, 0.64, {
              fillColor: "#06101E",
              fillOpacity: 60,
              cornerRadius: 12,
              border: { color: cyan, widthPt: 1.5, dash: "solid", opacity: 50 },
              shadow: true,
            }),
            txt(d, 0.14, 0.24, 0.72, 0.08, "NIGHT OF WORSHIP", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: cyan,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 4,
            }),
            txt(d, 0.14, 0.34, 0.72, 0.24, "Light Shines in the Darkness", {
              font: "Montserrat",
              size: 44,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.12,
            }),
            hLine(d, 0.38, 0.62, 0.24, cyan, 2.5),
            txt(d, 0.14, 0.66, 0.72, 0.09, "John 1:5  •  Evening Gathering", {
              font: "Open Sans",
              size: 20,
              color: "#CFFAFE",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            txt(d, 0.07, 0.09, 0.86, 0.12, "God's Presence Among Us", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            hLine(d, 0.07, 0.22, 0.86, cyan, 1.5, "solid", 55),
            shape(d, "roundRect", 0.07, 0.28, 0.86, 0.58, {
              fillColor: "#071324",
              fillOpacity: 62,
              cornerRadius: 10,
              border: { color: "#38BDF8", widthPt: 1, dash: "solid", opacity: 40 },
              shadow: true,
            }),
            txt(
              d,
              0.11,
              0.33,
              0.78,
              0.48,
              "• Rest from anxious striving and listen for His voice\n• Bring every heavy burden into His unfailing light\n• Leave renewed in peace, clarity, and courage",
              {
                font: "Open Sans",
                size: 23,
                color: "#F0F9FF",
                valign: "ctr",
                lineSpacing: 1.55,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.14, 0.2, 0.72, 0.6, {
              fillColor: "#06101E",
              fillOpacity: 68,
              cornerRadius: 12,
              border: { color: cyan, widthPt: 1.5, dash: "solid", opacity: 70 },
              shadow: true,
            }),
            txt(d, 0.18, 0.28, 0.64, 0.24, "Go in Peace, Carry His Light", {
              font: "Montserrat",
              size: 36,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.2,
            }),
            hLine(d, 0.36, 0.57, 0.28, cyan, 2),
            txt(d, 0.18, 0.62, 0.64, 0.1, "Arise, shine, for your light has come  •  Isaiah 60:1", {
              font: "Open Sans",
              size: 19,
              color: "#A5F3FC",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 5. Covenant (warm) — Burgundy & deep plum gradient, champagne gold borders, regal symmetry
  {
    id: "covenant",
    name: "Covenant",
    category: "warm",
    tagline: "Deep burgundy plum with champagne gold borders",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = {
        kind: "gradient",
        color1: "#3B0A20",
        color2: "#1F091A",
        angle: 145,
      };
      const champ = "#F3D39C";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "rect", 0.06, 0.08, 0.88, 0.84, {
              fillColor: null,
              border: { color: champ, widthPt: 1.5, dash: "solid", opacity: 70 },
            }),
            txt(d, 0.12, 0.23, 0.76, 0.08, "COMMUNION SUNDAY", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: champ,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 4,
            }),
            txt(d, 0.12, 0.33, 0.76, 0.26, "Faithful Through Every Generation", {
              font: "Caladea",
              size: 46,
              bold: true,
              color: "#FFF9F0",
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.12,
            }),
            hLine(d, 0.38, 0.63, 0.24, champ, 2),
            txt(d, 0.14, 0.67, 0.72, 0.09, "Lamentations 3:22–23", {
              font: "Open Sans",
              size: 20,
              color: "#FDE6C4",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            txt(d, 0.08, 0.1, 0.84, 0.12, "Remembering His Promise", {
              font: "Caladea",
              size: 36,
              bold: true,
              color: champ,
              valign: "ctr",
            }),
            hLine(d, 0.08, 0.23, 0.84, champ, 1.25, "solid", 45),
            shape(d, "roundRect", 0.08, 0.29, 0.84, 0.56, {
              fillColor: "#260715",
              fillOpacity: 65,
              cornerRadius: 8,
              border: { color: champ, widthPt: 1, dash: "solid", opacity: 45 },
            }),
            txt(
              d,
              0.12,
              0.34,
              0.76,
              0.46,
              "• His mercies never come to an end\n• They are new every single morning\n• Great is Your faithfulness to every household",
              {
                font: "Open Sans",
                size: 24,
                color: "#FFF7ED",
                valign: "ctr",
                lineSpacing: 1.55,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "rect", 0.1, 0.16, 0.8, 0.68, {
              fillColor: "#220612",
              fillOpacity: 75,
              border: { color: champ, widthPt: 1.75, dash: "solid", opacity: 80 },
            }),
            txt(d, 0.16, 0.26, 0.68, 0.28, "\"The Lord is my portion, says my soul; therefore I will hope in Him.\"", {
              font: "Caladea",
              size: 32,
              italic: true,
              color: "#FFF9F0",
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.3,
            }),
            hLine(d, 0.38, 0.59, 0.24, champ, 1.5),
            txt(d, 0.16, 0.64, 0.68, 0.09, "Lamentations 3:24  •  Thanks be to God", {
              font: "Open Sans",
              size: 19,
              color: champ,
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 6. Sanctuary (dark) — Warm stone charcoal canvas, stone sidebar ring, stepped meditation rows
  {
    id: "sanctuary",
    name: "Sanctuary",
    category: "dark",
    tagline: "Warm stone charcoal with antique bronze sidebar & stepped rows",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = {
        kind: "gradient",
        color1: "#1A1C1B",
        color2: "#252826",
        angle: 160,
      };
      const bronze = "#CDB58D";
      const alabaster = "#F7F3EB";
      const panelStone = "#2B2E2B";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "rect", 0.7, 0.0, 0.3, 1.0, { fillColor: panelStone, fillOpacity: 92 }),
            shape(d, "rect", 0.7, 0.0, 0.008, 1.0, { fillColor: bronze, fillOpacity: 75 }),
            shape(d, "ellipse", 0.76, 0.31, 0.18, 0.32, {
              fillColor: null,
              border: { color: bronze, widthPt: 2, dash: "solid", opacity: 60 },
            }),
            txt(d, 0.08, 0.23, 0.56, 0.08, "PRAYER & MEDITATION", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: bronze,
              allCaps: true,
              letterSpacing: 3.5,
              valign: "ctr",
            }),
            txt(d, 0.08, 0.33, 0.58, 0.28, "Stillness Beside Quiet Waters", {
              font: "Caladea",
              size: 46,
              bold: true,
              color: alabaster,
              valign: "ctr",
              lineSpacing: 1.1,
            }),
            hLine(d, 0.08, 0.64, 0.16, bronze, 2.5),
            txt(d, 0.08, 0.69, 0.56, 0.1, "Psalm 23:1–3  •  Midweek Prayer Gathering", {
              font: "Open Sans",
              size: 19,
              color: "#C4BFB4",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            txt(d, 0.08, 0.09, 0.84, 0.11, "He Restores My Soul", {
              font: "Caladea",
              size: 36,
              bold: true,
              color: alabaster,
              valign: "ctr",
            }),
            shape(d, "roundRect", 0.08, 0.25, 0.84, 0.17, {
              fillColor: panelStone,
              cornerRadius: 6,
              border: { color: bronze, widthPt: 1, dash: "solid", opacity: 45 },
            }),
            shape(d, "roundRect", 0.08, 0.46, 0.84, 0.17, {
              fillColor: panelStone,
              cornerRadius: 6,
              border: { color: bronze, widthPt: 1, dash: "solid", opacity: 45 },
            }),
            shape(d, "roundRect", 0.08, 0.67, 0.84, 0.17, {
              fillColor: panelStone,
              cornerRadius: 6,
              border: { color: bronze, widthPt: 1, dash: "solid", opacity: 45 },
            }),
            txt(d, 0.12, 0.27, 0.76, 0.13, "01   Quiet the hurried mind in God's presence", {
              font: "Open Sans",
              size: 22,
              color: alabaster,
              valign: "ctr",
            }),
            txt(d, 0.12, 0.48, 0.76, 0.13, "02   Give thanks for unseen daily provision", {
              font: "Open Sans",
              size: 22,
              color: alabaster,
              valign: "ctr",
            }),
            txt(d, 0.12, 0.69, 0.76, 0.13, "03   Trust His guidance one faithful step at a time", {
              font: "Open Sans",
              size: 22,
              color: alabaster,
              valign: "ctr",
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.09, 0.34, 0.82, 0.5, {
              fillColor: panelStone,
              fillOpacity: 92,
              cornerRadius: 10,
              border: { color: bronze, widthPt: 1.5, dash: "solid", opacity: 65 },
            }),
            txt(d, 0.14, 0.18, 0.72, 0.09, "A QUIET BLESSING", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: bronze,
              allCaps: true,
              letterSpacing: 4,
              valign: "ctr",
            }),
            txt(
              d,
              0.14,
              0.4,
              0.72,
              0.24,
              "\"Surely goodness and mercy shall follow me all the days of my life.\"",
              {
                font: "Caladea",
                size: 32,
                italic: true,
                color: alabaster,
                valign: "ctr",
                lineSpacing: 1.28,
              },
            ),
            txt(d, 0.14, 0.69, 0.72, 0.08, "Psalm 23:6  •  Rest in His Care", {
              font: "Open Sans",
              size: 18,
              color: bronze,
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 7. Dawn (vibrant) — Sunrise plum-to-amber gradient, bold white typography
  {
    id: "dawn",
    name: "Dawn",
    category: "vibrant",
    tagline: "Warm sunrise plum-to-amber gradient with bold type",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = {
        kind: "gradient",
        color1: "#4C1D4B",
        color2: "#D97706",
        angle: 130,
      };
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            txt(d, 0.1, 0.23, 0.8, 0.08, "NEW SEASON", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: "#FDE68A",
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 4,
            }),
            txt(d, 0.1, 0.32, 0.8, 0.28, "Mercies New Every Morning", {
              font: "Montserrat Black",
              size: 48,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.1,
              shadow: true,
            }),
            hLine(d, 0.4, 0.64, 0.2, "#FDE68A", 3),
            txt(d, 0.14, 0.69, 0.72, 0.09, "Joy comes in the morning  •  Psalm 30:5", {
              font: "Open Sans",
              size: 20,
              color: "#FFFBEB",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.07, 0.1, 0.86, 0.8, {
              fillColor: "#1E0B20",
              fillOpacity: 48,
              cornerRadius: 12,
              border: { color: "#FDE68A", widthPt: 1.25, dash: "solid", opacity: 45 },
              shadow: true,
            }),
            txt(d, 0.12, 0.16, 0.76, 0.12, "Stepping Into Hope", {
              font: "Montserrat",
              size: 34,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            hLine(d, 0.12, 0.3, 0.22, "#FBBF24", 3),
            txt(
              d,
              0.12,
              0.36,
              0.76,
              0.46,
              "• Yesterday's sorrow does not define tomorrow's promise\n• Every sunrise invites fresh obedience and joy\n• Walk forward expecting God's kindness today",
              {
                font: "Open Sans",
                size: 23,
                color: "#FEF3C7",
                valign: "ctr",
                lineSpacing: 1.55,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.14, 0.2, 0.72, 0.6, {
              fillColor: "#1A0A1E",
              fillOpacity: 55,
              cornerRadius: 14,
              border: { color: "#FFFFFF", widthPt: 1.5, dash: "solid", opacity: 60 },
              shadow: true,
            }),
            txt(d, 0.18, 0.28, 0.64, 0.28, "Awake My Soul, Sing Praise", {
              font: "Montserrat Black",
              size: 38,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.18,
            }),
            txt(d, 0.18, 0.6, 0.64, 0.1, "Psalm 57:8  •  Let Us Worship Together", {
              font: "Open Sans",
              size: 20,
              color: "#FDE68A",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 8. Marble (light) — Crisp alabaster white, slate cards with hairline borders, navy headings
  {
    id: "marble",
    name: "Marble",
    category: "light",
    tagline: "Crisp alabaster white with slate cards and navy type",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#F8FAFC" };
      const navy = "#0F172A";
      const accent = "#2563EB";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "rect", 0.0, 0.0, 0.018, 1.0, { fillColor: accent }),
            shape(d, "roundRect", 0.08, 0.2, 0.18, 0.065, {
              fillColor: "#DBEAFE",
              cornerRadius: 16,
            }),
            txt(d, 0.08, 0.2, 0.18, 0.065, "CHURCH UPDATE", {
              font: "Montserrat SemiBold",
              size: 12,
              bold: true,
              color: accent,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 1.5,
            }),
            txt(d, 0.08, 0.3, 0.82, 0.28, "Building Community Together", {
              font: "Montserrat Black",
              size: 46,
              bold: true,
              color: navy,
              valign: "ctr",
              lineSpacing: 1.08,
            }),
            hLine(d, 0.08, 0.62, 0.2, accent, 3),
            txt(d, 0.08, 0.67, 0.8, 0.1, "Welcome Visitors & Church Family  •  Announcements", {
              font: "Open Sans",
              size: 20,
              color: "#475569",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            txt(d, 0.07, 0.09, 0.86, 0.12, "This Week at a Glance", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: navy,
              valign: "ctr",
            }),
            shape(d, "roundRect", 0.07, 0.26, 0.265, 0.58, {
              fillColor: "#FFFFFF",
              cornerRadius: 8,
              border: { color: "#CBD5E1", widthPt: 1.25, dash: "solid" },
              shadow: true,
            }),
            shape(d, "roundRect", 0.367, 0.26, 0.265, 0.58, {
              fillColor: "#FFFFFF",
              cornerRadius: 8,
              border: { color: "#CBD5E1", widthPt: 1.25, dash: "solid" },
              shadow: true,
            }),
            shape(d, "roundRect", 0.665, 0.26, 0.265, 0.58, {
              fillColor: "#FFFFFF",
              cornerRadius: 8,
              border: { color: "#CBD5E1", widthPt: 1.25, dash: "solid" },
              shadow: true,
            }),
            txt(d, 0.09, 0.31, 0.225, 0.48, "WEDNESDAY\n\nPrayer & Bible Study\n7:00 PM in Main Hall", {
              font: "Open Sans",
              size: 19,
              color: navy,
              valign: "t",
              lineSpacing: 1.4,
            }),
            txt(d, 0.387, 0.31, 0.225, 0.48, "FRIDAY\n\nYouth Fellowship\n6:30 PM at Student Center", {
              font: "Open Sans",
              size: 19,
              color: navy,
              valign: "t",
              lineSpacing: 1.4,
            }),
            txt(d, 0.685, 0.31, 0.225, 0.48, "SUNDAY\n\nMorning Worship\n9:30 AM & 11:15 AM", {
              font: "Open Sans",
              size: 19,
              color: navy,
              valign: "t",
              lineSpacing: 1.4,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.14, 0.2, 0.72, 0.6, {
              fillColor: "#FFFFFF",
              cornerRadius: 10,
              border: { color: accent, widthPt: 2, dash: "solid" },
              shadow: true,
            }),
            txt(d, 0.18, 0.28, 0.64, 0.24, "We Are Glad You Are Here", {
              font: "Montserrat Black",
              size: 38,
              bold: true,
              color: navy,
              align: "ctr",
              valign: "ctr",
            }),
            hLine(d, 0.38, 0.56, 0.24, accent, 2.5),
            txt(d, 0.18, 0.61, 0.64, 0.1, "Stop by the Welcome Desk after service for coffee and connection.", {
              font: "Open Sans",
              size: 19,
              color: "#475569",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 9. Ember (vibrant) — Dark slate with vibrant burnt-orange & copper geometric blocks
  {
    id: "ember",
    name: "Ember",
    category: "vibrant",
    tagline: "Dark slate with vibrant burnt-orange geometric impact",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#141417" };
      const ember = "#F97316";
      const copper = "#EA580C";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "rect", 0.0, 0.0, 0.28, 1.0, { fillColor: copper }),
            shape(d, "roundRect", 0.22, 0.36, 0.7, 0.3, {
              fillColor: "#1F1F24",
              cornerRadius: 6,
              border: { color: ember, widthPt: 2, dash: "solid" },
              shadow: true,
            }),
            txt(d, 0.26, 0.38, 0.62, 0.16, "IGNITE YOUTH", {
              font: "Montserrat Black",
              size: 46,
              bold: true,
              color: "#FFFFFF",
              allCaps: true,
              valign: "ctr",
            }),
            txt(d, 0.26, 0.54, 0.62, 0.09, "UNASHAMED FAITH IN A LOUD WORLD", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: "#FDBA74",
              allCaps: true,
              letterSpacing: 2.5,
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            shape(d, "rect", 0.06, 0.08, 0.02, 0.11, { fillColor: ember }),
            txt(d, 0.1, 0.08, 0.82, 0.11, "THREE THINGS TO OWN THIS WEEK", {
              font: "Montserrat Black",
              size: 28,
              bold: true,
              color: "#FFFFFF",
              allCaps: true,
              valign: "ctr",
            }),
            shape(d, "roundRect", 0.06, 0.26, 0.88, 0.17, {
              fillColor: "#1E1E24",
              cornerRadius: 6,
              border: { color: ember, widthPt: 1.25, dash: "solid", opacity: 60 },
            }),
            shape(d, "roundRect", 0.06, 0.47, 0.88, 0.17, {
              fillColor: "#1E1E24",
              cornerRadius: 6,
              border: { color: ember, widthPt: 1.25, dash: "solid", opacity: 60 },
            }),
            shape(d, "roundRect", 0.06, 0.68, 0.88, 0.17, {
              fillColor: "#1E1E24",
              cornerRadius: 6,
              border: { color: ember, widthPt: 1.25, dash: "solid", opacity: 60 },
            }),
            txt(d, 0.1, 0.275, 0.8, 0.14, "01   Speak truth with bold humility", {
              font: "Montserrat SemiBold",
              size: 23,
              bold: true,
              color: "#FFF7ED",
              valign: "ctr",
            }),
            txt(d, 0.1, 0.485, 0.8, 0.14, "02   Stand beside friends who feel unseen", {
              font: "Montserrat SemiBold",
              size: 23,
              bold: true,
              color: "#FFF7ED",
              valign: "ctr",
            }),
            txt(d, 0.1, 0.695, 0.8, 0.14, "03   Stay rooted in Scripture every morning", {
              font: "Montserrat SemiBold",
              size: 23,
              bold: true,
              color: "#FFF7ED",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "rect", 0.0, 0.82, 1.0, 0.18, { fillColor: copper }),
            txt(d, 0.1, 0.22, 0.8, 0.34, "\"Don't let anyone look down on you because you are young.\"", {
              font: "Montserrat Black",
              size: 36,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.2,
            }),
            txt(d, 0.1, 0.6, 0.8, 0.1, "1 Timothy 4:12", {
              font: "Montserrat SemiBold",
              size: 20,
              bold: true,
              color: ember,
              align: "ctr",
              valign: "ctr",
            }),
            txt(d, 0.1, 0.84, 0.8, 0.12, "SET AN EXAMPLE IN SPEECH, CONDUCT, LOVE & FAITH", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
              letterSpacing: 2.5,
            }),
          ],
        },
      ];
    }),
  },

  // 10. Harvest (warm) — Espresso & warm ochre-olive tones, warm framed cream cards
  {
    id: "harvest",
    name: "Harvest",
    category: "warm",
    tagline: "Earthy espresso and warm ochre with cream content cards",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#261B12" };
      const ochre = "#D99B26";
      const cream = "#FAF3E4";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.08, 0.16, 0.84, 0.68, {
              fillColor: cream,
              cornerRadius: 8,
              border: { color: ochre, widthPt: 2.5, dash: "solid" },
              shadow: true,
            }),
            txt(d, 0.14, 0.24, 0.72, 0.08, "AUTUMN THANKSGIVING", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: "#9A5B13",
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3.5,
            }),
            txt(d, 0.14, 0.34, 0.72, 0.26, "A Season of Generous Gratitude", {
              font: "Caladea",
              size: 44,
              bold: true,
              color: "#261B12",
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.12,
            }),
            hLine(d, 0.36, 0.64, 0.28, ochre, 2.5),
            txt(d, 0.14, 0.68, 0.72, 0.09, "2 Corinthians 9:6–11", {
              font: "Open Sans",
              size: 20,
              color: "#5E4836",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            txt(d, 0.08, 0.09, 0.84, 0.12, "Sowing What Endures", {
              font: "Caladea",
              size: 36,
              bold: true,
              color: cream,
              valign: "ctr",
            }),
            shape(d, "roundRect", 0.08, 0.25, 0.84, 0.6, {
              fillColor: cream,
              cornerRadius: 8,
              border: { color: ochre, widthPt: 2, dash: "solid" },
            }),
            txt(
              d,
              0.12,
              0.3,
              0.76,
              0.5,
              "• God supplies both the seed to sow and the bread to share\n• Cheerful generosity builds gratitude across every table\n• Every act of kindness yields a harvest of thanksgiving",
              {
                font: "Open Sans",
                size: 23,
                color: "#261B12",
                valign: "ctr",
                lineSpacing: 1.55,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            hLine(d, 0.15, 0.22, 0.7, ochre, 1.5),
            txt(d, 0.14, 0.3, 0.72, 0.3, "\"Thanks be to God for His indescribable gift!\"", {
              font: "Caladea",
              size: 38,
              bold: true,
              color: cream,
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.25,
            }),
            hLine(d, 0.15, 0.66, 0.7, ochre, 1.5),
            txt(d, 0.14, 0.72, 0.72, 0.08, "2 Corinthians 9:15", {
              font: "Open Sans",
              size: 19,
              color: ochre,
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 11. Solstice (vibrant) — Deep ocean navy with coral-amber split panel
  {
    id: "solstice",
    name: "Solstice",
    category: "vibrant",
    tagline: "Deep ocean navy with sunlit coral asymmetric split",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#081C30" };
      const coral = "#FB7185";
      const amber = "#FBBF24";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "rect", 0.62, 0.0, 0.38, 1.0, { fillColor: "#112D4E" }),
            shape(d, "rect", 0.62, 0.0, 0.012, 1.0, { fillColor: coral }),
            shape(d, "ellipse", 0.71, 0.32, 0.2, 0.36, {
              fillColor: amber,
              fillOpacity: 90,
              shadow: true,
            }),
            txt(d, 0.07, 0.22, 0.5, 0.08, "MISSION & OUTREACH", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: coral,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            txt(d, 0.07, 0.32, 0.5, 0.3, "Hope Reaching Every Street", {
              font: "Montserrat Black",
              size: 44,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
              lineSpacing: 1.1,
            }),
            txt(d, 0.07, 0.66, 0.5, 0.1, "Matthew 5:14–16  •  Community Serve Day", {
              font: "Open Sans",
              size: 19,
              color: "#BAE6FD",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            txt(d, 0.07, 0.09, 0.86, 0.12, "How Our City Feels the Gospel", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            shape(d, "roundRect", 0.07, 0.26, 0.41, 0.58, {
              fillColor: "#102A45",
              cornerRadius: 10,
              border: { color: coral, widthPt: 1.5, dash: "solid" },
            }),
            shape(d, "roundRect", 0.52, 0.26, 0.41, 0.58, {
              fillColor: "#102A45",
              cornerRadius: 10,
              border: { color: amber, widthPt: 1.5, dash: "solid" },
            }),
            txt(
              d,
              0.1,
              0.31,
              0.35,
              0.48,
              "PRESENCE\n\nShow up consistently in neighborhoods, schools, and local workplaces.",
              {
                font: "Open Sans",
                size: 21,
                color: "#F8FAFC",
                valign: "t",
                lineSpacing: 1.4,
              },
            ),
            txt(
              d,
              0.55,
              0.31,
              0.35,
              0.48,
              "COMPASSION\n\nMeet tangible needs joyfully so every person sees Christ's heart.",
              {
                font: "Open Sans",
                size: 21,
                color: "#F8FAFC",
                valign: "t",
                lineSpacing: 1.4,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "rect", 0.0, 0.0, 1.0, 0.025, { fillColor: coral }),
            shape(d, "rect", 0.0, 0.975, 1.0, 0.025, { fillColor: amber }),
            txt(d, 0.12, 0.26, 0.76, 0.28, "You Are the Light of the World", {
              font: "Montserrat Black",
              size: 42,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.15,
            }),
            hLine(d, 0.38, 0.59, 0.24, amber, 2.5),
            txt(d, 0.14, 0.64, 0.72, 0.1, "Sign up to serve this Saturday at 8:00 AM", {
              font: "Open Sans",
              size: 21,
              color: "#E0F2FE",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 12. Vesper (dark) — Twilight indigo-plum with corner brackets & vertical editorial split
  {
    id: "vesper",
    name: "Vesper",
    category: "dark",
    tagline: "Twilight indigo-plum with corner brackets and vertical split",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = {
        kind: "gradient",
        color1: "#141026",
        color2: "#261E45",
        angle: 140,
      };
      const pearl = "#F8F7FC";
      const roseSilver = "#C8B6E2";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            // Top-left L corner bracket
            shape(d, "rect", 0.07, 0.11, 0.12, 0.008, { fillColor: roseSilver, fillOpacity: 85 }),
            shape(d, "rect", 0.07, 0.11, 0.006, 0.18, { fillColor: roseSilver, fillOpacity: 85 }),
            // Bottom-right L corner bracket
            shape(d, "rect", 0.81, 0.882, 0.12, 0.008, { fillColor: roseSilver, fillOpacity: 85 }),
            shape(d, "rect", 0.924, 0.71, 0.006, 0.18, { fillColor: roseSilver, fillOpacity: 85 }),
            txt(d, 0.13, 0.23, 0.74, 0.08, "EVENING VESPERS", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: roseSilver,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 4,
            }),
            txt(d, 0.13, 0.34, 0.74, 0.26, "Peace as the Day Closes", {
              font: "Caladea",
              size: 48,
              bold: true,
              color: pearl,
              align: "ctr",
              valign: "ctr",
            }),
            hLine(d, 0.34, 0.64, 0.32, roseSilver, 2, "dot", 90),
            txt(d, 0.13, 0.69, 0.74, 0.09, "Psalm 4:8  •  Evening Prayer & Hymns", {
              font: "Open Sans",
              size: 19,
              color: "#E2DFF0",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            txt(d, 0.08, 0.12, 0.4, 0.12, "Evening Examen", {
              font: "Caladea",
              size: 36,
              bold: true,
              color: pearl,
              valign: "ctr",
            }),
            txt(
              d,
              0.08,
              0.28,
              0.39,
              0.52,
              "\"Be still before the Lord and wait patiently for Him.\"\n\nLet go of today's noise and rest in His faithfulness.",
              {
                font: "Caladea",
                size: 24,
                italic: true,
                color: roseSilver,
                valign: "ctr",
                lineSpacing: 1.4,
              },
            ),
            shape(d, "rect", 0.5, 0.15, 0.004, 0.7, { fillColor: roseSilver, fillOpacity: 50 }),
            txt(
              d,
              0.54,
              0.24,
              0.38,
              0.58,
              "• Where did I notice God's kindness today?\n\n• What worry can I place into His hands tonight?\n\n• Who needs my grace tomorrow morning?",
              {
                font: "Open Sans",
                size: 22,
                color: pearl,
                valign: "ctr",
                lineSpacing: 1.42,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.14, 0.21, 0.72, 0.58, {
              fillColor: "#1D1736",
              fillOpacity: 82,
              cornerRadius: 8,
              border: { color: roseSilver, widthPt: 1.5, dash: "dot", opacity: 80 },
            }),
            txt(
              d,
              0.18,
              0.29,
              0.64,
              0.26,
              "\"In peace I will lie down and sleep, for You alone make me dwell in safety.\"",
              {
                font: "Caladea",
                size: 31,
                italic: true,
                color: pearl,
                align: "ctr",
                valign: "ctr",
                lineSpacing: 1.3,
              },
            ),
            hLine(d, 0.35, 0.6, 0.3, roseSilver, 1.5, "dot", 85),
            txt(d, 0.18, 0.65, 0.64, 0.08, "Psalm 4:8  •  Grace & Rest", {
              font: "Open Sans",
              size: 18,
              color: roseSilver,
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 13. Cedar (warm) — Warm walnut-espresso canvas, linen content boxes, brass sidebars
  {
    id: "cedar",
    name: "Cedar",
    category: "warm",
    tagline: "Warm walnut espresso with linen panels and brass accents",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#231915" };
      const brass = "#C89D54";
      const linen = "#F5ECE0";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "rect", 0.06, 0.18, 0.014, 0.64, { fillColor: brass }),
            txt(d, 0.1, 0.2, 0.8, 0.08, "FAMILY & DISCIPLESHIP", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: brass,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            txt(d, 0.1, 0.3, 0.8, 0.28, "Building a Household of Faith", {
              font: "Caladea",
              size: 48,
              bold: true,
              color: linen,
              valign: "ctr",
              lineSpacing: 1.1,
            }),
            hLine(d, 0.1, 0.62, 0.28, brass, 2),
            txt(d, 0.1, 0.67, 0.8, 0.1, "Deuteronomy 6:4–9  •  Sunday Teaching", {
              font: "Open Sans",
              size: 20,
              color: "#D6C4B4",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            txt(d, 0.07, 0.09, 0.86, 0.12, "Daily Rhythms Around the Table", {
              font: "Caladea",
              size: 35,
              bold: true,
              color: linen,
              valign: "ctr",
            }),
            shape(d, "roundRect", 0.07, 0.26, 0.86, 0.6, {
              fillColor: linen,
              cornerRadius: 6,
              border: { color: brass, widthPt: 2, dash: "solid" },
            }),
            shape(d, "rect", 0.07, 0.26, 0.015, 0.6, { fillColor: brass }),
            txt(
              d,
              0.12,
              0.31,
              0.77,
              0.5,
              "• Talk openly about God's goodness in ordinary moments\n• Pray together before meals, decisions, and bedtime\n• Model forgiveness quickly so home feels like grace",
              {
                font: "Open Sans",
                size: 23,
                color: "#231915",
                valign: "ctr",
                lineSpacing: 1.55,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.12, 0.2, 0.76, 0.6, {
              fillColor: "#31231D",
              cornerRadius: 8,
              border: { color: brass, widthPt: 1.75, dash: "solid" },
            }),
            txt(d, 0.16, 0.28, 0.68, 0.26, "\"As for me and my house, we will serve the Lord.\"", {
              font: "Caladea",
              size: 36,
              bold: true,
              color: linen,
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.25,
            }),
            hLine(d, 0.36, 0.59, 0.28, brass, 2),
            txt(d, 0.16, 0.64, 0.68, 0.09, "Joshua 24:15", {
              font: "Open Sans",
              size: 19,
              color: brass,
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 14. Glacier (light) — Crisp mist-white to icy sky gradient, arctic-navy type, frosted panels
  {
    id: "glacier",
    name: "Glacier",
    category: "light",
    tagline: "Mist-white to icy sky gradient with crisp navy type",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = {
        kind: "gradient",
        color1: "#F8FAFC",
        color2: "#DCEEFB",
        angle: 150,
      };
      const navy = "#0C2D48";
      const sky = "#0284C7";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.08, 0.18, 0.84, 0.64, {
              fillColor: "#FFFFFF",
              fillOpacity: 82,
              cornerRadius: 12,
              border: { color: "#BAE6FD", widthPt: 1.5, dash: "solid" },
              shadow: true,
            }),
            txt(d, 0.14, 0.24, 0.72, 0.08, "BAPTISM & RENEWAL", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: sky,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3.5,
            }),
            txt(d, 0.14, 0.34, 0.72, 0.26, "Washed Clean, Made New", {
              font: "Montserrat Black",
              size: 46,
              bold: true,
              color: navy,
              align: "ctr",
              valign: "ctr",
            }),
            hLine(d, 0.38, 0.63, 0.24, sky, 2.5),
            txt(d, 0.14, 0.67, 0.72, 0.09, "2 Corinthians 5:17  •  Morning Celebration", {
              font: "Open Sans",
              size: 20,
              color: "#334155",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            txt(d, 0.08, 0.09, 0.84, 0.12, "What Baptism Declares", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: navy,
              valign: "ctr",
            }),
            shape(d, "roundRect", 0.08, 0.26, 0.84, 0.6, {
              fillColor: "#FFFFFF",
              fillOpacity: 86,
              cornerRadius: 10,
              border: { color: "#93C5FD", widthPt: 1.25, dash: "solid" },
              shadow: true,
            }),
            txt(
              d,
              0.12,
              0.31,
              0.76,
              0.5,
              "• The old life of shame is buried with Christ\n• Raised to walk in a brand-new life of freedom\n• Welcomed publicly into God's forever family",
              {
                font: "Open Sans",
                size: 23,
                color: navy,
                valign: "ctr",
                lineSpacing: 1.55,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.15, 0.22, 0.7, 0.56, {
              fillColor: "#FFFFFF",
              fillOpacity: 88,
              cornerRadius: 12,
              border: { color: sky, widthPt: 2, dash: "solid" },
              shadow: true,
            }),
            txt(d, 0.19, 0.29, 0.62, 0.24, "The Old Has Gone, The New Is Here", {
              font: "Montserrat Black",
              size: 36,
              bold: true,
              color: navy,
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.18,
            }),
            txt(d, 0.19, 0.59, 0.62, 0.1, "We rejoice with everyone stepping forward today!", {
              font: "Open Sans",
              size: 19,
              color: sky,
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 15. Crimson (vibrant) — Dramatic onyx-black with ruby-crimson architectural bands
  {
    id: "crimson",
    name: "Crimson",
    category: "vibrant",
    tagline: "Onyx black with bold ruby crimson conference stripes",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#09090B" };
      const ruby = "#E11D48";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "rect", 0.0, 0.0, 0.045, 1.0, { fillColor: ruby }),
            shape(d, "rect", 0.06, 0.0, 0.012, 1.0, { fillColor: ruby, fillOpacity: 60 }),
            txt(d, 0.12, 0.24, 0.8, 0.08, "LEADERSHIP CONFERENCE", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: "#FDA4AF",
              allCaps: true,
              letterSpacing: 3.5,
              valign: "ctr",
            }),
            txt(d, 0.12, 0.34, 0.8, 0.26, "Courageous Servant Hearts", {
              font: "Montserrat Black",
              size: 48,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
              lineSpacing: 1.08,
            }),
            hLine(d, 0.12, 0.64, 0.24, ruby, 3),
            txt(d, 0.12, 0.69, 0.8, 0.1, "Mark 10:43–45  •  Vision & Ministry Session", {
              font: "Open Sans",
              size: 20,
              color: "#A1A1AA",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            shape(d, "rect", 0.06, 0.1, 0.014, 0.1, { fillColor: ruby }),
            txt(d, 0.09, 0.09, 0.85, 0.12, "Kingdom Culture Principles", {
              font: "Montserrat Black",
              size: 32,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            shape(d, "rect", 0.06, 0.27, 0.88, 0.58, {
              fillColor: "#18181B",
              border: { color: "#27272A", widthPt: 1.5, dash: "solid" },
            }),
            txt(
              d,
              0.1,
              0.32,
              0.8,
              0.48,
              "01  Serve first when nobody is watching\n02  Protect unity across every team and ministry\n03  Keep Jesus at the center of every plan",
              {
                font: "Open Sans",
                size: 24,
                color: "#F4F4F5",
                valign: "ctr",
                lineSpacing: 1.55,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "rect", 0.1, 0.2, 0.8, 0.6, {
              fillColor: "#18181B",
              border: { color: ruby, widthPt: 2, dash: "solid" },
              shadow: true,
            }),
            txt(d, 0.15, 0.29, 0.7, 0.26, "Greater Love Has No One Than This", {
              font: "Montserrat Black",
              size: 38,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.18,
            }),
            hLine(d, 0.36, 0.59, 0.28, ruby, 2.5),
            txt(d, 0.15, 0.64, 0.7, 0.09, "John 15:13  •  Serve One Another in Love", {
              font: "Open Sans",
              size: 19,
              color: "#FDA4AF",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 16. Olive (light) — Muted sage-stone light canvas, deep charcoal text, refined borders
  {
    id: "olive",
    name: "Olive",
    category: "light",
    tagline: "Soft sage-stone light canvas with charcoal editorial style",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#EEF1EB" };
      const moss = "#3F5A45";
      const charcoal = "#1F2922";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "rect", 0.06, 0.08, 0.88, 0.84, {
              fillColor: null,
              border: { color: moss, widthPt: 1.5, dash: "solid", opacity: 50 },
            }),
            txt(d, 0.12, 0.24, 0.76, 0.08, "RENEWED MIND", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: moss,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3.5,
            }),
            txt(d, 0.12, 0.34, 0.76, 0.26, "The Fruit of a Gentle Spirit", {
              font: "Caladea",
              size: 46,
              bold: true,
              color: charcoal,
              align: "ctr",
              valign: "ctr",
            }),
            hLine(d, 0.38, 0.63, 0.24, moss, 2),
            txt(d, 0.14, 0.67, 0.72, 0.09, "Galatians 5:22–25  •  Sunday Teaching", {
              font: "Open Sans",
              size: 20,
              color: "#4B5E50",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            txt(d, 0.08, 0.1, 0.84, 0.12, "Grown by the Spirit", {
              font: "Caladea",
              size: 36,
              bold: true,
              color: charcoal,
              valign: "ctr",
            }),
            shape(d, "roundRect", 0.08, 0.26, 0.84, 0.6, {
              fillColor: "#F9FBF7",
              cornerRadius: 8,
              border: { color: "#B7C4B4", widthPt: 1.5, dash: "solid" },
            }),
            txt(
              d,
              0.12,
              0.31,
              0.76,
              0.5,
              "• Love, joy, and peace are fruit — not forced performance\n• Patience and kindness shine brightest under pressure\n• Stay in step with the Spirit in small daily choices",
              {
                font: "Open Sans",
                size: 23,
                color: charcoal,
                valign: "ctr",
                lineSpacing: 1.55,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.14, 0.2, 0.72, 0.6, {
              fillColor: "#F9FBF7",
              cornerRadius: 10,
              border: { color: moss, widthPt: 1.75, dash: "solid" },
            }),
            txt(d, 0.18, 0.28, 0.64, 0.26, "Keep in Step With the Spirit", {
              font: "Caladea",
              size: 38,
              bold: true,
              color: charcoal,
              align: "ctr",
              valign: "ctr",
            }),
            hLine(d, 0.36, 0.58, 0.28, moss, 2),
            txt(d, 0.18, 0.63, 0.64, 0.09, "Galatians 5:25", {
              font: "Open Sans",
              size: 19,
              color: moss,
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 17. Beacon (vibrant) — Electric cobalt-to-royal blue gradient, warm yellow highlight rules
  {
    id: "beacon",
    name: "Beacon",
    category: "vibrant",
    tagline: "Royal cobalt gradient with bold white & sunlit yellow rules",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = {
        kind: "gradient",
        color1: "#1D4ED8",
        color2: "#0F172A",
        angle: 135,
      };
      const yellow = "#FACC15";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "rect", 0.08, 0.22, 0.1, 0.015, { fillColor: yellow }),
            txt(d, 0.08, 0.26, 0.84, 0.08, "SUNDAY GATHERING", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: yellow,
              allCaps: true,
              letterSpacing: 3.5,
              valign: "ctr",
            }),
            txt(d, 0.08, 0.36, 0.84, 0.26, "Anchored in Unshakable Hope", {
              font: "Montserrat Black",
              size: 48,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
              lineSpacing: 1.08,
            }),
            txt(d, 0.08, 0.66, 0.84, 0.1, "Hebrews 6:19  •  Welcome Home", {
              font: "Open Sans",
              size: 21,
              color: "#DBEAFE",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            txt(d, 0.07, 0.09, 0.86, 0.12, "Why Our Anchor Holds", {
              font: "Montserrat Black",
              size: 32,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            hLine(d, 0.07, 0.22, 0.25, yellow, 3),
            shape(d, "roundRect", 0.07, 0.28, 0.86, 0.58, {
              fillColor: "#0B1633",
              fillOpacity: 62,
              cornerRadius: 10,
              border: { color: "#60A5FA", widthPt: 1.25, dash: "solid", opacity: 50 },
              shadow: true,
            }),
            txt(
              d,
              0.11,
              0.33,
              0.78,
              0.48,
              "• Anchored not in changing circumstances, but in Christ\n• Steady courage when storms arrive unexpectedly\n• Joyful confidence that God keeps every promise",
              {
                font: "Open Sans",
                size: 23,
                color: "#F8FAFC",
                valign: "ctr",
                lineSpacing: 1.55,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.14, 0.2, 0.72, 0.6, {
              fillColor: "#0B1633",
              fillOpacity: 70,
              cornerRadius: 12,
              border: { color: yellow, widthPt: 2, dash: "solid" },
              shadow: true,
            }),
            txt(d, 0.18, 0.28, 0.64, 0.26, "Firm and Secure for the Soul", {
              font: "Montserrat Black",
              size: 38,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            hLine(d, 0.36, 0.58, 0.28, yellow, 2.5),
            txt(d, 0.18, 0.63, 0.64, 0.09, "Hebrews 6:19  •  Have a Blessed Week", {
              font: "Open Sans",
              size: 19,
              color: "#FEF08A",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 18. Linen (light) — Warm sand canvas, deep bronze-slate typography, minimal card boxes
  {
    id: "linen",
    name: "Linen",
    category: "light",
    tagline: "Warm sand linen with bronze-slate minimalist cards",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#EFEAE1" };
      const bronze = "#7C5836";
      const slate = "#2B2623";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            txt(d, 0.09, 0.22, 0.82, 0.08, "TEACHING SERIES", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: bronze,
              allCaps: true,
              letterSpacing: 3.5,
              valign: "ctr",
            }),
            txt(d, 0.09, 0.32, 0.82, 0.28, "Simple Faith, Deep Joy", {
              font: "Montserrat",
              size: 48,
              bold: true,
              color: slate,
              valign: "ctr",
            }),
            hLine(d, 0.09, 0.63, 0.82, "#C6B7A4", 1.5),
            txt(d, 0.09, 0.67, 0.82, 0.09, "Philippians 4:4–9  •  Morning Service", {
              font: "Open Sans",
              size: 20,
              color: "#5E544C",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            txt(d, 0.08, 0.09, 0.84, 0.12, "Guarding Heart & Mind", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: slate,
              valign: "ctr",
            }),
            shape(d, "roundRect", 0.08, 0.26, 0.84, 0.6, {
              fillColor: "#FAF7F2",
              cornerRadius: 8,
              border: { color: "#D6C9B8", widthPt: 1.25, dash: "solid" },
            }),
            txt(
              d,
              0.12,
              0.31,
              0.76,
              0.5,
              "01  Replace worry with honest prayer\n02  Begin every request with gratitude\n03  Dwell on whatever is true, noble, and lovely",
              {
                font: "Open Sans",
                size: 23,
                color: slate,
                valign: "ctr",
                lineSpacing: 1.55,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "roundRect", 0.15, 0.22, 0.7, 0.56, {
              fillColor: "#FAF7F2",
              cornerRadius: 10,
              border: { color: bronze, widthPt: 1.5, dash: "solid" },
            }),
            txt(d, 0.19, 0.29, 0.62, 0.25, "The Peace of God Will Guard Your Hearts", {
              font: "Montserrat",
              size: 34,
              bold: true,
              color: slate,
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.2,
            }),
            hLine(d, 0.38, 0.58, 0.24, bronze, 2),
            txt(d, 0.19, 0.63, 0.62, 0.09, "Philippians 4:7", {
              font: "Open Sans",
              size: 19,
              color: bronze,
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 19. Nebula (dark) — Midnight cosmos with subtle corner orbs, top gold pill & dual-tone worship bars
  {
    id: "nebula",
    name: "Nebula",
    category: "dark",
    tagline: "Midnight cosmos with subtle violet orbs & starlight gold",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = {
        kind: "gradient",
        color1: "#09071C",
        color2: "#1E1042",
        angle: 130,
      };
      const orchid = "#E879F9";
      const starGold = "#FBBF24";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            shape(d, "ellipse", 0.68, -0.1, 0.4, 0.68, {
              fillColor: "#7E22CE",
              fillOpacity: 16,
            }),
            shape(d, "ellipse", -0.1, 0.58, 0.36, 0.56, {
              fillColor: "#BE185D",
              fillOpacity: 12,
            }),
            shape(d, "roundRect", 0.08, 0.18, 0.24, 0.065, {
              fillColor: starGold,
              cornerRadius: 20,
            }),
            txt(d, 0.08, 0.18, 0.24, 0.065, "WORSHIP NIGHT", {
              font: "Montserrat Black",
              size: 13,
              bold: true,
              color: "#09071C",
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 2,
            }),
            txt(d, 0.08, 0.29, 0.8, 0.3, "Worthy Is the Lamb", {
              font: "Montserrat Black",
              size: 54,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
              lineSpacing: 1.05,
            }),
            hLine(d, 0.08, 0.63, 0.24, orchid, 3),
            txt(d, 0.08, 0.68, 0.8, 0.1, "Revelation 5:12  •  Praise & Adoration", {
              font: "Open Sans",
              size: 21,
              color: "#E9D5FF",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            shape(d, "rect", 0.0, 0.0, 1.0, 0.21, { fillColor: "#150B33", fillOpacity: 90 }),
            hLine(d, 0.0, 0.21, 1.0, starGold, 2),
            txt(d, 0.08, 0.04, 0.84, 0.13, "JOIN HEAVEN'S SONG", {
              font: "Montserrat Black",
              size: 32,
              bold: true,
              color: "#FFFFFF",
              allCaps: true,
              letterSpacing: 2,
              valign: "ctr",
            }),
            shape(d, "roundRect", 0.08, 0.28, 0.84, 0.58, {
              fillColor: "#0D0A26",
              fillOpacity: 82,
              cornerRadius: 12,
              border: { color: "#A855F7", widthPt: 1.25, dash: "solid", opacity: 50 },
              shadow: true,
            }),
            txt(
              d,
              0.12,
              0.33,
              0.76,
              0.48,
              "• Lift your eyes above every distraction tonight\n• Sing with gratitude for His redeeming love\n• Welcome the Holy Spirit to refresh every heart",
              {
                font: "Open Sans",
                size: 23,
                color: "#FFFFFF",
                valign: "ctr",
                lineSpacing: 1.55,
              },
            ),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            hLine(d, 0.22, 0.22, 0.56, orchid, 2.5),
            txt(d, 0.12, 0.27, 0.76, 0.08, "WORTHY FOREVER", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: starGold,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 4,
            }),
            txt(d, 0.12, 0.36, 0.76, 0.26, "To Him Be Blessing & Honor Forever", {
              font: "Montserrat Black",
              size: 40,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.16,
            }),
            hLine(d, 0.22, 0.67, 0.56, starGold, 2.5),
            txt(d, 0.12, 0.72, 0.76, 0.09, "Revelation 5:13  •  Amen", {
              font: "Open Sans",
              size: 19,
              color: "#F3E8FF",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 20. Monolith (dark) — Ultra-minimalist Swiss high-contrast black & stark white with sharp rule lines
  {
    id: "monolith",
    name: "Monolith",
    category: "dark",
    tagline: "Swiss stark black and pure white with razor-sharp rules",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#000000" };
      const white = "#FFFFFF";
      const muted = "#A1A1AA";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            hLine(d, 0.07, 0.14, 0.86, white, 1.5),
            txt(d, 0.07, 0.18, 0.86, 0.07, "00  /  FOUNDATIONS", {
              font: "Montserrat SemiBold",
              size: 13,
              bold: true,
              color: muted,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            txt(d, 0.07, 0.3, 0.86, 0.32, "Christ Alone,\nOur Cornerstone", {
              font: "Montserrat Black",
              size: 52,
              bold: true,
              color: white,
              valign: "ctr",
              lineSpacing: 1.05,
            }),
            hLine(d, 0.07, 0.72, 0.86, white, 1, "solid", 35),
            txt(d, 0.07, 0.76, 0.86, 0.09, "Ephesians 2:19–22  •  Teaching Series", {
              font: "Open Sans",
              size: 19,
              color: muted,
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            txt(d, 0.07, 0.1, 0.86, 0.12, "CORE CONVICTIONS", {
              font: "Montserrat Black",
              size: 32,
              bold: true,
              color: white,
              allCaps: true,
              letterSpacing: 2,
              valign: "ctr",
            }),
            hLine(d, 0.07, 0.25, 0.86, white, 1.75),
            txt(
              d,
              0.07,
              0.31,
              0.86,
              0.52,
              "1.  Scripture is our final authority for faith and life.\n\n2.  Grace through faith reconciles us completely to God.\n\n3.  Every believer is called to love, witness, and serve.",
              {
                font: "Open Sans",
                size: 24,
                color: "#F4F4F5",
                valign: "t",
                lineSpacing: 1.4,
              },
            ),
            hLine(d, 0.07, 0.87, 0.86, white, 1, "solid", 30),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            shape(d, "rect", 0.08, 0.18, 0.84, 0.64, {
              fillColor: null,
              border: { color: white, widthPt: 2, dash: "solid" },
            }),
            txt(d, 0.13, 0.27, 0.74, 0.3, "\"In Him the whole building is joined together and rises to become a holy temple.\"", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: white,
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.25,
            }),
            hLine(d, 0.38, 0.63, 0.24, white, 1.5),
            txt(d, 0.13, 0.68, 0.74, 0.08, "EPHESIANS 2:21", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: muted,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },
];

export const DECK_TEMPLATES: readonly DeckTemplate[] = [
  ...BASE_DECK_TEMPLATES,
  ...EXTRA_DECK_TEMPLATES,
];

export function createEmptyBaseModel(
  width: number,
  height: number,
  bg: EditableSlideBackground,
): SlideModel {
  return {
    width,
    height,
    background:
      bg.kind === "solid"
        ? { kind: "solid", color: bg.color }
        : bg.kind === "gradient"
          ? {
              kind: "linear",
              angle: bg.angle,
              scaled: true,
              stops: [
                { pos: 0, color: bg.color1 },
                { pos: 1, color: bg.color2 },
              ],
            }
          : bg.kind === "image"
            ? {
                kind: "image",
                image: { part: bg.dataUrl, crop: null, fill: null, alpha: 1, effects: [] },
                mode: "stretch",
              }
            : { kind: "solid", color: "#0F172A" },
    elements: [],
    fonts: [],
  };
}

export function buildEditableSlideFromTemplate(
  spec: DeckTemplateSlideSpec,
  width: number,
  height: number,
  nextUid: (prefix: string) => string,
): EditableSlide {
  const bg: EditableSlideBackground =
    spec.background.kind === "gradient"
      ? { ...spec.background }
      : spec.background.kind === "image"
        ? { ...spec.background }
        : spec.background.kind === "solid"
          ? { ...spec.background }
          : { kind: "solid", color: "#0F172A" };

  return {
    uid: nextUid("slide"),
    sourcePart: null,
    baseModel: createEmptyBaseModel(width, height, bg),
    elements: spec.elements.map((el) => ({
      ...el,
      id: nextUid("el"),
      border: el.border ? { ...el.border } : null,
    })),
    deletedXmlIds: [],
    backgroundOverride: bg,
  };
}
