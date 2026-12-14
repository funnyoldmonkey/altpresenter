import fs from "node:fs";
import path from "node:path";
import { nativeImage } from "electron";
import { IpcError } from "@shared/ipc/result";
import { sanitizeUploadedFileName, uniqueCopyPath } from "@shared/media-copy-utils";
import type { DeckEditorImageExt } from "@shared/types/deck-editor";
import { ooxmlDir } from "../../paths";
import { prepareDeck } from "../../slides/deck-service";
import {
  applyEditsToPptxBuffer,
  buildBlankPptxBuffer,
  convertPptToPptxBuffer,
  loadEditablePptx,
  type RasterizeImageFn,
} from "../../slides/pptx-editor";
import { broadcast } from "../../services/broadcast";
import { importPaths } from "../../services/library-import";
import { resolveTargetMediaFolder } from "../../services/media-copy";
import { getMediaRepo } from "../../services/repos";
import { showOpenDialogFor } from "../open-dialog";
import type { Handlers } from "../register";

const MIME_BY_EXT: Record<DeckEditorImageExt, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

const rasterizeToPng: RasterizeImageFn = (bytes) => {
  try {
    const img = nativeImage.createFromBuffer(Buffer.from(bytes));
    if (img.isEmpty()) return null;
    return new Uint8Array(img.toPNG());
  } catch {
    return null;
  }
};

