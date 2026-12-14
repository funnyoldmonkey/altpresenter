import type { Handlers } from "../register";
import {
  generatePresentationOperations,
  openLlmKeyPage,
  testLlmConnection,
} from "../../llm/gemini-service";

export const llmHandlers: Pick<
  Handlers,
  "llm:openKeyPage" | "llm:testKey" | "llm:generatePresentation"
> = {
  "llm:openKeyPage": (req) => openLlmKeyPage(req?.provider),
  "llm:testKey": (req) => testLlmConnection(req),
  "llm:generatePresentation": (req) => generatePresentationOperations(req),
};
