import fs from "node:fs";
import path from "node:path";

/** Sanitizes an incoming uploaded filename while preserving its extension and safe base name. */
export function sanitizeUploadedFileName(rawName: string): string {
  const base = path
    .basename(rawName.trim())
    .replace(/[<>:"/\\|?*]/g, " ")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!base || base === "." || base === "..") {
    return `upload-${Date.now()}`;
  }
  return base;
}

/** Option A collision naming: `name.ext` -> `name (2).ext` -> `name (3).ext`, never overwriting existing files. */
export function uniqueCopyPath(destDir: string, fileName: string): string {
  const parsed = path.parse(fileName);
  const stem = parsed.name || "file";
  const ext = parsed.ext;
  let candidate = path.join(destDir, `${stem}${ext}`);
  let n = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(destDir, `${stem} (${n})${ext}`);
    n += 1;
  }
  return candidate;
}