function writeFileAtomic(targetPath: string, bytes: Uint8Array): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `.tmp-pptx-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  fs.writeFileSync(tmpPath, bytes);
  try {
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      fs.copyFileSync(tmpPath, targetPath);
    } finally {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        /* ignore cleanup error */
      }
    }
    if (!fs.existsSync(targetPath)) throw err;
  }
}

function normalizeImageExt(filePath: string): DeckEditorImageExt {
  const raw = path.extname(filePath).slice(1).toLowerCase();
  if (raw === "jpg" || raw === "jpeg" || raw === "jpe") return "jpg";
  if (raw === "webp") return "webp";
  if (raw === "gif") return "gif";
  return "png";
}

function stripPptxExt(title: string): string {
  const trimmed = title.trim().replace(/\.pptx?$/i, "").trim();
  return trimmed || "Untitled Presentation";
}

export const deckEditorHandlers: Pick<
  Handlers,
  "deckEditor:load" | "deckEditor:save" | "deckEditor:convertPpt" | "deckEditor:pickImage"
> = {
  "deckEditor:load": async ({ assetId }) => {
    const asset = getMediaRepo().getById(assetId);
    if (!asset) {
      throw new IpcError({ code: "SOURCE_MISSING", message: "Presentation not found in library." });
    }
    const ext = path.extname(asset.path).toLowerCase();
    if (ext !== ".pptx") {
      throw new IpcError({
        code: "INVALID_ARGUMENT",
        message: "Only .pptx presentations can be opened directly in the editor.",
      });
    }
    if (!fs.existsSync(asset.path)) {
      throw new IpcError({ code: "SOURCE_MISSING", message: "Presentation file could not be found on disk." });
    }
    const deck = await prepareDeck(assetId, { priority: "interactive" });
    return loadEditablePptx(asset.path, assetId, deck.deckId, ooxmlDir);
  },

  "deckEditor:save": async ({ assetId, folderPath, title, width, height, slides, saveAsCopy }) => {
    if (slides.length === 0) {
      throw new IpcError({ code: "INVALID_ARGUMENT", message: "Presentation must have at least one slide." });
    }

    const mediaRepo = getMediaRepo();

    // Case 1: New presentation created from scratch
    if (assetId === null) {
      const destDir = await resolveTargetMediaFolder("ppt", folderPath);
      const safeName = sanitizeUploadedFileName(`${stripPptxExt(title)}.pptx`);
      const outPath = uniqueCopyPath(destDir, safeName.toLowerCase().endsWith(".pptx") ? safeName : `${safeName}.pptx`);
      const blankBytes = buildBlankPptxBuffer(width, height);
      const finalBytes = applyEditsToPptxBuffer(blankBytes, slides);
      writeFileAtomic(outPath, finalBytes);

      const imported = await importPaths([outPath], "ppt", {
        inLibrary: folderPath === null,
        emitChanged: false,
      });
      const created = imported[0];
      if (!created) {
        throw new IpcError({ code: "UNKNOWN", message: "Failed to register the new presentation." });
      }
      const deck = await prepareDeck(created.id, { force: true, priority: "interactive" });
      broadcast("library-changed", { kind: "ppt" });
      broadcast("deck-statuses-changed", { kind: "ppt" });
      return { asset: created, deck };
    }

    const existing = mediaRepo.getById(assetId);
    if (!existing) {
      throw new IpcError({ code: "SOURCE_MISSING", message: "Original presentation not found." });
    }
    if (!fs.existsSync(existing.path)) {
      throw new IpcError({ code: "SOURCE_MISSING", message: "Presentation file is missing from disk." });
    }
    if (path.extname(existing.path).toLowerCase() !== ".pptx") {
      throw new IpcError({ code: "INVALID_ARGUMENT", message: "Only .pptx files can be saved by the editor." });
    }

    const sourceBytes = new Uint8Array(fs.readFileSync(existing.path));
    const finalBytes = applyEditsToPptxBuffer(sourceBytes, slides);

    // Case 2: Save as copy (keeps original untouched)
    if (saveAsCopy) {
      const destDir = path.dirname(existing.path);
      const baseTitle = stripPptxExt(title || existing.name);
      const copyFileName = sanitizeUploadedFileName(`${baseTitle} (copy).pptx`);
      const outPath = uniqueCopyPath(destDir, copyFileName);
      writeFileAtomic(outPath, finalBytes);

      const imported = await importPaths([outPath], "ppt", {
        inLibrary: existing.inLibrary && folderPath === null,
        emitChanged: false,
      });
      const created = imported[0];
      if (!created) {
        throw new IpcError({ code: "UNKNOWN", message: "Failed to register the presentation copy." });
      }
      const deck = await prepareDeck(created.id, { force: true, priority: "interactive" });
      broadcast("library-changed", { kind: "ppt" });
      broadcast("deck-statuses-changed", { kind: "ppt" });
      return { asset: created, deck };
    }

    // Case 3: In-place overwrite
    writeFileAtomic(existing.path, finalBytes);
    const stat = fs.statSync(existing.path);
    mediaRepo.refreshStat(assetId, stat.size, Math.trunc(stat.mtimeMs));
    const deck = await prepareDeck(assetId, { force: true, priority: "interactive" });
    const updatedAsset = mediaRepo.getById(assetId) ?? existing;
    broadcast("library-changed", { kind: "ppt" });
    broadcast("deck-statuses-changed", { kind: "ppt" });
    return { asset: updatedAsset, deck };
  },

  "deckEditor:convertPpt": async ({ assetId, folderPath }) => {
    const mediaRepo = getMediaRepo();
    const existing = mediaRepo.getById(assetId);
    if (!existing) {
      throw new IpcError({ code: "SOURCE_MISSING", message: "Presentation not found in library." });
    }
    if (!fs.existsSync(existing.path)) {
      throw new IpcError({ code: "SOURCE_MISSING", message: "Presentation file is missing from disk." });
    }
    if (path.extname(existing.path).toLowerCase() !== ".ppt") {
      throw new IpcError({ code: "INVALID_ARGUMENT", message: "Only legacy .ppt files can be converted here." });
    }

    const pptxBytes = convertPptToPptxBuffer(existing.path, ooxmlDir, rasterizeToPng);
    const destDir = path.dirname(existing.path);
    const baseName = stripPptxExt(path.basename(existing.path, path.extname(existing.path)));
    const outPath = uniqueCopyPath(destDir, sanitizeUploadedFileName(`${baseName}.pptx`));
    writeFileAtomic(outPath, pptxBytes);

    const imported = await importPaths([outPath], "ppt", {
      inLibrary: existing.inLibrary && folderPath === null,
      emitChanged: false,
    });
    const created = imported[0];
    if (!created) {
      throw new IpcError({ code: "UNKNOWN", message: "Failed to register the converted presentation." });
    }
    const deck = await prepareDeck(created.id, { force: true, priority: "interactive" });
    broadcast("library-changed", { kind: "ppt" });
    broadcast("deck-statuses-changed", { kind: "ppt" });
    return { asset: created, deck };
  },

  "deckEditor:pickImage": async (_req, ev) => {
    const result = await showOpenDialogFor(ev.sender, {
      properties: ["openFile"],
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const chosen = result.filePaths[0]!;
    if (!fs.existsSync(chosen)) return null;

    const bytes = fs.readFileSync(chosen);
    const mimeExt = normalizeImageExt(chosen);
    const dataUrl = `data:${MIME_BY_EXT[mimeExt]};base64,${bytes.toString("base64")}`;
    const size = nativeImage.createFromBuffer(bytes).getSize();
    return {
      dataUrl,
      mimeExt,
      width: size.width > 0 ? size.width : 1280,
      height: size.height > 0 ? size.height : 720,
      name: path.basename(chosen),
    };
  },
};
