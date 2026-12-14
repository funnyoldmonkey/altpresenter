/** Pure, cross-platform directory path helpers safe for both main and renderer bundles. */

type ParsedDir = {
  caseInsensitive: boolean;
  root: string;
  segments: string[];
  sep: "\\" | "/";
};

function parseDir(rawPath: string): ParsedDir {
  const trimmed = rawPath.trim();
  const uncMatch = /^([\\/]{2}[^\\/]+[\\/][^\\/]+)(?:[\\/](.*))?$/.exec(trimmed);
  if (uncMatch) {
    const shareRoot = uncMatch[1]!.replace(/\//g, "\\");
    const segments = resolveSegments(uncMatch[2] ?? "");
    return { caseInsensitive: true, root: `${shareRoot}\\`, segments, sep: "\\" };
  }

  const winMatch = /^([a-zA-Z]:)(?:[\\/](.*))?$/.exec(trimmed);
  if (winMatch) {
    const drive = winMatch[1]!;
    const sep: "\\" | "/" = trimmed.includes("/") && !trimmed.includes("\\") ? "/" : "\\";
    const segments = resolveSegments(winMatch[2] ?? "");
    return { caseInsensitive: true, root: `${drive}${sep}`, segments, sep };
  }

  const isAbsPosix = trimmed.startsWith("/");
  const segments = resolveSegments(trimmed);
  return {
    caseInsensitive: false,
    root: isAbsPosix ? "/" : "",
    segments,
    sep: "/",
  };
}

function resolveSegments(rest: string): string[] {
  const out: string[] = [];
  for (const part of rest.split(/[\\/]+/)) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (out.length > 0 && out[out.length - 1] !== "..") out.pop();
      else out.push("..");
      continue;
    }
    out.push(part);
  }
  return out;
}

function formatParsed(parsed: ParsedDir): string {
  if (parsed.segments.length === 0) return parsed.root || ".";
  if (!parsed.root) return parsed.segments.join(parsed.sep);
  return `${parsed.root}${parsed.segments.join(parsed.sep)}`;
}

/** Resolves `.` / `..` segments and strips trailing slashes (preserving drive/share/POSIX roots). */
export function normalizeDirPath(dir: string): string {
  return formatParsed(parseDir(dir));
}

function segmentMatch(a: ParsedDir, b: ParsedDir): boolean {
  if (a.caseInsensitive !== b.caseInsensitive) return false;
  if (a.segments.length > b.segments.length) return false;
  const normRoot = a.caseInsensitive ? a.root.replace(/\//g, "\\").toLowerCase() : a.root;
  const normCandRoot = b.caseInsensitive ? b.root.replace(/\//g, "\\").toLowerCase() : b.root;
  if (normRoot !== normCandRoot) return false;
  for (let i = 0; i < a.segments.length; i++) {
    const left = a.caseInsensitive ? a.segments[i]!.toLowerCase() : a.segments[i]!;
    const right = a.caseInsensitive ? b.segments[i]!.toLowerCase() : b.segments[i]!;
    if (left !== right) return false;
  }
  return true;
}

/** True iff `candidateDir` is `rootDir` itself or a strict subdirectory inside `rootDir` (rejecting `..` escapes). */
export function isSameOrSubfolder(rootDir: string, candidateDir: string): boolean {
  const root = parseDir(rootDir);
  const candidate = parseDir(candidateDir);
  if (root.segments.includes("..") || candidate.segments.includes("..")) return false;
  return segmentMatch(root, candidate);
}

/** True when two folder paths refer to the same directory. */
export function isSameDir(a: string, b: string): boolean {
  const pa = parseDir(a);
  const pb = parseDir(b);
  return pa.segments.length === pb.segments.length && segmentMatch(pa, pb);
}

/** Parent directory of `folderPath`, or `null` when already at filesystem root. */
export function parentFolderOf(folderPath: string): string | null {
  const parsed = parseDir(folderPath);
  if (parsed.segments.length === 0) return null;
  if (parsed.segments[parsed.segments.length - 1] === "..") return null;
  return formatParsed({ ...parsed, segments: parsed.segments.slice(0, -1) });
}

/** Relative breadcrumb label like `"Service / Youth"` from `rootDir` to `currentDir`, or `""` when at `rootDir`. */
export function relativeSubfolderLabel(rootDir: string, currentDir: string): string {
  const root = parseDir(rootDir);
  const current = parseDir(currentDir);
  if (!segmentMatch(root, current)) return "";
  return current.segments.slice(root.segments.length).join(" / ");
}

/**
 * Location label shown for a file or subfolder found under `searchRootDir`:
 * full relative parent path when inside a nested subfolder (e.g. `"2026 / December"`),
 * or the short name of `searchRootDir` when directly inside `searchRootDir`.
 */
export function searchLocationLabel(searchRootDir: string, itemPath: string): string {
  const parentDir = parentFolderOf(itemPath) ?? searchRootDir;
  const rel = relativeSubfolderLabel(searchRootDir, parentDir);
  if (rel) return rel;
  const parsedRoot = parseDir(searchRootDir);
  return parsedRoot.segments[parsedRoot.segments.length - 1] ?? (parsedRoot.root || searchRootDir);
}
