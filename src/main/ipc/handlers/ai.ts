import { shell } from "electron";
import { AI_MODEL_IDS, getFallbackAiModel, type AiModelId } from "@shared/types/ai";
import { resolveOpenRouterApiKey } from "../../ai/openrouter-key";
import { generatePresentationWithOpenRouter, testOpenRouterConnection } from "../../ai/openrouter-service";
import { getSettingsRepo } from "../../services/repos";
import type { Handlers } from "../register";

const OPENROUTER_KEYS_URL = "https://openrouter.ai/keys";

function resolveConfiguredModel(requested?: AiModelId): AiModelId {
  if (requested && AI_MODEL_IDS.includes(requested)) return requested;
  const saved = getSettingsRepo().get("ai.model");
  return AI_MODEL_IDS.includes(saved) ? saved : "meta/muse-ember-1.1:free";
}

export const aiHandlers: Pick<
  Handlers,
  "ai:status" | "ai:testConnection" | "ai:openKeyPage" | "ai:generatePresentation"
> = {
  "ai:status": () => {
    const settings = getSettingsRepo();
    const model = resolveConfiguredModel();
    const customKey = settings.get("ai.openrouterApiKey")?.trim() ?? "";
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
      customKeyOverride !== undefined ? customKeyOverride : settings.get("ai.openrouterApiKey");
    const { apiKey } = resolveOpenRouterApiKey(effectiveCustom);
    return testOpenRouterConnection(apiKey, resolveConfiguredModel(model));
  },

  "ai:openKeyPage": async () => {
    await shell.openExternal(OPENROUTER_KEYS_URL);
  },

  "ai:generatePresentation": async (req) => {
    const settings = getSettingsRepo();
    const model = resolveConfiguredModel();
    const { apiKey, source } = resolveOpenRouterApiKey(settings.get("ai.openrouterApiKey"));
    return generatePresentationWithOpenRouter(apiKey, model, req, source === "custom");
  },
};
