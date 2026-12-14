import { useEffect, useState } from "react";
import { Badge, Button, Caption, FieldGroup, FieldRow, Icon, Input, Select } from "@renderer/components/ui";
import { api } from "@renderer/lib/api";
import { toast } from "@renderer/lib/toast";
import { describeError } from "@renderer/lib/utils";
import { useSettingsStore } from "@renderer/stores/settings.store";
import {
  getLlmModelMeta,
  getLlmProviderDisplayName,
  LLM_MODELS,
  normalizeLlmApiKey,
  OPENROUTER_DISPLAY_NAME,
  OPENROUTER_MODEL_ID,
  type LlmModelId,
  type LlmProviderId,
} from "@shared/types/llm";

/** Settings › LLM API: configure Google AI Studio (Gemini) and OpenRouter (`openrouter/free`)
 *  API keys plus the default provider with automatic failover. */
export function LlmSection() {
  const defaultProvider = useSettingsStore((s) => s.settings["llm.provider"]);
  const geminiKey = useSettingsStore((s) => s.settings["llm.apiKey"]);
  const openrouterKey = useSettingsStore((s) => s.settings["llm.openrouterApiKey"]);
  const selectedModel = useSettingsStore((s) => s.settings["llm.model"]);
  const updateSettings = useSettingsStore((s) => s.update);

  const [geminiDraft, setGeminiDraft] = useState("");
  const [savingGemini, setSavingGemini] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);
  const [geminiTestResult, setGeminiTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const [openrouterDraft, setOpenrouterDraft] = useState("");
  const [savingOpenrouter, setSavingOpenrouter] = useState(false);
  const [testingOpenrouter, setTestingOpenrouter] = useState(false);
  const [openrouterTestResult, setOpenrouterTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (!geminiTestResult) return;
    const timer = window.setTimeout(() => setGeminiTestResult(null), 5_000);
    return () => window.clearTimeout(timer);
  }, [geminiTestResult]);

  useEffect(() => {
    if (!openrouterTestResult) return;
    const timer = window.setTimeout(() => setOpenrouterTestResult(null), 5_000);
    return () => window.clearTimeout(timer);
  }, [openrouterTestResult]);

  const hasGeminiKey = Boolean(geminiKey && geminiKey.trim());
  const hasOpenRouterKey = Boolean(openrouterKey && openrouterKey.trim());
  const bothConfigured = hasGeminiKey && hasOpenRouterKey;

  const normalizedGeminiDraft = normalizeLlmApiKey(geminiDraft);
  const normalizedOpenrouterDraft = normalizeLlmApiKey(openrouterDraft);
  const modelMeta = getLlmModelMeta(selectedModel);

  const secondaryProvider: LlmProviderId = defaultProvider === "gemini" ? "openrouter" : "gemini";

  const providerOptions = [
    { label: "Google AI Studio (Gemini)", value: "gemini" },
    { label: "OpenRouter (Free Router)", value: "openrouter" },
  ];

  const modelOptions = LLM_MODELS.map((m) => ({
    label: m.isDefault ? `${m.displayName} (Default)` : m.displayName,
    value: m.id,
  }));

  async function handleProviderChange(value: string): Promise<void> {
    try {
      await updateSettings({ "llm.provider": value as LlmProviderId });
    } catch (error) {
      toast.danger(describeError(error, "Could not change default LLM provider."));
    }
  }

  async function saveGeminiKey(next: string | null): Promise<void> {
    setSavingGemini(true);
    setGeminiTestResult(null);
    try {
      await updateSettings({ "llm.apiKey": next });
      setGeminiDraft("");
      toast.success(next ? "Google AI Studio API key saved." : "Google AI Studio API key removed.");
    } catch (error) {
      toast.danger(describeError(error, "Could not update Google AI Studio API key."));
    } finally {
      setSavingGemini(false);
    }
  }

  async function handleModelChange(value: string): Promise<void> {
    setGeminiTestResult(null);
    try {
      await updateSettings({ "llm.model": value as LlmModelId });
    } catch (error) {
      toast.danger(describeError(error, "Could not change model."));
    }
  }

  async function handleTestGemini(): Promise<void> {
    if (!hasGeminiKey || testingGemini) return;
    setTestingGemini(true);
    setGeminiTestResult(null);
    try {
      const res = await api.llm.testKey({ provider: "gemini", modelId: selectedModel });
      setGeminiTestResult({ ok: res.ok, message: res.message });
    } catch (error) {
      setGeminiTestResult({ ok: false, message: describeError(error, "Connection test failed.") });
    } finally {
      setTestingGemini(false);
    }
  }

  async function saveOpenrouterKey(next: string | null): Promise<void> {
    setSavingOpenrouter(true);
    setOpenrouterTestResult(null);
    try {
      await updateSettings({ "llm.openrouterApiKey": next });
      setOpenrouterDraft("");
      toast.success(next ? "OpenRouter API key saved." : "OpenRouter API key removed.");
    } catch (error) {
      toast.danger(describeError(error, "Could not update OpenRouter API key."));
    } finally {
      setSavingOpenrouter(false);
    }
  }

  async function handleTestOpenrouter(): Promise<void> {
    if (!hasOpenRouterKey || testingOpenrouter) return;
    setTestingOpenrouter(true);
    setOpenrouterTestResult(null);
    try {
      const res = await api.llm.testKey({ provider: "openrouter" });
      setOpenrouterTestResult({ ok: res.ok, message: res.message });
    } catch (error) {
      setOpenrouterTestResult({ ok: false, message: describeError(error, "Connection test failed.") });
    } finally {
      setTestingOpenrouter(false);
    }
  }

  return (
    <div className="flex flex-col gap-8" data-testid="llm-settings-section">
      <FieldGroup
        description="Choose which LLM runs first for the AI Slide Builder. If both keys below are saved, the other provider takes over automatically whenever the primary one hits a rate limit or fails."
        title="Default LLM & automatic failover"
      >
        <FieldRow
          description="Selected primary provider used first on every presentation request."
          label="Default LLM"
        >
          <Select
            aria-label="Default LLM provider"
            className="w-64"
            data-testid="llm-provider-select"
            onChange={(value) => void handleProviderChange(value)}
            options={providerOptions}
            value={defaultProvider}
          />
        </FieldRow>

        <div className="flex flex-wrap items-center gap-2 border-t border-border/60 px-4 py-3 text-xs">
          <Badge data-testid="llm-fallback-badge" variant="neutral">
            {bothConfigured ? "Fallback ready" : "Single provider"}
          </Badge>
          <span className="text-muted-foreground">
            {bothConfigured
              ? `If ${getLlmProviderDisplayName(defaultProvider)} is rate-limited or unavailable, ${getLlmProviderDisplayName(secondaryProvider)} takes over automatically.`
              : `Add API keys for both Google AI Studio and OpenRouter below to enable seamless automatic failover.`}
          </span>
        </div>
      </FieldGroup>

      <FieldGroup
        description="Connect your Google AI Studio API key and choose a Gemini model. Stored locally on this computer only."
        title="Google AI Studio (Gemini)"
      >
        <FieldRow
          description="Your Gemini API key is kept only in this app's local settings and is never shared."
          label={
            <span className="flex items-center gap-2">
              <span>API key</span>
              {hasGeminiKey ? <Badge variant="neutral">Saved</Badge> : null}
            </span>
          }
        >
          {hasGeminiKey ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                data-testid="llm-api-key-test"
                disabled={savingGemini || testingGemini}
                loading={testingGemini}
                loadingLabel="Testing…"
                onClick={() => void handleTestGemini()}
                size="sm"
                variant="outline"
              >
                <Icon name="sparkles" />
                Test connection
              </Button>
              <Button
                data-testid="llm-api-key-clear"
                disabled={savingGemini || testingGemini}
                onClick={() => void saveGeminiKey(null)}
                size="sm"
                variant="outline"
              >
                Remove key
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label="Google AI Studio API key"
                autoComplete="off"
                className="w-64"
                data-testid="llm-api-key-input"
                disabled={savingGemini}
                onChange={(e) => setGeminiDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && normalizedGeminiDraft) {
                    e.preventDefault();
                    void saveGeminiKey(normalizedGeminiDraft);
                  }
                }}
                placeholder="Paste your Google AI Studio API key…"
                spellCheck={false}
                type="password"
                value={geminiDraft}
              />
              <Button
                data-testid="llm-api-key-save"
                disabled={savingGemini || !normalizedGeminiDraft}
                onClick={() => void saveGeminiKey(normalizedGeminiDraft)}
                size="sm"
                variant="primary"
              >
                Save key
              </Button>
              <Button
                data-testid="llm-api-key-get"
                onClick={() =>
                  void api.llm.openKeyPage("gemini").catch((error: unknown) => console.warn("[llm] key page", error))
                }
                size="sm"
                variant="outline"
              >
                Get API key
              </Button>
            </div>
          )}
        </FieldRow>

        {geminiTestResult ? (
          <div className="px-4 py-3">
            <div
              className={`rounded-md border px-3 py-2 text-xs ${
                geminiTestResult.ok
                  ? "border-accent/40 bg-accent/10 text-foreground"
                  : "border-danger/40 bg-danger/10 text-danger-ink"
              }`}
              data-testid="llm-test-result"
            >
              {geminiTestResult.message}
            </div>
          </div>
        ) : null}

        <FieldRow description={modelMeta.summary} label="Gemini model">
          <Select
            aria-label="Gemini model"
            className="w-64"
            data-testid="llm-model-select"
            onChange={(value) => void handleModelChange(value)}
            options={modelOptions}
            value={modelMeta.id}
          />
        </FieldRow>

        <div className="flex flex-col gap-1.5 border-t border-border/60 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">{modelMeta.displayName} quotas:</span>
            <Badge data-testid="llm-model-quotas" variant="neutral">
              {modelMeta.tierLabel}
            </Badge>
          </div>
          <Caption>
            RPM = requests per minute · TPM = tokens per minute · RPD = requests per day. Switch to{" "}
            <span className="text-foreground">Gemini 3.5 Flash Lite</span> or{" "}
            <span className="text-foreground">Gemini 3.1 Flash Lite</span> for 500 daily requests.
          </Caption>
        </div>

        <div className="space-y-1.5 border-t border-border/60 px-4 py-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">How to get a free Google AI Studio API key</p>
          <ol className="list-inside list-decimal space-y-1">
            <li>
              Click <span className="font-medium text-foreground">Get API key</span> above (or visit{" "}
              <code className="rounded bg-surface px-1 py-0.5 text-2xs">aistudio.google.com/apikey</code>) and sign in with
              a Google account.
            </li>
            <li>
              Click <span className="font-medium text-foreground">Create API key</span> in a Google Cloud project.
            </li>
            <li>Copy the key and paste it into the field above, then click Save key.</li>
          </ol>
        </div>
      </FieldGroup>

      <FieldGroup
        description="Connect your OpenRouter API key to use OpenRouter's automatic free model router as your primary AI or instant backup. Stored locally on this computer only."
        title="OpenRouter"
      >
        <FieldRow
          description="Your OpenRouter key is kept only in this app's local settings and is never shared."
          label={
            <span className="flex items-center gap-2">
              <span>API key</span>
              {hasOpenRouterKey ? <Badge variant="neutral">Saved</Badge> : null}
            </span>
          }
        >
          {hasOpenRouterKey ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                data-testid="llm-openrouter-key-test"
                disabled={savingOpenrouter || testingOpenrouter}
                loading={testingOpenrouter}
                loadingLabel="Testing…"
                onClick={() => void handleTestOpenrouter()}
                size="sm"
                variant="outline"
              >
                <Icon name="sparkles" />
                Test connection
              </Button>
              <Button
                data-testid="llm-openrouter-key-clear"
                disabled={savingOpenrouter || testingOpenrouter}
                onClick={() => void saveOpenrouterKey(null)}
                size="sm"
                variant="outline"
              >
                Remove key
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label="OpenRouter API key"
                autoComplete="off"
                className="w-64"
                data-testid="llm-openrouter-key-input"
                disabled={savingOpenrouter}
                onChange={(e) => setOpenrouterDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && normalizedOpenrouterDraft) {
                    e.preventDefault();
                    void saveOpenrouterKey(normalizedOpenrouterDraft);
                  }
                }}
                placeholder="Paste your OpenRouter API key…"
                spellCheck={false}
                type="password"
                value={openrouterDraft}
              />
              <Button
                data-testid="llm-openrouter-key-save"
                disabled={savingOpenrouter || !normalizedOpenrouterDraft}
                onClick={() => void saveOpenrouterKey(normalizedOpenrouterDraft)}
                size="sm"
                variant="primary"
              >
                Save key
              </Button>
              <Button
                data-testid="llm-openrouter-key-get"
                onClick={() =>
                  void api.llm
                    .openKeyPage("openrouter")
                    .catch((error: unknown) => console.warn("[llm] openrouter key page", error))
                }
                size="sm"
                variant="outline"
              >
                Get API key
              </Button>
            </div>
          )}
        </FieldRow>

        {openrouterTestResult ? (
          <div className="px-4 py-3">
            <div
              className={`rounded-md border px-3 py-2 text-xs ${
                openrouterTestResult.ok
                  ? "border-accent/40 bg-accent/10 text-foreground"
                  : "border-danger/40 bg-danger/10 text-danger-ink"
              }`}
              data-testid="llm-openrouter-test-result"
            >
              {openrouterTestResult.message}
            </div>
          </div>
        ) : null}

        <FieldRow
          description="Automatically routes requests to available free models on OpenRouter."
          label="OpenRouter model"
        >
          <Badge variant="neutral">
            {OPENROUTER_DISPLAY_NAME} ({OPENROUTER_MODEL_ID})
          </Badge>
        </FieldRow>

        <div className="space-y-1.5 border-t border-border/60 px-4 py-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">How to get a free OpenRouter API key</p>
          <ol className="list-inside list-decimal space-y-1">
            <li>
              Click <span className="font-medium text-foreground">Get API key</span> above (or visit{" "}
              <code className="rounded bg-surface px-1 py-0.5 text-2xs">openrouter.ai/keys</code>) and sign in.
            </li>
            <li>
              Click <span className="font-medium text-foreground">Create API Key</span>.
            </li>
            <li>Copy the key and paste it into the field above, then click Save key.</li>
          </ol>
        </div>
      </FieldGroup>

      <FieldGroup title="Usage scope">
        <div className="px-4 py-3 text-xs text-muted-foreground">
          The AI Slide Builder works inside <span className="font-medium text-foreground">Media › Presentations</span>{" "}
          (when creating a new deck or editing an existing `.pptx`) and is strictly limited to presentation creation and
          editing. Unrelated general-purpose questions are declined automatically.
        </div>
      </FieldGroup>
    </div>
  );
}
