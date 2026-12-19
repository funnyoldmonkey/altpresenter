import { BrowserWindow, shell } from "electron";
import { AI_DEFAULT_MODEL, AI_MODEL_IDS, getFallbackAiModel, type AiModelId } from "@shared/types/ai";
import { resolveGeminiApiKey, resolveGeminiApiKeys } from "../../ai/gemini-key";
import {
  generatePresentationWithGemini,
  reviewPresentationWithGemini,
  testGeminiConnection,
} from "../../ai/gemini-service";
import { getSettingsRepo } from "../../services/repos";
import type { Handlers } from "../register";

const GOOGLE_AI_KEYS_URL = "https://aistudio.google.com/apikey";

let activeAiController: AbortController | null = null;

function resolveConfiguredModel(requested?: AiModelId): AiModelId {
  if (requested && AI_MODEL_IDS.includes(requested)) return requested;
  const saved = getSettingsRepo().get("ai.model");
  return AI_MODEL_IDS.includes(saved) ? saved : AI_DEFAULT_MODEL;
}

export const aiHandlers: Pick<
  Handlers,
  | "ai:status"
  | "ai:testConnection"
  | "ai:openKeyPage"
  | "ai:generatePresentation"
  | "ai:cancelPresentation"
  | "ai:reviewPresentation"
  | "ai:captureRegion"
> = {
  "ai:status": () => {
    const settings = getSettingsRepo();
    const model = resolveConfiguredModel();
    const customKey = settings.get("ai.geminiApiKey")?.trim() ?? "";
    const hasCustomKey = customKey.length > 0;
    return {
      model,
      fallbackModel: getFallbackAiModel(model),
      usingDefaultKey: !hasCustomKey,
      hasCustomKey,
    };
  },

  "ai:testConnection": async ({ model, customKeyOverride }) => {
    const settings = getSettingsRepo();
    const effectiveCustom =
      customKeyOverride !== undefined ? customKeyOverride : settings.get("ai.geminiApiKey");
    const { apiKey } = resolveGeminiApiKey(effectiveCustom);
    return testGeminiConnection(apiKey, resolveConfiguredModel(model));
  },

  "ai:openKeyPage": async () => {
    await shell.openExternal(GOOGLE_AI_KEYS_URL);
  },

  "ai:generatePresentation": async (req) => {
    activeAiController?.abort();
    const controller = new AbortController();
    activeAiController = controller;
    try {
      const settings = getSettingsRepo();
      const model = resolveConfiguredModel();
      const { primaryKey, backupKey, source } = resolveGeminiApiKeys(settings.get("ai.geminiApiKey"));
      return await generatePresentationWithGemini(
        { primaryKey, backupKey },
        model,
        req,
        source === "custom",
        { signal: controller.signal },
      );
    } finally {
      if (activeAiController === controller) {
        activeAiController = null;
      }
    }
  },

  // The check shares the build's controller: Cancel stops whichever of the two is running.
  "ai:reviewPresentation": async (req) => {
    activeAiController?.abort();
    const controller = new AbortController();
    activeAiController = controller;
    try {
      const settings = getSettingsRepo();
      const { primaryKey, backupKey, source } = resolveGeminiApiKeys(settings.get("ai.geminiApiKey"));
      return await reviewPresentationWithGemini({ primaryKey, backupKey }, resolveConfiguredModel(), req, source === "custom", {
        signal: controller.signal,
      });
    } finally {
      if (activeAiController === controller) activeAiController = null;
    }
  },

  "ai:captureRegion": async ({ x, y, width, height, outWidth }, ev) => {
    const win = BrowserWindow.fromWebContents(ev.sender);
    if (!win || win.isDestroyed()) throw new Error("No window to capture.");
    const rect = { x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)), width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
    const image = await win.webContents.capturePage(rect);
    const size = Math.min(1280, Math.max(160, Math.round(outWidth)));
    return image.resize({ width: size, quality: "good" }).toJPEG(82).toString("base64");
  },

  "ai:cancelPresentation": () => {
    activeAiController?.abort();
    activeAiController = null;
  },
};
