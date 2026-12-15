import { useEffect, useState } from "react";
import { Badge, Button, FieldGroup, FieldRow, Icon, Input, Select } from "@renderer/components/ui";
import { api } from "@renderer/lib/api";
import { toast } from "@renderer/lib/toast";
import { cn, describeError } from "@renderer/lib/utils";
import { useSettingsStore } from "@renderer/stores/settings.store";
import { AI_MODELS, getFallbackAiModel, type AiModelId, type AiTestResult } from "@shared/types/ai";

/** Settings › AI Settings: OpenRouter model selector (Muse Ember 1.1 default + OpenRouter Free failover) and API key management. */
export function AiSection() {
  const savedModel = useSettingsStore((s) => s.settings["ai.model"]);
  const savedKey = useSettingsStore((s) => s.settings["ai.openrouterApiKey"]);
  const updateSettings = useSettingsStore((s) => s.update);

  const [keyDraft, setKeyDraft] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<AiTestResult | null>(null);

  const hasCustomKey = Boolean(savedKey && savedKey.trim().length > 0);
  const fallbackId = getFallbackAiModel(savedModel);
  const fallbackLabel = AI_MODELS.find((m) => m.id === fallbackId)?.label ?? fallbackId;

  useEffect(() => {
    if (!testResult) return;
    const timer = window.setTimeout(() => {
      setTestResult(null);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [testResult]);

  async function handleModelChange(nextModel: AiModelId): Promise<void> {
    setTestResult(null);
    try {
      await updateSettings({ "ai.model": nextModel });
    } catch (error) {
      toast.danger(describeError(error, "Could not save AI model."));
    }
  }

  async function handleSaveCustomKey(): Promise<void> {
    const trimmed = keyDraft.trim();
    if (!trimmed) return;
    setSavingKey(true);
    setTestResult(null);
    try {
      await updateSettings({ "ai.openrouterApiKey": trimmed });
      setKeyDraft("");
      toast.success("Custom OpenRouter API key saved.");
    } catch (error) {
      toast.danger(describeError(error, "Could not save API key."));
    } finally {
      setSavingKey(false);
    }
  }

  async function handleRestoreDefaultKey(): Promise<void> {
    setSavingKey(true);
    setTestResult(null);
    try {
      await updateSettings({ "ai.openrouterApiKey": null });
      setKeyDraft("");
      toast.success("Restored built-in default OpenRouter API key.");
    } catch (error) {
      toast.danger(describeError(error, "Could not restore default key."));
    } finally {
      setSavingKey(false);
    }
  }

  async function handleTestConnection(): Promise<void> {
    if (testing) return;
    setTesting(true);
    setTestResult(null);
    try {
      const draft = keyDraft.trim();
      const result = await api.ai.testConnection({
        model: savedModel,
        ...(draft ? { customKeyOverride: draft } : {}),
      });
      setTestResult(result);
    } catch (error) {
      setTestResult({
        ok: false,
        model: savedModel,
        message: describeError(error, "Could not reach OpenRouter."),
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <FieldGroup
        description="Configure OpenRouter AI for the Presentation Editor's AI Builder. Strictly scoped to creating and editing presentations."
        title="Model"
      >
        <FieldRow
          description="Primary model used when generating or editing slides from your outline."
          label="Default model"
        >
          <Select
            aria-label="Default AI model"
            data-testid="ai-model-select"
            onChange={(value) => void handleModelChange(value as AiModelId)}
            options={AI_MODELS.map((m) => ({ label: m.label, value: m.id }))}
            value={savedModel}
          />
        </FieldRow>

        <FieldRow
          description={`If the selected model is rate-limited or unavailable, ${fallbackLabel} takes over seamlessly.`}
          label={
            <span className="flex items-center gap-2">
              <span>Automatic backup</span>
              <Badge variant="neutral">Failover ready</Badge>
            </span>
          }
        >
          <span className="text-xs font-medium text-muted-foreground">{fallbackLabel}</span>
        </FieldRow>
      </FieldGroup>

      <FieldGroup
        description="AltPresenter includes a built-in default OpenRouter key so AI Builder works immediately, or you can enter your own key anytime."
        title="OpenRouter API Key"
      >
        <div className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-foreground">API key status</span>
              <Badge data-testid="ai-key-status-badge" variant={hasCustomKey ? "blue" : "neutral"}>
                {hasCustomKey ? "Custom key" : "Built-in default"}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                data-testid="ai-test-btn"
                disabled={testing || savingKey}
                loading={testing}
                loadingLabel="Testing…"
                onClick={() => void handleTestConnection()}
                size="sm"
                variant="outline"
              >
                <Icon name="sparkles" />
                Test connection
              </Button>
              {hasCustomKey ? (
                <Button
                  data-testid="ai-key-restore"
                  disabled={savingKey || testing}
                  onClick={() => void handleRestoreDefaultKey()}
                  size="sm"
                  variant="outline"
                >
                  <Icon name="restart" />
                  Restore default
                </Button>
              ) : null}
              <Button
                onClick={() => void api.ai.openKeyPage()}
                size="sm"
                variant="ghost"
              >
                Get API key
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Input
              aria-label="Custom OpenRouter API key"
              autoComplete="off"
              className="flex-1"
              data-testid="ai-key-input"
              disabled={savingKey}
              onChange={(e) => setKeyDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && keyDraft.trim()) {
                  e.preventDefault();
                  void handleSaveCustomKey();
                }
              }}
              placeholder={
                hasCustomKey
                  ? "Custom key active (enter a new key to replace it)"
                  : "Using built-in default key (optional: paste your own OpenRouter key)"
              }
              type="password"
              value={keyDraft}
            />
            <Button
              data-testid="ai-key-save"
              disabled={savingKey || !keyDraft.trim()}
              loading={savingKey}
              onClick={() => void handleSaveCustomKey()}
              size="sm"
              variant="primary"
            >
              Save key
            </Button>
          </div>

          {testResult ? (
            <div
              className={cn(
                "mt-3 rounded-md border px-3 py-2 text-xs",
                testResult.ok
                  ? "border-accent/40 bg-accent/10 text-foreground"
                  : "border-danger/40 bg-danger/10 text-danger-ink",
              )}
              data-testid="ai-test-status"
              role="status"
            >
              <span>{testResult.message}</span>
              {testResult.ok && testResult.latencyMs !== undefined ? (
                <span className="ml-2 text-muted-foreground tabular-nums">({testResult.latencyMs} ms)</span>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="border-t border-border p-4">
          <ol className="space-y-1 text-xs text-muted-foreground">
            <li>1. Built-in default works out of the box with zero setup.</li>
            <li>
              2. To use your own quota, click <strong>Get API key</strong> (openrouter.ai/keys), paste it above, and click{" "}
              <strong>Save key</strong>.
            </li>
            <li>
              3. Click <strong>Restore default</strong> anytime to switch back to the built-in key.
            </li>
          </ol>
        </div>
      </FieldGroup>
    </div>
  );
}
