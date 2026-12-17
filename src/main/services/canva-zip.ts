import fs from "node:fs";
import path from "node:path";
import { sanitizeUploadedFileName } from "@shared/media-copy-utils";
import { assetKindOfFile as kindOfFile } from "@shared/types/canva";
import { copyZipEntries } from "../slides/zip-reader";

/** The zip's usable files written flat into `outDir`, one name each; the rest counted, never written. */
export function unpackCanvaZip(zipPath: string, outDir: string): { files: string[]; skipped: number } {
  fs.mkdirSync(outDir, { recursive: true });
  const dests = new Map<string, string | null>();
  const taken = new Set<string>();
  let skipped = 0;
  const destFor = (entry: string): string | null => {
    const known = dests.get(entry);
    if (known !== undefined) return known;
    let dest: string | null = null;
    const base = path.posix.basename(entry.replaceAll("\\", "/"));
    const isFolder = entry.endsWith("/") || entry.endsWith("\\");
    const isJunk = entry.startsWith("__MACOSX/") || base.startsWith(".");
    if (!isFolder && !isJunk && base) {
      if (kindOfFile(base) === null) skipped += 1;
      else {
        const clean = sanitizeUploadedFileName(base);
        const parsed = path.parse(clean);
        let candidate = clean;
        for (let n = 2; taken.has(candidate.toLowerCase()); n += 1) candidate = `${parsed.name} (${n})${parsed.ext}`;
        taken.add(candidate.toLowerCase());
        dest = path.join(outDir, candidate);
      }
    }
    dests.set(entry, dest);
    return dest;
  };
  // A video design's pages are videos: past `readZipEntries`' 512 MB a deck needs, within what a design can be.
  const written = copyZipEntries(zipPath, destFor, undefined, 4 * 1024 * 1024 * 1024);
  const files = [...written.keys()].map((entry) => dests.get(entry)).filter((dest): dest is string => !!dest);
  return { files, skipped };
}
