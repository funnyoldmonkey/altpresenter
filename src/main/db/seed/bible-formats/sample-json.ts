import type { BibleSourceBook } from "@shared/types/bible";

/**
 * Sample JSON Bible matching `parseBibleJson` and `CANON` abbreviations (`canon.ts`),
 * exported from Settings ▸ Bible so users have a verified reference template to format
 * custom JSON Bibles for AltPresenter.
 */
export const SAMPLE_BIBLE_JSON: readonly BibleSourceBook[] = [
  {
    abbrev: "gn",
    name: "Genesis",
    chapters: [
      [
        "In the beginning God created the heaven and the earth.",
        "And the earth was without form, and void; and darkness was upon the face of the deep. And the Spirit of God moved upon the face of the waters.",
        "And God said, Let there be light: and there was light.",
      ],
      [
        "Thus the heavens and the earth were finished, and all the host of them.",
        "And on the seventh day God ended his work which he had made; and he rested on the seventh day from all his work which he had made.",
      ],
    ],
  },
  {
    abbrev: "ps",
    name: "Psalms",
    chapters: [
      [
        "Blessed is the man that walketh not in the counsel of the ungodly, nor standeth in the way of sinners, nor sitteth in the seat of the scornful.",
        "But his delight is in the law of the LORD; and in his law doth he meditate day and night.",
      ],
    ],
  },
  {
    abbrev: "jo",
    name: "John",
    chapters: [
      [
        "In the beginning was the Word, and the Word was with God, and the Word was God.",
        "The same was in the beginning with God.",
        "All things were made by him; and without him was not any thing made that was made.",
      ],
    ],
  },
];

/** Serializes the sample Bible JSON with readable indentation. */
export function sampleBibleJsonContent(): string {
  return `${JSON.stringify(SAMPLE_BIBLE_JSON, null, 2)}\n`;
}
