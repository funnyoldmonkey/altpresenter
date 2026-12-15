import type { DeckTemplate } from "./deck-templates";
import { makeThreeSlides, tplHLine, tplShape, tplTxt } from "./deck-templates-helpers";
import type { EditableSlideBackground } from "./types/deck-editor";

export const EXTRA_DECK_TEMPLATES: readonly DeckTemplate[] = [
  // =========================================================================
  // DARK (8 new: Nocturne, Basalt, Ebony, Eclipse, Velvet, Abyss, Iron, Shadow)
  // =========================================================================

  // 21. Nocturne (dark) — Midnight slate with silver architectural frame
  {
    id: "nocturne",
    name: "Nocturne",
    category: "dark",
    tagline: "Midnight slate with silver hairline frame — evening worship & prayer",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "gradient", color1: "#080D1A", color2: "#121C33", angle: 160 };
      const silver = "#CBD5E1";
      const soft = "#94A3B8";
      const card = "#0F172A";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.06, 0.1, 0.88, 0.8, {
              fillColor: null,
              border: { color: silver, widthPt: 1, dash: "solid", opacity: 45 },
            }),
            tplTxt(d, 0.14, 0.24, 0.72, 0.08, "EVENING PRAYER & WORSHIP", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: silver,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3.5,
            }),
            tplTxt(d, 0.12, 0.34, 0.76, 0.24, "Stillness Before the Throne", {
              font: "Caladea",
              size: 46,
              bold: true,
              color: "#F8FAFC",
              align: "ctr",
              valign: "ctr",
            }),
            tplHLine(d, 0.4, 0.62, 0.2, silver, 1.5, "solid", 70),
            tplTxt(d, 0.14, 0.67, 0.72, 0.1, "Psalm 46:10  •  Evening Gathering", {
              font: "Open Sans",
              size: 19,
              color: soft,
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
            tplTxt(d, 0.08, 0.09, 0.84, 0.07, "MEDITATION", {
              font: "Montserrat SemiBold",
              size: 13,
              bold: true,
              color: soft,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            tplTxt(d, 0.08, 0.16, 0.84, 0.13, "Quiet Hearts Hear His Voice", {
              font: "Caladea",
              size: 34,
              bold: true,
              color: "#F8FAFC",
              valign: "ctr",
            }),
            tplHLine(d, 0.08, 0.31, 0.84, silver, 1, "solid", 40),
            tplShape(d, "roundRect", 0.08, 0.35, 0.84, 0.52, {
              fillColor: card,
              fillOpacity: 80,
              cornerRadius: 6,
              border: { color: silver, widthPt: 1, dash: "solid", opacity: 35 },
            }),
            tplTxt(d, 0.12, 0.4, 0.76, 0.42, "1. Release today's worries into God's hands\n2. Pray through Scripture with unhurried faith\n3. Rest in His unfailing peace tonight", {
              font: "Open Sans",
              size: 22,
              color: "#E2E8F0",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplHLine(d, 0.32, 0.26, 0.36, silver, 1.5, "solid", 55),
            tplTxt(d, 0.12, 0.32, 0.76, 0.28, "\"Be still, and know that I am God.\"", {
              font: "Caladea",
              size: 36,
              italic: true,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplHLine(d, 0.32, 0.64, 0.36, silver, 1.5, "solid", 55),
            tplTxt(d, 0.12, 0.69, 0.76, 0.09, "PSALM 46:10", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: soft,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 22. Basalt (dark) — Volcanic charcoal with stacked stone cards & copper vertical rule
  {
    id: "basalt",
    name: "Basalt",
    category: "dark",
    tagline: "Matte charcoal stone cards with copper rule — apologetics & teaching",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#141414" };
      const card = "#202022";
      const copper = "#E07A48";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.06, 0.18, 0.014, 0.64, { fillColor: copper }),
            tplTxt(d, 0.11, 0.2, 0.8, 0.08, "TEACHING & APOLOGETICS", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: copper,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            tplTxt(d, 0.11, 0.3, 0.82, 0.26, "Built on an Unshakable Rock", {
              font: "Montserrat Black",
              size: 46,
              bold: true,
              color: "#FAFAFA",
              valign: "ctr",
            }),
            tplTxt(d, 0.11, 0.6, 0.8, 0.14, "Foundations of Biblical Faith  •  Doctrine Series", {
              font: "Source Sans 3",
              size: 21,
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
            tplTxt(d, 0.06, 0.08, 0.88, 0.12, "Key Scriptural Pillars", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: "#FAFAFA",
              valign: "ctr",
            }),
            tplHLine(d, 0.06, 0.22, 0.16, copper, 3),
            tplShape(d, "roundRect", 0.06, 0.27, 0.88, 0.27, {
              fillColor: card,
              cornerRadius: 4,
              border: { color: "#3F3F46", widthPt: 1, dash: "solid" },
            }),
            tplTxt(d, 0.09, 0.3, 0.82, 0.21, "Truth Anchored in Scripture — 2 Timothy 3:16\nEvery teaching is tested against the whole counsel of God.", {
              font: "Source Sans 3",
              size: 21,
              color: "#E4E4E7",
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.06, 0.58, 0.88, 0.27, {
              fillColor: card,
              cornerRadius: 4,
              border: { color: "#3F3F46", widthPt: 1, dash: "solid" },
            }),
            tplTxt(d, 0.09, 0.61, 0.82, 0.21, "Faith with Clarity and Grace — 1 Peter 3:15\nAlways ready to answer with gentleness and reverence.", {
              font: "Source Sans 3",
              size: 21,
              color: "#E4E4E7",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.1, 0.22, 0.8, 0.56, {
              fillColor: card,
              cornerRadius: 6,
              border: { color: copper, widthPt: 2, dash: "solid" },
            }),
            tplTxt(d, 0.15, 0.29, 0.7, 0.28, "Therefore everyone who hears these words and puts them into practice is like a wise man who built his house on the rock.", {
              font: "Montserrat",
              size: 26,
              bold: true,
              color: "#FAFAFA",
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.25,
            }),
            tplTxt(d, 0.15, 0.63, 0.7, 0.09, "MATTHEW 7:24", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: copper,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 23. Ebony (dark) — Satin black with champagne editorial double-border
  {
    id: "ebony",
    name: "Ebony",
    category: "dark",
    tagline: "Satin black with champagne double border — communion & Good Friday",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#09090B" };
      const champ = "#E8D5B7";
      const dim = "#A1A1AA";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.05, 0.08, 0.9, 0.84, {
              fillColor: null,
              border: { color: champ, widthPt: 1.5, dash: "solid", opacity: 65 },
            }),
            tplShape(d, "rect", 0.065, 0.105, 0.87, 0.79, {
              fillColor: null,
              border: { color: champ, widthPt: 0.75, dash: "solid", opacity: 35 },
            }),
            tplTxt(d, 0.12, 0.25, 0.76, 0.08, "THE LORD'S TABLE", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: champ,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 4,
            }),
            tplTxt(d, 0.12, 0.35, 0.76, 0.24, "In Remembrance of Me", {
              font: "Caladea",
              size: 48,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.14, 0.63, 0.72, 0.1, "1 Corinthians 11:23–26  •  Communion Service", {
              font: "Open Sans",
              size: 19,
              color: dim,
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
            tplTxt(d, 0.1, 0.11, 0.8, 0.12, "Remembering the Cross", {
              font: "Caladea",
              size: 36,
              bold: true,
              color: champ,
              align: "ctr",
              valign: "ctr",
            }),
            tplHLine(d, 0.36, 0.26, 0.28, champ, 1.5, "solid", 65),
            tplTxt(d, 0.12, 0.33, 0.76, 0.5, "• The Bread — His body broken for our healing and wholeness\n• The Cup — The new covenant sealed by His shed blood\n• The Hope — Proclaiming His victory until He comes again", {
              font: "Open Sans",
              size: 24,
              color: "#F4F4F5",
              align: "ctr",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.08, 0.16, 0.84, 0.68, {
              fillColor: null,
              border: { color: champ, widthPt: 1.25, dash: "solid", opacity: 60 },
            }),
            tplTxt(d, 0.14, 0.28, 0.72, 0.28, "\"By His wounds we are healed.\"", {
              font: "Caladea",
              size: 38,
              bold: true,
              italic: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.14, 0.62, 0.72, 0.09, "ISAIAH 53:5", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: champ,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 24. Eclipse (dark) — Deep navy-charcoal with subtle geometric rings & crisp white type
  {
    id: "eclipse",
    name: "Eclipse",
    category: "dark",
    tagline: "Charcoal-navy with golden ring halo geometry — vision & prophecy",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "gradient", color1: "#0B1020", color2: "#19223B", angle: 130 };
      const ring = "#FBBF24";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "ellipse", 0.66, 0.14, 0.26, 0.46, {
              fillColor: "#141D35",
              fillOpacity: 85,
              border: { color: ring, widthPt: 2.5, dash: "solid", opacity: 80 },
            }),
            tplTxt(d, 0.08, 0.25, 0.6, 0.08, "VISION SUNDAY", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: ring,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            tplTxt(d, 0.08, 0.34, 0.64, 0.26, "Light Shining in the Darkness", {
              font: "Montserrat Black",
              size: 46,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
              lineSpacing: 1.08,
            }),
            tplTxt(d, 0.08, 0.64, 0.58, 0.1, "John 1:5  •  Looking Ahead in Faith", {
              font: "Open Sans",
              size: 19,
              color: "#CBD5E1",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            tplTxt(d, 0.08, 0.09, 0.84, 0.13, "Where God Is Leading Us", {
              font: "Montserrat",
              size: 33,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplHLine(d, 0.08, 0.24, 0.2, ring, 3),
            tplShape(d, "roundRect", 0.08, 0.29, 0.84, 0.57, {
              fillColor: "#0F172A",
              fillOpacity: 75,
              cornerRadius: 10,
              border: { color: ring, widthPt: 1.25, dash: "solid", opacity: 50 },
            }),
            tplTxt(d, 0.12, 0.34, 0.76, 0.47, "• Pray boldly for awakening in our city\n• Equip every believer for everyday ministry\n• Invest in the next generation of leaders", {
              font: "Open Sans",
              size: 24,
              color: "#F1F5F9",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "ellipse", 0.37, 0.14, 0.26, 0.46, {
              fillColor: null,
              border: { color: ring, widthPt: 2, dash: "solid", opacity: 35 },
            }),
            tplTxt(d, 0.12, 0.27, 0.76, 0.32, "The light shines in the darkness, and the darkness has not overcome it.", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.12, 0.65, 0.76, 0.09, "JOHN 1:5", {
              font: "Montserrat SemiBold",
              size: 16,
              bold: true,
              color: ring,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 25. Velvet (dark) — Deep plum-obsidian with soft blush-gold accent strips
  {
    id: "velvet",
    name: "Velvet",
    category: "dark",
    tagline: "Deep plum-obsidian with rose-gold accents — worship & devotion",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "gradient", color1: "#160D1C", color2: "#281533", angle: 145 };
      const rose = "#E9B4A0";
      const panel = "#1F1228";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplHLine(d, 0.38, 0.24, 0.24, rose, 2.5),
            tplTxt(d, 0.14, 0.28, 0.72, 0.08, "NIGHT OF WORSHIP", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: rose,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3,
            }),
            tplTxt(d, 0.1, 0.37, 0.8, 0.24, "Worthy of Every Praise", {
              font: "Caladea",
              size: 48,
              bold: true,
              color: "#FFFBF7",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.14, 0.64, 0.72, 0.1, "Psalm 145:1–3  •  Sunday Worship", {
              font: "Open Sans",
              size: 19,
              color: "#D8C8DE",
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
            tplShape(d, "roundRect", 0.07, 0.12, 0.86, 0.76, {
              fillColor: panel,
              fillOpacity: 85,
              cornerRadius: 12,
              border: { color: rose, widthPt: 1.5, dash: "solid", opacity: 60 },
              shadow: true,
            }),
            tplTxt(d, 0.12, 0.17, 0.76, 0.12, "Why We Lift His Name", {
              font: "Caladea",
              size: 34,
              bold: true,
              color: rose,
              valign: "ctr",
            }),
            tplHLine(d, 0.12, 0.31, 0.76, rose, 1, "solid", 45),
            tplTxt(d, 0.12, 0.36, 0.76, 0.44, "• His goodness reaches every generation\n• His mercy restores the weary soul\n• His faithfulness never fails or fades", {
              font: "Open Sans",
              size: 24,
              color: "#FAF5FF",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplTxt(d, 0.12, 0.26, 0.76, 0.3, "\"Great is the Lord and most worthy of praise; His greatness no one can fathom.\"", {
              font: "Caladea",
              size: 34,
              italic: true,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplHLine(d, 0.4, 0.61, 0.2, rose, 2),
            tplTxt(d, 0.12, 0.66, 0.76, 0.08, "PSALM 145:3", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: rose,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 26. Abyss (dark) — Deep sapphire gradient with cyan sidebar & clean sans
  {
    id: "abyss",
    name: "Abyss",
    category: "dark",
    tagline: "Deep sapphire gradient with cyan sidebar — baptism & Scripture study",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "gradient", color1: "#041226", color2: "#0B2948", angle: 135 };
      const cyan = "#38BDF8";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0, 0, 0.26, 1, { fillColor: "#071E36" }),
            tplShape(d, "rect", 0.26, 0, 0.008, 1, { fillColor: cyan }),
            tplTxt(d, 0.04, 0.42, 0.18, 0.16, "NEW\nLIFE", {
              font: "Montserrat Black",
              size: 28,
              bold: true,
              color: cyan,
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.32, 0.27, 0.6, 0.08, "WATER BAPTISM & DISCIPLESHIP", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: cyan,
              allCaps: true,
              letterSpacing: 2.5,
              valign: "ctr",
            }),
            tplTxt(d, 0.32, 0.36, 0.62, 0.24, "Raised to Walk in Newness of Life", {
              font: "Montserrat",
              size: 40,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplTxt(d, 0.32, 0.64, 0.6, 0.1, "Romans 6:4  •  Celebration Service", {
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
            tplShape(d, "rect", 0, 0, 1, 0.17, { fillColor: "#061930" }),
            tplHLine(d, 0, 0.17, 1, cyan, 2),
            tplTxt(d, 0.07, 0.03, 0.86, 0.11, "What Baptism Declares", {
              font: "Montserrat",
              size: 30,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplTxt(d, 0.08, 0.25, 0.84, 0.62, "1. Buried with Christ — leaving the old life behind\n2. Raised with Christ — step into resurrection power\n3. Belonging to His Church — walking forward in community", {
              font: "Open Sans",
              size: 25,
              color: "#E0F2FE",
              valign: "ctr",
              lineSpacing: 1.55,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.12, 0.24, 0.76, 0.52, {
              fillColor: "#071E36",
              fillOpacity: 85,
              cornerRadius: 10,
              border: { color: cyan, widthPt: 1.75, dash: "solid", opacity: 75 },
            }),
            tplTxt(d, 0.16, 0.31, 0.68, 0.26, "\"If anyone is in Christ, the new creation has come: the old has gone, the new is here!\"", {
              font: "Montserrat",
              size: 28,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.16, 0.62, 0.68, 0.08, "2 CORINTHIANS 5:17", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: cyan,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 27. Iron (dark) — Industrial steel-charcoal with stepped header & brass highlight
  {
    id: "iron",
    name: "Iron",
    category: "dark",
    tagline: "Steel-charcoal with stepped brass header bar — men's & leadership",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#1B1F24" };
      const steel = "#272C33";
      const brass = "#EAB308";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0, 0.78, 1, 0.22, { fillColor: steel }),
            tplShape(d, "rect", 0, 0.77, 1, 0.012, { fillColor: brass }),
            tplTxt(d, 0.08, 0.18, 0.84, 0.08, "LEADERSHIP & MEN'S FELLOWSHIP", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: brass,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            tplTxt(d, 0.08, 0.28, 0.84, 0.3, "Iron Sharpens Iron", {
              font: "Montserrat Black",
              size: 52,
              bold: true,
              color: "#F8FAFC",
              valign: "ctr",
            }),
            tplTxt(d, 0.08, 0.82, 0.84, 0.12, "Proverbs 27:17  •  Strength Through Brotherhood", {
              font: "Source Sans 3",
              size: 20,
              color: "#CBD5E1",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.06, 0.08, 0.88, 0.14, {
              fillColor: steel,
              border: { color: brass, widthPt: 1.5, dash: "solid" },
            }),
            tplTxt(d, 0.09, 0.09, 0.82, 0.12, "Three Commitments of a Servant Leader", {
              font: "Montserrat",
              size: 28,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.06, 0.28, 0.27, 0.56, {
              fillColor: steel,
              cornerRadius: 6,
            }),
            tplShape(d, "roundRect", 0.365, 0.28, 0.27, 0.56, {
              fillColor: steel,
              cornerRadius: 6,
            }),
            tplShape(d, "roundRect", 0.67, 0.28, 0.27, 0.56, {
              fillColor: steel,
              cornerRadius: 6,
            }),
            tplTxt(d, 0.08, 0.33, 0.23, 0.46, "INTEGRITY\n\nLive with honesty in every hidden place.", {
              font: "Open Sans",
              size: 20,
              color: "#E2E8F0",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.385, 0.33, 0.23, 0.46, "COURAGE\n\nStand firm in love and biblical conviction.", {
              font: "Open Sans",
              size: 20,
              color: "#E2E8F0",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.69, 0.33, 0.23, 0.46, "SERVICE\n\nLead by lifting others first.", {
              font: "Open Sans",
              size: 20,
              color: "#E2E8F0",
              align: "ctr",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.14, 0.22, 0.72, 0.012, { fillColor: brass }),
            tplTxt(d, 0.12, 0.28, 0.76, 0.32, "Be watchful, stand firm in the faith, act like men, be strong. Let all that you do be done in love.", {
              font: "Montserrat",
              size: 29,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplShape(d, "rect", 0.14, 0.64, 0.72, 0.012, { fillColor: brass }),
            tplTxt(d, 0.12, 0.68, 0.76, 0.08, "1 CORINTHIANS 16:13–14", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: brass,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 28. Shadow (dark) — Warm graphite with overlapping elevated panels
  {
    id: "shadow",
    name: "Shadow",
    category: "dark",
    tagline: "Warm graphite dark with layered elevated cards — sermon series",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#121316" };
      const cardA = "#1C1E24";
      const cardB = "#252830";
      const ivory = "#F5F2EB";
      const sand = "#C4B59B";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.12, 0.16, 0.8, 0.68, {
              fillColor: cardA,
              cornerRadius: 8,
              shadow: true,
            }),
            tplShape(d, "roundRect", 0.08, 0.22, 0.78, 0.56, {
              fillColor: cardB,
              cornerRadius: 8,
              border: { color: "#3A3E4A", widthPt: 1, dash: "solid" },
              shadow: true,
            }),
            tplTxt(d, 0.13, 0.28, 0.68, 0.08, "SUNDAY MESSAGE", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: sand,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            tplTxt(d, 0.13, 0.37, 0.68, 0.24, "Safe in the Shadow of the Almighty", {
              font: "Montserrat",
              size: 40,
              bold: true,
              color: ivory,
              valign: "ctr",
            }),
            tplTxt(d, 0.13, 0.63, 0.68, 0.09, "Psalm 91:1–2", {
              font: "Open Sans",
              size: 19,
              color: "#CBD5E1",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            tplTxt(d, 0.07, 0.08, 0.86, 0.12, "Our Refuge in Every Storm", {
              font: "Montserrat",
              size: 33,
              bold: true,
              color: ivory,
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.07, 0.24, 0.86, 0.64, {
              fillColor: cardA,
              cornerRadius: 8,
              border: { color: sand, widthPt: 1, dash: "solid", opacity: 35 },
              shadow: true,
            }),
            tplTxt(d, 0.11, 0.3, 0.78, 0.52, "• Dwelling in God's presence is a daily choice\n• His faithfulness covers us like a shield\n• Fear bows where trust in the Father stands", {
              font: "Open Sans",
              size: 24,
              color: ivory,
              valign: "ctr",
              lineSpacing: 1.55,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.14, 0.22, 0.72, 0.56, {
              fillColor: cardB,
              cornerRadius: 8,
              shadow: true,
            }),
            tplTxt(d, 0.18, 0.3, 0.64, 0.28, "\"He is my refuge and my fortress, my God, in whom I trust.\"", {
              font: "Caladea",
              size: 33,
              bold: true,
              color: ivory,
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.18, 0.63, 0.64, 0.08, "PSALM 91:2", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: sand,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // =========================================================================
  // LIGHT (8 new: Alabaster, Cloud, Ivory, Pearl, Chalk, Porcelain, Quartz, Silver)
  // =========================================================================

  // 29. Alabaster (light) — Warm white architectural frame & charcoal serif (Easter/Resurrection)
  {
    id: "alabaster",
    name: "Alabaster",
    category: "light",
    tagline: "Warm alabaster white with taupe frame & serif — Easter & resurrection",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#FAF8F5" };
      const taupe = "#A89984";
      const ink = "#1F2421";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.05, 0.09, 0.9, 0.82, {
              fillColor: null,
              border: { color: taupe, widthPt: 1.75, dash: "solid" },
            }),
            tplTxt(d, 0.12, 0.25, 0.76, 0.08, "RESURRECTION SUNDAY", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: "#7C6F5B",
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3.5,
            }),
            tplTxt(d, 0.12, 0.35, 0.76, 0.24, "He Is Risen Indeed", {
              font: "Caladea",
              size: 50,
              bold: true,
              color: ink,
              align: "ctr",
              valign: "ctr",
            }),
            tplHLine(d, 0.4, 0.62, 0.2, taupe, 2),
            tplTxt(d, 0.14, 0.66, 0.72, 0.1, "Luke 24:6  •  New Hope in Christ", {
              font: "Open Sans",
              size: 19,
              color: "#57534E",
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
            tplTxt(d, 0.08, 0.1, 0.84, 0.12, "What the Empty Tomb Means Today", {
              font: "Caladea",
              size: 34,
              bold: true,
              color: ink,
              valign: "ctr",
            }),
            tplHLine(d, 0.08, 0.24, 0.84, taupe, 1.25),
            tplShape(d, "roundRect", 0.08, 0.29, 0.84, 0.56, {
              fillColor: "#FFFFFF",
              cornerRadius: 6,
              border: { color: "#E7E0D6", widthPt: 1.25, dash: "solid" },
            }),
            tplTxt(d, 0.12, 0.34, 0.76, 0.46, "• Sin and death have lost their final word\n• Grace welcomes every broken and seeking heart\n• Living hope empowers every step we take tomorrow", {
              font: "Open Sans",
              size: 23,
              color: "#292524",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.12, 0.22, 0.76, 0.56, {
              fillColor: "#FFFFFF",
              border: { color: taupe, widthPt: 1.5, dash: "solid" },
            }),
            tplTxt(d, 0.16, 0.3, 0.68, 0.28, "\"Because I live, you also will live.\"", {
              font: "Caladea",
              size: 36,
              bold: true,
              italic: true,
              color: ink,
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.16, 0.62, 0.68, 0.08, "JOHN 14:19", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: "#7C6F5B",
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 30. Cloud (light) — Soft sky-mist gradient with airy rounded pills (Family & Grace)
  {
    id: "cloud",
    name: "Cloud",
    category: "light",
    tagline: "Soft sky-mist gradient with floating rounded cards — family & grace",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "gradient", color1: "#F4F8FB", color2: "#E3EEF7", angle: 165 };
      const slateBlue = "#1E3A5F";
      const accent = "#3B82F6";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.08, 0.16, 0.84, 0.68, {
              fillColor: "#FFFFFF",
              fillOpacity: 92,
              cornerRadius: 14,
              border: { color: "#CBD5E1", widthPt: 1, dash: "solid" },
              shadow: true,
            }),
            tplTxt(d, 0.14, 0.24, 0.72, 0.08, "FAMILY & COMMUNITY", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: accent,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3,
            }),
            tplTxt(d, 0.14, 0.34, 0.72, 0.24, "Grace That Carries Us Home", {
              font: "Montserrat",
              size: 42,
              bold: true,
              color: slateBlue,
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.14, 0.62, 0.72, 0.1, "Ephesians 4:32  •  Morning Service", {
              font: "Open Sans",
              size: 19,
              color: "#475569",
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
            tplTxt(d, 0.08, 0.09, 0.84, 0.12, "Building a House of Grace", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: slateBlue,
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.08, 0.25, 0.84, 0.62, {
              fillColor: "#FFFFFF",
              cornerRadius: 12,
              border: { color: "#BFDBFE", widthPt: 1.5, dash: "solid" },
              shadow: true,
            }),
            tplTxt(d, 0.12, 0.31, 0.76, 0.5, "• Speak words that build up and heal\n• Forgive quickly just as Christ forgave you\n• Welcome neighbors and strangers alike", {
              font: "Open Sans",
              size: 24,
              color: "#1E293B",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.14, 0.24, 0.72, 0.52, {
              fillColor: "#FFFFFF",
              cornerRadius: 14,
              shadow: true,
            }),
            tplTxt(d, 0.18, 0.31, 0.64, 0.26, "\"Be kind and compassionate to one another, forgiving each other.\"", {
              font: "Montserrat",
              size: 28,
              bold: true,
              color: slateBlue,
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.18, 0.62, 0.64, 0.08, "EPHESIANS 4:32", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: accent,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 31. Ivory (light) — Classic devotional editorial cream-white with gold hairline
  {
    id: "ivory",
    name: "Ivory",
    category: "light",
    tagline: "Editorial cream-white with gold hairline — devotional & Bible study",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#FDFBF7" };
      const gold = "#B8860B";
      const ink = "#2C2623";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplTxt(d, 0.1, 0.22, 0.8, 0.07, "BIBLE STUDY", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: gold,
              allCaps: true,
              letterSpacing: 3.5,
              valign: "ctr",
            }),
            tplHLine(d, 0.1, 0.32, 0.8, gold, 1.5),
            tplTxt(d, 0.1, 0.36, 0.8, 0.25, "Treasures of Wisdom in Proverbs", {
              font: "Caladea",
              size: 46,
              bold: true,
              color: ink,
              valign: "ctr",
            }),
            tplTxt(d, 0.1, 0.65, 0.8, 0.1, "Proverbs 3:5–6  •  Midweek Study", {
              font: "Open Sans",
              size: 19,
              color: "#6B5E54",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            tplTxt(d, 0.09, 0.1, 0.82, 0.12, "Walking in God's Counsel", {
              font: "Caladea",
              size: 34,
              bold: true,
              color: ink,
              valign: "ctr",
            }),
            tplHLine(d, 0.09, 0.24, 0.82, gold, 1),
            tplTxt(d, 0.09, 0.3, 0.82, 0.56, "1. Trust in the Lord with all your heart — not partial reliance.\n\n2. Lean not on your own understanding — seek Scripture first.\n\n3. Acknowledge Him in all your ways — He directs every path.", {
              font: "Source Sans 3",
              size: 24,
              color: "#3F3731",
              valign: "ctr",
              lineSpacing: 1.4,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplHLine(d, 0.35, 0.24, 0.3, gold, 1.5),
            tplTxt(d, 0.12, 0.3, 0.76, 0.3, "\"Your word is a lamp for my feet, a light on my path.\"", {
              font: "Caladea",
              size: 36,
              italic: true,
              bold: true,
              color: ink,
              align: "ctr",
              valign: "ctr",
            }),
            tplHLine(d, 0.35, 0.63, 0.3, gold, 1.5),
            tplTxt(d, 0.12, 0.68, 0.76, 0.08, "PSALM 119:105", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: gold,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 32. Pearl (light) — Cool pearl-white with subtle lavender-slate sidebar
  {
    id: "pearl",
    name: "Pearl",
    category: "light",
    tagline: "Pearl-white with soft lavender-slate sidebar — women's & fellowship",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#F8F7FB" };
      const sidebar = "#EAE6F3";
      const plum = "#4C3566";
      const roseSlate = "#6E5A82";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0, 0, 0.28, 1, { fillColor: sidebar }),
            tplTxt(d, 0.04, 0.42, 0.2, 0.16, "GATHER\nIN GRACE", {
              font: "Montserrat SemiBold",
              size: 18,
              bold: true,
              color: plum,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 2,
            }),
            tplTxt(d, 0.33, 0.28, 0.6, 0.08, "WOMEN'S FELLOWSHIP", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: roseSlate,
              allCaps: true,
              letterSpacing: 2.5,
              valign: "ctr",
            }),
            tplTxt(d, 0.33, 0.37, 0.61, 0.24, "Rooted & Flourishing Together", {
              font: "Caladea",
              size: 42,
              bold: true,
              color: "#221830",
              valign: "ctr",
            }),
            tplTxt(d, 0.33, 0.64, 0.6, 0.1, "Proverbs 31:25  •  Saturday Gathering", {
              font: "Open Sans",
              size: 19,
              color: "#524661",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            tplShape(d, "rect", 0, 0, 0.02, 1, { fillColor: plum }),
            tplTxt(d, 0.07, 0.1, 0.85, 0.12, "Encouraging One Another", {
              font: "Caladea",
              size: 34,
              bold: true,
              color: plum,
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.07, 0.26, 0.85, 0.6, {
              fillColor: "#FFFFFF",
              cornerRadius: 8,
              border: { color: "#DCD5EB", widthPt: 1.25, dash: "solid" },
            }),
            tplTxt(d, 0.11, 0.32, 0.77, 0.48, "• Share life honestly around the Word\n• Pray faithfully over every season\n• Serve with joy in our homes and church", {
              font: "Open Sans",
              size: 24,
              color: "#2E233C",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.12, 0.22, 0.76, 0.56, {
              fillColor: sidebar,
              cornerRadius: 10,
            }),
            tplTxt(d, 0.16, 0.3, 0.68, 0.28, "\"She is clothed with strength and dignity; she can laugh at the days to come.\"", {
              font: "Caladea",
              size: 32,
              bold: true,
              color: "#221830",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.16, 0.63, 0.68, 0.08, "PROVERBS 31:25", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: plum,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 33. Chalk (light) — Matte off-white with bold ink-black headline banner
  {
    id: "chalk",
    name: "Chalk",
    category: "light",
    tagline: "Matte chalk-white with bold ink-black header — teaching & seminar",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#F3F4F6" };
      const ink = "#111827";
      const accent = "#D97706";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.07, 0.2, 0.86, 0.36, { fillColor: ink }),
            tplTxt(d, 0.11, 0.24, 0.78, 0.28, "HOW TO STUDY THE BIBLE", {
              font: "Montserrat Black",
              size: 42,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplShape(d, "ellipse", 0.07, 0.63, 0.028, 0.05, { fillColor: accent }),
            tplTxt(d, 0.115, 0.615, 0.8, 0.08, "Seminar & Practical Workshop  •  2 Timothy 2:15", {
              font: "Open Sans",
              size: 20,
              bold: true,
              color: "#374151",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            tplShape(d, "rect", 0, 0, 1, 0.18, { fillColor: ink }),
            tplTxt(d, 0.07, 0.03, 0.86, 0.12, "Three Steps for Reading Scripture", {
              font: "Montserrat",
              size: 30,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.07, 0.25, 0.86, 0.62, {
              fillColor: "#FFFFFF",
              cornerRadius: 6,
              border: { color: "#D1D5DB", widthPt: 1.25, dash: "solid" },
            }),
            tplTxt(d, 0.11, 0.3, 0.78, 0.52, "1. Observation — What does the passage say?\n2. Interpretation — What did it mean in context?\n3. Application — How do we obey today?", {
              font: "Source Sans 3",
              size: 25,
              color: ink,
              valign: "ctr",
              lineSpacing: 1.55,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.1, 0.22, 0.8, 0.56, { fillColor: ink }),
            tplTxt(d, 0.14, 0.29, 0.72, 0.28, "\"Do your best to present yourself to God as one approved... who correctly handles the word of truth.\"", {
              font: "Montserrat",
              size: 27,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.14, 0.63, 0.72, 0.08, "2 TIMOTHY 2:15", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: accent,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 34. Porcelain (light) — Crisp white with delicate royal-blue hairline border
  {
    id: "porcelain",
    name: "Porcelain",
    category: "light",
    tagline: "Crisp white with royal-blue hairline border — announcements & ministry",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#FFFFFF" };
      const blue = "#1D4ED8";
      const softBg = "#EFF6FF";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.04, 0.07, 0.92, 0.86, {
              fillColor: null,
              border: { color: blue, widthPt: 1.5, dash: "solid", opacity: 70 },
            }),
            tplTxt(d, 0.1, 0.25, 0.8, 0.08, "CHURCH ANNOUNCEMENTS", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: blue,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3,
            }),
            tplTxt(d, 0.1, 0.35, 0.8, 0.24, "This Week at Church", {
              font: "Montserrat Black",
              size: 48,
              bold: true,
              color: "#0F172A",
              align: "ctr",
              valign: "ctr",
            }),
            tplHLine(d, 0.42, 0.62, 0.16, blue, 2.5),
            tplTxt(d, 0.12, 0.66, 0.76, 0.1, "Welcome Home  •  Serving Together in Love", {
              font: "Open Sans",
              size: 19,
              color: "#475569",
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
            tplTxt(d, 0.07, 0.09, 0.86, 0.12, "Upcoming Gatherings", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: blue,
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.07, 0.25, 0.41, 0.6, {
              fillColor: softBg,
              cornerRadius: 8,
              border: { color: "#BFDBFE", widthPt: 1.25, dash: "solid" },
            }),
            tplShape(d, "roundRect", 0.52, 0.25, 0.41, 0.6, {
              fillColor: softBg,
              cornerRadius: 8,
              border: { color: "#BFDBFE", widthPt: 1.25, dash: "solid" },
            }),
            tplTxt(d, 0.1, 0.3, 0.35, 0.5, "MIDWEEK PRAYER\n\nWednesday · 7:00 PM\nMain Sanctuary\nAll ages welcome.", {
              font: "Open Sans",
              size: 21,
              color: "#1E293B",
              valign: "ctr",
              lineSpacing: 1.4,
            }),
            tplTxt(d, 0.55, 0.3, 0.35, 0.5, "OUTREACH TEAM\n\nSaturday · 9:00 AM\nFellowship Hall\nSign up at the lobby.", {
              font: "Open Sans",
              size: 21,
              color: "#1E293B",
              valign: "ctr",
              lineSpacing: 1.4,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.1, 0.22, 0.8, 0.56, {
              fillColor: softBg,
              cornerRadius: 10,
              border: { color: blue, widthPt: 1.5, dash: "solid" },
            }),
            tplTxt(d, 0.14, 0.3, 0.72, 0.28, "Thank You for Worshipping With Us Today", {
              font: "Montserrat",
              size: 34,
              bold: true,
              color: "#0F172A",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.14, 0.62, 0.72, 0.08, "HAVE A BLESSED WEEK", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: blue,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 35. Quartz (light) — Pale blush-gray minimalist canvas with burgundy accent bar
  {
    id: "quartz",
    name: "Quartz",
    category: "light",
    tagline: "Pale blush-gray minimal canvas with burgundy bar — marriage & community",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#FBF7F8" };
      const roseDark = "#881337";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.07, 0.25, 0.012, 0.48, { fillColor: roseDark }),
            tplTxt(d, 0.11, 0.25, 0.8, 0.08, "MARRIAGE & RELATIONSHIPS", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: roseDark,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            tplTxt(d, 0.11, 0.35, 0.8, 0.24, "Love That Endures", {
              font: "Caladea",
              size: 50,
              bold: true,
              color: "#27141C",
              valign: "ctr",
            }),
            tplTxt(d, 0.11, 0.62, 0.8, 0.1, "1 Corinthians 13:4–7  •  Family Series", {
              font: "Open Sans",
              size: 19,
              color: "#6B4C57",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            tplTxt(d, 0.08, 0.1, 0.84, 0.12, "Practicing Covenant Love", {
              font: "Caladea",
              size: 34,
              bold: true,
              color: roseDark,
              valign: "ctr",
            }),
            tplHLine(d, 0.08, 0.24, 0.22, roseDark, 2.5),
            tplShape(d, "roundRect", 0.08, 0.29, 0.84, 0.56, {
              fillColor: "#FFFFFF",
              cornerRadius: 8,
              border: { color: "#F3D6DF", widthPt: 1.5, dash: "solid" },
            }),
            tplTxt(d, 0.12, 0.34, 0.76, 0.46, "• Love listens patiently before answering\n• Love honors in speech and daily sacrifice\n• Love hopes and perseveres through every season", {
              font: "Open Sans",
              size: 24,
              color: "#27141C",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplTxt(d, 0.12, 0.27, 0.76, 0.3, "\"And now these three remain: faith, hope and love. But the greatest of these is love.\"", {
              font: "Caladea",
              size: 33,
              italic: true,
              bold: true,
              color: "#27141C",
              align: "ctr",
              valign: "ctr",
            }),
            tplHLine(d, 0.38, 0.61, 0.24, roseDark, 2),
            tplTxt(d, 0.12, 0.66, 0.76, 0.08, "1 CORINTHIANS 13:13", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: roseDark,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 36. Silver (light) — Platinum-white with dark-navy header ribbon
  {
    id: "silver",
    name: "Silver",
    category: "light",
    tagline: "Platinum-white with sleek navy ribbon — ministry vision & annual report",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#F1F5F9" };
      const navy = "#0F172A";
      const blueGray = "#334155";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0, 0, 1, 0.12, { fillColor: navy }),
            tplTxt(d, 0.08, 0.25, 0.84, 0.08, "MINISTRY OVERVIEW", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: "#2563EB",
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            tplTxt(d, 0.08, 0.34, 0.84, 0.25, "Faithful Stewardship & Fruit", {
              font: "Montserrat Black",
              size: 46,
              bold: true,
              color: navy,
              valign: "ctr",
            }),
            tplHLine(d, 0.08, 0.63, 0.84, "#CBD5E1", 1.5),
            tplTxt(d, 0.08, 0.67, 0.84, 0.1, "Annual Church Report  •  Colossians 3:23", {
              font: "Open Sans",
              size: 19,
              color: blueGray,
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            tplShape(d, "rect", 0, 0, 1, 0.16, { fillColor: navy }),
            tplTxt(d, 0.07, 0.02, 0.86, 0.12, "What God Accomplished Together", {
              font: "Montserrat",
              size: 29,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.07, 0.23, 0.86, 0.64, {
              fillColor: "#FFFFFF",
              cornerRadius: 8,
              border: { color: "#CBD5E1", widthPt: 1.25, dash: "solid" },
              shadow: true,
            }),
            tplTxt(d, 0.11, 0.29, 0.78, 0.52, "• Expanded neighborhood outreach and care teams\n• Welcomed new families into small-group fellowship\n• Strengthened youth and children's Bible discipleship", {
              font: "Open Sans",
              size: 24,
              color: navy,
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.12, 0.22, 0.76, 0.56, {
              fillColor: navy,
              cornerRadius: 8,
              shadow: true,
            }),
            tplTxt(d, 0.16, 0.3, 0.68, 0.28, "\"Whatever you do, work at it with all your heart, as working for the Lord.\"", {
              font: "Montserrat",
              size: 29,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.16, 0.63, 0.68, 0.08, "COLOSSIANS 3:23", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: "#93C5FD",
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // =========================================================================
  // WARM (7 new: Amber, Sienna, Ochre, Nativity, Cinnamon, Saffron, Bronze)
  // =========================================================================

  // 37. Amber (warm) — Deep roasted honey with warm amber-gold frame (Thanksgiving/Autumn)
  {
    id: "amber",
    name: "Amber",
    category: "warm",
    tagline: "Roasted honey-brown with warm amber gold frame — thanksgiving & autumn",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "gradient", color1: "#2A1506", color2: "#452209", angle: 140 };
      const gold = "#F59E0B";
      const cream = "#FEF3C7";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.07, 0.14, 0.86, 0.72, {
              fillColor: "#1F0F04",
              fillOpacity: 65,
              cornerRadius: 10,
              border: { color: gold, widthPt: 1.75, dash: "solid", opacity: 80 },
            }),
            tplTxt(d, 0.14, 0.23, 0.72, 0.08, "THANKSGIVING SERVICE", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: gold,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3,
            }),
            tplTxt(d, 0.12, 0.34, 0.76, 0.25, "Give Thanks With a Grateful Heart", {
              font: "Caladea",
              size: 46,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.14, 0.64, 0.72, 0.09, "Psalm 107:1  •  Praise for His Faithfulness", {
              font: "Open Sans",
              size: 19,
              color: cream,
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
            tplTxt(d, 0.08, 0.1, 0.84, 0.12, "Reasons to Rejoice Always", {
              font: "Caladea",
              size: 34,
              bold: true,
              color: gold,
              valign: "ctr",
            }),
            tplHLine(d, 0.08, 0.24, 0.84, gold, 1.5, "solid", 60),
            tplTxt(d, 0.08, 0.29, 0.84, 0.56, "• Daily mercies renewed every morning\n• Provision for our church, homes, and city\n• Unchanging love through every high and low", {
              font: "Open Sans",
              size: 25,
              color: cream,
              valign: "ctr",
              lineSpacing: 1.55,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.12, 0.22, 0.76, 0.56, {
              fillColor: "#1F0F04",
              fillOpacity: 75,
              cornerRadius: 8,
              border: { color: gold, widthPt: 2, dash: "solid" },
            }),
            tplTxt(d, 0.16, 0.3, 0.68, 0.28, "\"Give thanks to the Lord, for He is good; His love endures forever.\"", {
              font: "Caladea",
              size: 33,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.16, 0.63, 0.68, 0.08, "PSALM 107:1", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: gold,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 38. Sienna (warm) — Burnt terracotta with cream rounded panels (Missions/Outreach)
  {
    id: "sienna",
    name: "Sienna",
    category: "warm",
    tagline: "Warm terracotta clay with cream content cards — missions & outreach",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#5C2618" };
      const cream = "#FFF8F1";
      const sand = "#FDE6C4";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.08, 0.18, 0.84, 0.64, {
              fillColor: cream,
              cornerRadius: 10,
              shadow: true,
            }),
            tplTxt(d, 0.14, 0.25, 0.72, 0.08, "MISSIONS & GLOBAL OUTREACH", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: "#9A3412",
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3,
            }),
            tplTxt(d, 0.13, 0.35, 0.74, 0.24, "Sent Into Every Nation", {
              font: "Montserrat Black",
              size: 44,
              bold: true,
              color: "#431407",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.14, 0.63, 0.72, 0.09, "Matthew 28:19–20  •  Go Make Disciples", {
              font: "Open Sans",
              size: 19,
              color: "#7C2D12",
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
            tplTxt(d, 0.07, 0.09, 0.86, 0.12, "How Our Church Reaches Out", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: cream,
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.07, 0.24, 0.86, 0.62, {
              fillColor: cream,
              cornerRadius: 8,
              shadow: true,
            }),
            tplTxt(d, 0.11, 0.3, 0.78, 0.5, "1. Pray — lifting up unreached cities and missionaries\n2. Give — supporting local and overseas church plants\n3. Go — serving neighbors with practical compassion", {
              font: "Open Sans",
              size: 24,
              color: "#431407",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplHLine(d, 0.35, 0.25, 0.3, sand, 2),
            tplTxt(d, 0.12, 0.31, 0.76, 0.28, "\"Here am I. Send me!\"", {
              font: "Caladea",
              size: 44,
              bold: true,
              color: cream,
              align: "ctr",
              valign: "ctr",
            }),
            tplHLine(d, 0.35, 0.63, 0.3, sand, 2),
            tplTxt(d, 0.12, 0.68, 0.76, 0.08, "ISAIAH 6:8", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: sand,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 39. Ochre (warm) — Golden sandstone warm canvas with deep espresso serif
  {
    id: "ochre",
    name: "Ochre",
    category: "warm",
    tagline: "Warm sandstone canvas with espresso serif — Old Testament & heritage",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#F6E7CB" };
      const espresso = "#3B2314";
      const ochreAccent = "#B45309";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.06, 0.1, 0.88, 0.015, { fillColor: espresso }),
            tplShape(d, "rect", 0.06, 0.885, 0.88, 0.015, { fillColor: espresso }),
            tplTxt(d, 0.1, 0.25, 0.8, 0.08, "OLD TESTAMENT HEROES", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: ochreAccent,
              allCaps: true,
              letterSpacing: 3.5,
              valign: "ctr",
            }),
            tplTxt(d, 0.1, 0.35, 0.8, 0.26, "The God of Abraham, Isaac, and Jacob", {
              font: "Caladea",
              size: 44,
              bold: true,
              color: espresso,
              valign: "ctr",
            }),
            tplTxt(d, 0.1, 0.65, 0.8, 0.1, "Hebrews 11:8–10  •  Heritage of Faith", {
              font: "Open Sans",
              size: 19,
              color: "#6B4423",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            tplTxt(d, 0.08, 0.1, 0.84, 0.12, "Walking by Promise, Not by Sight", {
              font: "Caladea",
              size: 34,
              bold: true,
              color: espresso,
              valign: "ctr",
            }),
            tplHLine(d, 0.08, 0.24, 0.84, ochreAccent, 1.75),
            tplShape(d, "roundRect", 0.08, 0.29, 0.84, 0.56, {
              fillColor: "#FFFBF2",
              cornerRadius: 6,
              border: { color: "#D6B88D", widthPt: 1.25, dash: "solid" },
            }),
            tplTxt(d, 0.12, 0.34, 0.76, 0.46, "• God calls ordinary people to step out in trust\n• Obedience comes before seeing the full map\n• Every promise of God stands firm across generations", {
              font: "Source Sans 3",
              size: 24,
              color: espresso,
              valign: "ctr",
              lineSpacing: 1.45,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.12, 0.22, 0.76, 0.56, {
              fillColor: espresso,
            }),
            tplTxt(d, 0.16, 0.3, 0.68, 0.28, "\"By faith Abraham, when called to go to a place he would later receive, obeyed and went.\"", {
              font: "Caladea",
              size: 30,
              bold: true,
              color: "#FFFBF2",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.16, 0.63, 0.68, 0.08, "HEBREWS 11:8", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: "#FBBF24",
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 40. Nativity (warm) — Deep Advent burgundy & midnight with candlelight gold starlight
  {
    id: "nativity",
    name: "Nativity",
    category: "warm",
    tagline: "Advent burgundy-midnight with candlelight gold starlight — Christmas & Advent",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "gradient", color1: "#2A0A14", color2: "#131730", angle: 145 };
      const gold = "#F4C46A";
      const ivory = "#FFF9ED";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.06, 0.09, 0.88, 0.82, {
              fillColor: null,
              border: { color: gold, widthPt: 1.5, dash: "solid", opacity: 70 },
            }),
            tplHLine(d, 0.44, 0.22, 0.12, gold, 2),
            tplTxt(d, 0.14, 0.26, 0.72, 0.08, "CHRISTMAS EVE & ADVENT", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: gold,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3.5,
            }),
            tplTxt(d, 0.12, 0.36, 0.76, 0.25, "Unto Us a Savior Is Born", {
              font: "Caladea",
              size: 48,
              bold: true,
              color: ivory,
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.14, 0.65, 0.72, 0.1, "Luke 2:10–11  •  O Come Let Us Adore Him", {
              font: "Open Sans",
              size: 19,
              color: "#F3DEC0",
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
            tplTxt(d, 0.08, 0.09, 0.84, 0.07, "ADVENT REFLECTION", {
              font: "Montserrat SemiBold",
              size: 13,
              bold: true,
              color: gold,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            tplTxt(d, 0.08, 0.16, 0.84, 0.12, "God With Us — Emmanuel", {
              font: "Caladea",
              size: 35,
              bold: true,
              color: ivory,
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.08, 0.31, 0.84, 0.56, {
              fillColor: "#1F0D18",
              fillOpacity: 82,
              cornerRadius: 8,
              border: { color: gold, widthPt: 1.5, dash: "solid", opacity: 60 },
            }),
            tplTxt(d, 0.12, 0.36, 0.76, 0.46, "• Hope — Light broke into our longing world\n• Peace — Heaven declared goodwill to every heart\n• Joy — Good news of great joy for all people", {
              font: "Open Sans",
              size: 24,
              color: ivory,
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.12, 0.2, 0.76, 0.6, {
              fillColor: "#1F0D18",
              fillOpacity: 80,
              border: { color: gold, widthPt: 1.75, dash: "solid", opacity: 80 },
            }),
            tplTxt(d, 0.16, 0.28, 0.68, 0.28, "\"For unto you is born this day in the city of David a Savior, who is Christ the Lord.\"", {
              font: "Caladea",
              size: 32,
              bold: true,
              color: ivory,
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.16, 0.63, 0.68, 0.08, "LUKE 2:11", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: gold,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 41. Cinnamon (warm) — Rich spice-brown with parchment inset & bronze dividers
  {
    id: "cinnamon",
    name: "Cinnamon",
    category: "warm",
    tagline: "Rich spice-brown with parchment inset card — small group & fellowship",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#3D2216" };
      const parchment = "#FBF3E8";
      const bronze = "#D99B66";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.08, 0.15, 0.84, 0.7, {
              fillColor: parchment,
              cornerRadius: 8,
              shadow: true,
            }),
            tplShape(d, "rect", 0.08, 0.15, 0.018, 0.7, { fillColor: bronze }),
            tplTxt(d, 0.14, 0.26, 0.72, 0.08, "SMALL GROUPS & LIFE GROUPS", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: "#9A5B2C",
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            tplTxt(d, 0.14, 0.36, 0.72, 0.24, "Breaking Bread Together", {
              font: "Caladea",
              size: 46,
              bold: true,
              color: "#2C160C",
              valign: "ctr",
            }),
            tplTxt(d, 0.14, 0.63, 0.72, 0.09, "Acts 2:42–47  •  Midweek Home Group", {
              font: "Open Sans",
              size: 19,
              color: "#6E4733",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            tplTxt(d, 0.08, 0.1, 0.84, 0.12, "Questions for Table Discussion", {
              font: "Caladea",
              size: 34,
              bold: true,
              color: parchment,
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.08, 0.26, 0.84, 0.6, {
              fillColor: parchment,
              cornerRadius: 8,
            }),
            tplTxt(d, 0.12, 0.31, 0.76, 0.5, "1. What stood out to you most from Sunday's Scripture?\n2. Where is God inviting you to trust Him this week?\n3. How can we pray specifically for one another today?", {
              font: "Open Sans",
              size: 23,
              color: "#2C160C",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplHLine(d, 0.35, 0.25, 0.3, bronze, 2),
            tplTxt(d, 0.12, 0.31, 0.76, 0.28, "\"They devoted themselves to the apostles' teaching and to fellowship, to the breaking of bread and to prayer.\"", {
              font: "Caladea",
              size: 30,
              bold: true,
              color: parchment,
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.12, 0.64, 0.76, 0.08, "ACTS 2:42", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: bronze,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 42. Saffron (warm) — Warm buttercream with deep navy & gold contrast (Joy & Celebration)
  {
    id: "saffron",
    name: "Saffron",
    category: "warm",
    tagline: "Warm buttercream with deep navy-and-gold bold type — joy & celebration",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#FFF8DB" };
      const navy = "#1E293B";
      const gold = "#D97706";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0, 0, 1, 0.04, { fillColor: gold }),
            tplShape(d, "rect", 0, 0.96, 1, 0.04, { fillColor: gold }),
            tplTxt(d, 0.1, 0.25, 0.8, 0.08, "ANNIVERSARY & CELEBRATION", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: gold,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3,
            }),
            tplTxt(d, 0.1, 0.35, 0.8, 0.24, "The Joy of the Lord Is Our Strength", {
              font: "Montserrat Black",
              size: 44,
              bold: true,
              color: navy,
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.12, 0.63, 0.76, 0.1, "Nehemiah 8:10  •  Sunday Celebration", {
              font: "Open Sans",
              size: 19,
              color: "#475569",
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
            tplTxt(d, 0.08, 0.1, 0.84, 0.12, "Celebrating God's Faithfulness", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: navy,
              valign: "ctr",
            }),
            tplHLine(d, 0.08, 0.24, 0.2, gold, 3),
            tplShape(d, "roundRect", 0.08, 0.29, 0.84, 0.56, {
              fillColor: "#FFFFFF",
              cornerRadius: 8,
              border: { color: gold, widthPt: 1.5, dash: "solid" },
            }),
            tplTxt(d, 0.12, 0.34, 0.76, 0.46, "• Every answered prayer is a testimony of grace\n• Gratitude turns memory into fuel for faith\n• Our best days of ministry are still ahead", {
              font: "Open Sans",
              size: 24,
              color: navy,
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.12, 0.22, 0.76, 0.56, {
              fillColor: navy,
              cornerRadius: 10,
            }),
            tplTxt(d, 0.16, 0.3, 0.68, 0.28, "\"The Lord has done great things for us, and we are filled with joy.\"", {
              font: "Montserrat",
              size: 31,
              bold: true,
              color: "#FFFBEB",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.16, 0.63, 0.68, 0.08, "PSALM 126:3", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: "#FBBF24",
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 43. Bronze (warm) — Antique espresso-bronze gradient with metallic gold corners
  {
    id: "bronze",
    name: "Bronze",
    category: "warm",
    tagline: "Espresso-bronze gradient with metallic gold framing — dedication & memorial",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "gradient", color1: "#1D140E", color2: "#332318", angle: 135 };
      const bronzeGold = "#D4A359";
      const ivory = "#FBF7F0";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.06, 0.1, 0.88, 0.8, {
              fillColor: null,
              border: { color: bronzeGold, widthPt: 1.5, dash: "solid", opacity: 65 },
            }),
            tplTxt(d, 0.14, 0.25, 0.72, 0.08, "SERVICE OF DEDICATION", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: bronzeGold,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3.5,
            }),
            tplTxt(d, 0.12, 0.35, 0.76, 0.24, "Committed Into His Hands", {
              font: "Caladea",
              size: 48,
              bold: true,
              color: ivory,
              align: "ctr",
              valign: "ctr",
            }),
            tplHLine(d, 0.4, 0.62, 0.2, bronzeGold, 2),
            tplTxt(d, 0.14, 0.66, 0.72, 0.1, "1 Samuel 1:27–28  •  Prayer & Blessing", {
              font: "Open Sans",
              size: 19,
              color: "#E7D7C1",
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
            tplTxt(d, 0.08, 0.1, 0.84, 0.12, "Walking Together in Covenant", {
              font: "Caladea",
              size: 34,
              bold: true,
              color: bronzeGold,
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.08, 0.26, 0.84, 0.58, {
              fillColor: "#261A12",
              fillOpacity: 82,
              cornerRadius: 6,
              border: { color: bronzeGold, widthPt: 1.25, dash: "solid", opacity: 50 },
            }),
            tplTxt(d, 0.12, 0.32, 0.76, 0.46, "• We pray God's wisdom and protection over every home\n• We commit to model faith, truth, and grace together\n• We trust the Shepherd who leads every generation", {
              font: "Open Sans",
              size: 23,
              color: ivory,
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplTxt(d, 0.12, 0.26, 0.76, 0.3, "\"The Lord bless you and keep you; the Lord make His face shine on you and be gracious to you.\"", {
              font: "Caladea",
              size: 31,
              italic: true,
              bold: true,
              color: ivory,
              align: "ctr",
              valign: "ctr",
            }),
            tplHLine(d, 0.38, 0.61, 0.24, bronzeGold, 2),
            tplTxt(d, 0.12, 0.66, 0.76, 0.08, "NUMBERS 6:24–25", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: bronzeGold,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // =========================================================================
  // VIBRANT (7 new: Horizon, Pulse, Flame, Prism, Coral, Cobalt, Triumph)
  // =========================================================================

  // 44. Horizon (vibrant) — Deep twilight blue to warm sunrise peach-gold gradient
  {
    id: "horizon",
    name: "Horizon",
    category: "vibrant",
    tagline: "Twilight blue to peach-gold sunrise gradient — Easter sunrise & New Year",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "gradient", color1: "#172554", color2: "#EA580C", angle: 145 };
      const gold = "#FDE68A";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplTxt(d, 0.1, 0.24, 0.8, 0.08, "A NEW SEASON BEGINS", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: gold,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3.5,
            }),
            tplTxt(d, 0.1, 0.34, 0.8, 0.25, "New Mercies Every Morning", {
              font: "Montserrat Black",
              size: 46,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
              shadow: true,
            }),
            tplHLine(d, 0.38, 0.62, 0.24, gold, 2.5),
            tplTxt(d, 0.14, 0.66, 0.72, 0.1, "Lamentations 3:22–23  •  Sunrise Worship", {
              font: "Open Sans",
              size: 20,
              color: "#FFF7ED",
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
            tplTxt(d, 0.08, 0.1, 0.84, 0.12, "Stepping Forward With Expectant Faith", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
              shadow: true,
            }),
            tplShape(d, "roundRect", 0.08, 0.26, 0.84, 0.6, {
              fillColor: "#0F172A",
              fillOpacity: 55,
              cornerRadius: 12,
              border: { color: gold, widthPt: 1.5, dash: "solid", opacity: 70 },
            }),
            tplTxt(d, 0.12, 0.32, 0.76, 0.48, "• Leave yesterday's guilt behind at the cross\n• Step into the calling God prepared for today\n• Expect fresh grace in every new chapter", {
              font: "Open Sans",
              size: 24,
              color: "#FFFFFF",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.12, 0.22, 0.76, 0.56, {
              fillColor: "#0F172A",
              fillOpacity: 60,
              cornerRadius: 12,
            }),
            tplTxt(d, 0.16, 0.29, 0.68, 0.28, "\"See, I am doing a new thing! Now it springs up; do you not perceive it?\"", {
              font: "Montserrat",
              size: 30,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.16, 0.62, 0.68, 0.08, "ISAIAH 43:19", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: gold,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 45. Pulse (vibrant) — Electric violet-to-indigo with coral accent bar (Youth Night)
  {
    id: "pulse",
    name: "Pulse",
    category: "vibrant",
    tagline: "Electric violet-indigo gradient with coral bars — youth night & conference",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "gradient", color1: "#311068", color2: "#1E1B4B", angle: 135 };
      const coral = "#FB7185";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.07, 0.22, 0.12, 0.02, { fillColor: coral }),
            tplTxt(d, 0.07, 0.26, 0.86, 0.08, "YOUTH NIGHT LIVE", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: coral,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            tplTxt(d, 0.07, 0.35, 0.86, 0.26, "Unashamed Generation", {
              font: "Montserrat Black",
              size: 52,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplTxt(d, 0.07, 0.64, 0.86, 0.1, "Romans 1:16  •  Friday Night Gathering", {
              font: "Open Sans",
              size: 20,
              color: "#E0E7FF",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            tplTxt(d, 0.07, 0.09, 0.86, 0.13, "Living Loud for Jesus", {
              font: "Montserrat Black",
              size: 34,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.07, 0.26, 0.86, 0.6, {
              fillColor: "#160C36",
              fillOpacity: 82,
              cornerRadius: 10,
              border: { color: coral, widthPt: 2, dash: "solid" },
            }),
            tplTxt(d, 0.11, 0.32, 0.78, 0.48, "• Own your faith — don't borrow someone else's story\n• Stand out with bold love on campus and online\n• Bring your friends into real hope in Christ", {
              font: "Open Sans",
              size: 24,
              color: "#F8FAFC",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.12, 0.24, 0.016, 0.52, { fillColor: coral }),
            tplTxt(d, 0.17, 0.26, 0.72, 0.32, "\"Don't let anyone look down on you because you are young, but set an example for the believers.\"", {
              font: "Montserrat",
              size: 29,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplTxt(d, 0.17, 0.64, 0.72, 0.08, "1 TIMOTHY 4:12", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: coral,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
          ],
        },
      ];
    }),
  },

  // 46. Flame (vibrant) — Deep charcoal-crimson with bold fiery orange-gold blocks
  {
    id: "flame",
    name: "Flame",
    category: "vibrant",
    tagline: "Charcoal-crimson with fiery orange-gold blocks — Pentecost & revival",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "gradient", color1: "#1F0808", color2: "#450A0A", angle: 135 };
      const fire = "#F97316";
      const gold = "#FCD34D";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.07, 0.2, 0.14, 0.018, { fillColor: fire }),
            tplTxt(d, 0.07, 0.25, 0.86, 0.08, "PENTECOST & REVIVAL PRAYER", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: gold,
              allCaps: true,
              letterSpacing: 3,
              valign: "ctr",
            }),
            tplTxt(d, 0.07, 0.34, 0.86, 0.26, "Empowered by the Holy Spirit", {
              font: "Montserrat Black",
              size: 46,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplTxt(d, 0.07, 0.64, 0.86, 0.1, "Acts 1:8  •  Fan the Flame Within", {
              font: "Open Sans",
              size: 20,
              color: "#FED7AA",
              valign: "ctr",
            }),
          ],
        },
        {
          role: "body",
          label: "Body",
          background: bg,
          elements: [
            tplTxt(d, 0.07, 0.09, 0.86, 0.12, "Spirit-Filled Witness", {
              font: "Montserrat Black",
              size: 33,
              bold: true,
              color: gold,
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.07, 0.25, 0.86, 0.61, {
              fillColor: "#2C0B0B",
              fillOpacity: 85,
              cornerRadius: 8,
              border: { color: fire, widthPt: 2, dash: "solid" },
            }),
            tplTxt(d, 0.11, 0.31, 0.78, 0.49, "• Power to speak Christ with boldness\n• Compassion to serve the hurting and broken\n• Unity in prayer as one church on mission", {
              font: "Open Sans",
              size: 24,
              color: "#FFF7ED",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.12, 0.22, 0.76, 0.56, {
              fillColor: "#2C0B0B",
              cornerRadius: 8,
              border: { color: gold, widthPt: 1.75, dash: "solid" },
            }),
            tplTxt(d, 0.16, 0.3, 0.68, 0.28, "\"You will receive power when the Holy Spirit comes on you; and you will be my witnesses.\"", {
              font: "Montserrat",
              size: 28,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.16, 0.63, 0.68, 0.08, "ACTS 1:8", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: fire,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 47. Prism (vibrant) — Modern navy with coral & sky geometric corner bands
  {
    id: "prism",
    name: "Prism",
    category: "vibrant",
    tagline: "Modern navy with coral & sky geometric accents — creative & next-gen",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#0F172A" };
      const sky = "#38BDF8";
      const coral = "#F43F5E";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0, 0, 0.45, 0.025, { fillColor: sky }),
            tplShape(d, "rect", 0.45, 0, 0.55, 0.025, { fillColor: coral }),
            tplTxt(d, 0.1, 0.25, 0.8, 0.08, "CREATIVE & NEXT GEN", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: sky,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3,
            }),
            tplTxt(d, 0.1, 0.35, 0.8, 0.24, "Every Gift Matters Here", {
              font: "Montserrat Black",
              size: 46,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.14, 0.63, 0.72, 0.1, "1 Peter 4:10  •  Serve Team Gathering", {
              font: "Open Sans",
              size: 20,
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
            tplShape(d, "rect", 0.07, 0.09, 0.08, 0.015, { fillColor: coral }),
            tplTxt(d, 0.07, 0.12, 0.86, 0.12, "Using Your Gifts for Others", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.07, 0.28, 0.86, 0.58, {
              fillColor: "#1E293B",
              cornerRadius: 10,
              border: { color: sky, widthPt: 1.5, dash: "solid" },
            }),
            tplTxt(d, 0.11, 0.33, 0.78, 0.48, "• Hospitality — creating space where people feel seen\n• Worship & Media — pointing hearts to Jesus\n• Kids & Youth — investing truth early in life", {
              font: "Open Sans",
              size: 23,
              color: "#F8FAFC",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.15, 0.76, 0.35, 0.015, { fillColor: sky }),
            tplShape(d, "rect", 0.5, 0.76, 0.35, 0.015, { fillColor: coral }),
            tplTxt(d, 0.12, 0.28, 0.76, 0.3, "\"Each of you should use whatever gift you have received to serve others, as faithful stewards of God's grace.\"", {
              font: "Montserrat",
              size: 28,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.12, 0.64, 0.76, 0.08, "1 PETER 4:10", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: sky,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 48. Coral (vibrant) — Warm cream paired with bold coral-red editorial split
  {
    id: "coral",
    name: "Coral",
    category: "vibrant",
    tagline: "Warm cream with bold coral-red split panel — welcome & outreach",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "solid", color: "#FFF8F6" };
      const coral = "#E11D48";
      const navy = "#1E293B";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0, 0, 0.36, 1, { fillColor: coral }),
            tplTxt(d, 0.05, 0.35, 0.26, 0.3, "WELCOME\nTO\nCHURCH", {
              font: "Montserrat Black",
              size: 32,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.42, 0.28, 0.52, 0.08, "SUNDAY WORSHIP GATHERING", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: coral,
              allCaps: true,
              letterSpacing: 2.5,
              valign: "ctr",
            }),
            tplTxt(d, 0.42, 0.37, 0.52, 0.24, "There Is Always a Seat for You", {
              font: "Montserrat Black",
              size: 40,
              bold: true,
              color: navy,
              valign: "ctr",
            }),
            tplTxt(d, 0.42, 0.64, 0.52, 0.1, "Romans 15:7  •  Glad You Are Here", {
              font: "Open Sans",
              size: 19,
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
            tplShape(d, "rect", 0, 0, 1, 0.16, { fillColor: coral }),
            tplTxt(d, 0.07, 0.02, 0.86, 0.12, "Connecting This Week", {
              font: "Montserrat",
              size: 30,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.07, 0.24, 0.86, 0.62, {
              fillColor: "#FFFFFF",
              cornerRadius: 10,
              border: { color: "#FECDD3", widthPt: 1.5, dash: "solid" },
            }),
            tplTxt(d, 0.11, 0.3, 0.78, 0.5, "• New here? Stop by the Welcome Desk after service\n• Need prayer? Our prayer team is ready upfront\n• Join a midweek group near your neighborhood", {
              font: "Open Sans",
              size: 24,
              color: navy,
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.12, 0.22, 0.76, 0.56, {
              fillColor: coral,
              cornerRadius: 12,
            }),
            tplTxt(d, 0.16, 0.3, 0.68, 0.28, "\"Accept one another, then, just as Christ accepted you, in order to bring praise to God.\"", {
              font: "Montserrat",
              size: 28,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.16, 0.63, 0.68, 0.08, "ROMANS 15:7", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: "#FFE4E6",
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 49. Cobalt (vibrant) — Electric deep-blue conference deck with crisp cyan rule
  {
    id: "cobalt",
    name: "Cobalt",
    category: "vibrant",
    tagline: "Electric royal cobalt conference style with cyan rules — summit & leadership",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "gradient", color1: "#1D4ED8", color2: "#0F172A", angle: 140 };
      const cyan = "#67E8F9";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.08, 0.22, 0.1, 0.018, { fillColor: cyan }),
            tplTxt(d, 0.08, 0.26, 0.84, 0.08, "LEADERSHIP SUMMIT", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: cyan,
              allCaps: true,
              letterSpacing: 3.5,
              valign: "ctr",
            }),
            tplTxt(d, 0.08, 0.35, 0.84, 0.26, "Multiply the Mission", {
              font: "Montserrat Black",
              size: 52,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplTxt(d, 0.08, 0.64, 0.84, 0.1, "2 Timothy 2:2  •  Equipping Faithful Leaders", {
              font: "Open Sans",
              size: 20,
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
            tplTxt(d, 0.08, 0.09, 0.84, 0.12, "Core Principles of Multiplication", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: "#FFFFFF",
              valign: "ctr",
            }),
            tplHLine(d, 0.08, 0.23, 0.84, cyan, 1.5, "solid", 65),
            tplShape(d, "roundRect", 0.08, 0.28, 0.84, 0.58, {
              fillColor: "#0B1636",
              fillOpacity: 75,
              cornerRadius: 8,
              border: { color: cyan, widthPt: 1.5, dash: "solid", opacity: 65 },
            }),
            tplTxt(d, 0.12, 0.33, 0.76, 0.48, "1. Model character before teaching skill\n2. Share responsibility while walking alongside\n3. Release leaders to disciple the next generation", {
              font: "Open Sans",
              size: 24,
              color: "#FFFFFF",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplTxt(d, 0.12, 0.27, 0.76, 0.3, "\"Entrust to reliable people who will also be qualified to teach others.\"", {
              font: "Montserrat",
              size: 32,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplHLine(d, 0.38, 0.61, 0.24, cyan, 2.5),
            tplTxt(d, 0.12, 0.66, 0.76, 0.08, "2 TIMOTHY 2:2", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: cyan,
              align: "ctr",
              valign: "ctr",
              letterSpacing: 3,
            }),
          ],
        },
      ];
    }),
  },

  // 50. Triumph (vibrant) — Royal purple & radiant gold banner framing (Easter / Palm Sunday)
  {
    id: "triumph",
    name: "Triumph",
    category: "vibrant",
    tagline: "Royal purple & radiant gold framing — Easter, Palm Sunday & victory",
    buildSlides: makeThreeSlides((d) => {
      const bg: EditableSlideBackground = { kind: "gradient", color1: "#3B0764", color2: "#1E103C", angle: 145 };
      const gold = "#FACC15";
      const ivory = "#FFFBEB";
      return [
        {
          role: "intro",
          label: "Intro",
          background: bg,
          elements: [
            tplShape(d, "rect", 0.06, 0.1, 0.88, 0.8, {
              fillColor: null,
              border: { color: gold, widthPt: 2, dash: "solid", opacity: 80 },
            }),
            tplTxt(d, 0.14, 0.24, 0.72, 0.08, "PALM SUNDAY & VICTORY IN CHRIST", {
              font: "Montserrat SemiBold",
              size: 14,
              bold: true,
              color: gold,
              align: "ctr",
              valign: "ctr",
              allCaps: true,
              letterSpacing: 3,
            }),
            tplTxt(d, 0.12, 0.34, 0.76, 0.25, "Hosanna to the King of Kings", {
              font: "Caladea",
              size: 48,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplHLine(d, 0.38, 0.62, 0.24, gold, 2),
            tplTxt(d, 0.14, 0.66, 0.72, 0.1, "Matthew 21:9  •  Crown Him Lord of All", {
              font: "Open Sans",
              size: 19,
              color: ivory,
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
            tplTxt(d, 0.08, 0.09, 0.84, 0.12, "Victory Over Sin and Fear", {
              font: "Caladea",
              size: 35,
              bold: true,
              color: gold,
              valign: "ctr",
            }),
            tplShape(d, "roundRect", 0.08, 0.25, 0.84, 0.6, {
              fillColor: "#240B47",
              fillOpacity: 85,
              cornerRadius: 8,
              border: { color: gold, widthPt: 1.5, dash: "solid", opacity: 75 },
            }),
            tplTxt(d, 0.12, 0.31, 0.76, 0.48, "• Jesus reigns as humble, conquering King\n• The cross turned our defeat into triumph\n• In Christ we stand more than conquerors", {
              font: "Open Sans",
              size: 24,
              color: "#FFFFFF",
              valign: "ctr",
              lineSpacing: 1.5,
            }),
          ],
        },
        {
          role: "conclusion",
          label: "Conclusion",
          background: bg,
          elements: [
            tplShape(d, "roundRect", 0.12, 0.22, 0.76, 0.56, {
              fillColor: "#240B47",
              fillOpacity: 85,
              cornerRadius: 10,
              border: { color: gold, widthPt: 2, dash: "solid" },
            }),
            tplTxt(d, 0.16, 0.3, 0.68, 0.28, "\"Thanks be to God! He gives us the victory through our Lord Jesus Christ.\"", {
              font: "Caladea",
              size: 32,
              bold: true,
              color: "#FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            tplTxt(d, 0.16, 0.63, 0.68, 0.08, "1 CORINTHIANS 15:57", {
              font: "Montserrat SemiBold",
              size: 15,
              bold: true,
              color: gold,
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
