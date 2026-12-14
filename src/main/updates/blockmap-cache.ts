import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const BLOCKMAP_MTIME_TOLERANCE_MS = 15 * 60 * 1000;

/**
 * Removes `current.blockmap` when it is missing its paired `installer.exe`, corrupt,
 * size-mismatched, or timestamps diverge beyond 15 minutes (which happens after a full-download
 * fallback leaves the previous version's blockmap behind and breaks differential updates).
 */
export function pruneStaleCachedBlockMap(cacheDir: string, log?: (msg: string) => void): boolean {
  const blockmapPath = path.join(cacheDir, "current.blockmap");
  if (!fs.existsSync(blockmapPath)) return false;

  const installerPath = path.join(cacheDir, "installer.exe");
  if (!fs.existsSync(installerPath)) {
    fs.rmSync(blockmapPath, { force: true });
    log?.("[updates] removed orphaned cached current.blockmap (missing installer.exe)");
    return true;
  }

  try {
    const blockmapStat = fs.statSync(blockmapPath);
    const installerStat = fs.statSync(installerPath);
    if (Math.abs(installerStat.mtimeMs - blockmapStat.mtimeMs) > BLOCKMAP_MTIME_TOLERANCE_MS) {
      fs.rmSync(blockmapPath, { force: true });
      log?.("[updates] removed stale cached current.blockmap (mtime mismatch with installer.exe)");
      return true;
    }
    const parsed = JSON.parse(zlib.gunzipSync(fs.readFileSync(blockmapPath)).toString("utf8")) as {
      files?: Array<{ offset?: unknown; sizes?: unknown }>;
    };
    const file = parsed.files?.[0];
    if (!file || !Array.isArray(file.sizes)) {
      fs.rmSync(blockmapPath, { force: true });
      log?.("[updates] removed invalid cached current.blockmap (unrecognized blockmap structure)");
      return true;
    }
    const offset = typeof file.offset === "number" && Number.isFinite(file.offset) ? file.offset : 0;
    const totalSizes = file.sizes.reduce<number>(
      (sum, size) => sum + (typeof size === "number" && Number.isFinite(size) ? size : 0),
      0,
    );
    if (offset + totalSizes !== installerStat.size) {
      fs.rmSync(blockmapPath, { force: true });
      log?.("[updates] removed stale cached current.blockmap (size mismatch with installer.exe)");
      return true;
    }
    return false;
  } catch {
    fs.rmSync(blockmapPath, { force: true });
    log?.("[updates] removed unreadable cached current.blockmap");
    return true;
  }
}
