import { shell } from "electron";
import { AI_DEFAULT_MODEL, AI_MODEL_IDS, getFallbackAiModel, type AiModelId } from "@shared/types/ai";
import { resolveGeminiApiKey, resolveGeminiApiKeys } from "../../ai/gemini-key";
import { generatePresentationWithGemini, testGeminiConnection } from "../../ai/gemini-service";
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
  "ai:status" | "ai:testConnection" | "ai:openKeyPage" | "ai:generatePresentation" | "ai:cancelPresentation"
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

  "ai:cancelPresentation": () => {
    activeAiController?.abort();
    activeAiController = null;
  },
};
