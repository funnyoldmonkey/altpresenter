import { useEffect, useState } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import {
  Button,
  Callout,
  DialogContent,
  DialogFooter,
  DialogHeader,
  FieldLayoutContext,
  FieldRow,
  Input,
  Segmented,
  Select,
  Switch,
} from "@renderer/components/ui";
import { Modal, ModalTitle } from "@renderer/components/shared/modal";
import { InputPicture } from "@renderer/components/shared/input-picture";
import { findInputDevice, useInputState } from "@renderer/lib/input-streams";
import { newInputId, saveInput } from "@renderer/lib/actions/inputs";
import { useInputDevicesStore } from "@renderer/stores/input-devices.store";
import { INPUT_NAME_MAX, type InputAudio, type InputFit, type InputQuality, type VideoInput } from "@shared/types/inputs";

const AUTO = "auto";
const NONE = "none";

/**
 * Adds an input or edits one (owner, 2026-12-17): its name, the device, Fill or Fit, the quality (Best unless the
 * computer struggles) and its sound — the device's own, none, or another sound device. The picture above the fields is
 * the device live, as the projector will show it.
 */
export function InputDialog({
  input,
  onOpenChange,
  open,
}: {
  /** `null`: a new input. */
  input: VideoInput | null;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const t = useT();
  const devices = useInputDevicesStore((s) => s.video);
  const audioDevices = useInputDevicesStore((s) => s.audio);
  const [draft, setDraft] = useState<VideoInput | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useInputState(draft?.id ?? null) === "busy";

  // Each opening starts from the input as saved, or — new — from the first device, named after it.
  useEffect(() => {
    if (!open) return;
    if (input) {
      setDraft(input);
      return;
    }
    const first = useInputDevicesStore.getState().video[0];
    setDraft({
      id: newInputId(),
      name: (first?.label ?? "").slice(0, INPUT_NAME_MAX),
      deviceId: first?.deviceId ?? "",
      deviceLabel: first?.label ?? "",
      fit: "cover",
      quality: "best",
      audio: { kind: "auto" },
      useAsBackground: true,
    });
  }, [open, input]);

  if (!draft) return null;
  const patch = (next: Partial<VideoInput>) => setDraft((current) => (current ? { ...current, ...next } : current));
  const device = findInputDevice(draft, devices);
  // The device as saved, offered even while unplugged, so editing an input never silently swaps it.
  const deviceOptions = [
    ...devices.map((d) => ({ label: d.label || d.deviceId, value: d.deviceId })),
    ...(device || !draft.deviceId ? [] : [{ label: `${draft.deviceLabel} (${t("inputs.notConnected")})`, value: draft.deviceId }]),
  ];
  const audioValue = draft.audio.kind === "device" ? draft.audio.deviceId : draft.audio.kind;
  const audioOptions = [
    { label: t("inputs.audioAuto"), value: AUTO },
    { label: t("inputs.audioNone"), value: NONE },
    ...audioDevices.map((d) => ({ label: d.label || d.deviceId, value: d.deviceId })),
    ...(draft.audio.kind === "device" && !audioDevices.some((d) => d.deviceId === audioValue)
      ? [{ label: draft.audio.label, value: audioValue }]
      : []),
  ];
  const canSave = draft.name.trim() !== "" && draft.deviceId !== "" && !saving;

  async function save() {
    if (!draft || !canSave) return;
    setSaving(true);
    const saved = await saveInput({ ...draft, name: draft.name.trim() });
    setSaving(false);
    if (saved) onOpenChange(false);
  }

  return (
    <Modal onOpenChange={onOpenChange} open={open} size="sm">
      <DialogHeader>
        <ModalTitle>{input ? t("inputs.editTitle") : t("inputs.newTitle")}</ModalTitle>
      </DialogHeader>
      {/* The editors' sidebar layout: the label in its own column, the control beside it, the description under both —
          a long hint in a narrow column beside a wide control stood five lines tall (owner, 2026-12-17). */}
      <FieldLayoutContext value="compact">
      <DialogContent className="flex flex-col gap-3">
        {devices.length === 0 && !input ? (
          <Callout className="py-2" role="status" tone="warning">
            {t("inputs.noDevices")}
          </Callout>
        ) : (
          <div className="aspect-video w-full overflow-hidden rounded-md" data-testid="input-dialog-picture">
            {draft.deviceId ? <InputPicture className={draft.fit === "contain" ? "object-contain" : undefined} input={draft} /> : null}
          </div>
        )}
        {busy ? (
          <Callout className="py-2" role="status" tone="warning">
            {t("inputs.busy")}. {t("inputs.busyNoticeHint")}
          </Callout>
        ) : null}
        <FieldRow label={t("inputs.name")}>
          <Input
            aria-label={t("inputs.name")}
            maxLength={INPUT_NAME_MAX}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder={t("inputs.namePlaceholder")}
            value={draft.name}
          />
        </FieldRow>
        <FieldRow label={t("inputs.device")}>
          <Select
            aria-label={t("inputs.device")}
            disabled={deviceOptions.length === 0}
            onChange={(value) => {
              const picked = devices.find((d) => d.deviceId === value);
              if (!picked) return;
              const renamed = draft.name.trim() === "" || draft.name === draft.deviceLabel;
              patch({
                deviceId: picked.deviceId,
                deviceLabel: picked.label,
                ...(renamed ? { name: picked.label.slice(0, INPUT_NAME_MAX) } : {}),
              });
            }}
            options={deviceOptions}
            value={draft.deviceId}
          />
        </FieldRow>
        <FieldRow description={t("inputs.fitHint")} label={t("inputs.fit")}>
          <Segmented<InputFit>
            label={t("inputs.fit")}
            onChange={(fit) => patch({ fit })}
            options={[
              { label: t("inputs.fitCover"), value: "cover" },
              { label: t("inputs.fitContain"), value: "contain" },
            ]}
            value={draft.fit}
          />
        </FieldRow>
        <FieldRow description={t("inputs.qualityHint")} label={t("inputs.quality")}>
          <Segmented<InputQuality>
            label={t("inputs.quality")}
            onChange={(quality) => patch({ quality })}
            options={[
              { label: t("inputs.qualityBest"), value: "best" },
              { label: "1080p", value: "1080p" },
              { label: "720p", value: "720p" },
            ]}
            value={draft.quality}
          />
        </FieldRow>
        <FieldRow description={t("inputs.audioHint")} label={t("inputs.audio")}>
          <Select
            aria-label={t("inputs.audio")}
            onChange={(value) => {
              let audio: InputAudio;
              if (value === AUTO) audio = { kind: "auto" };
              else if (value === NONE) audio = { kind: "none" };
              else {
                const picked = audioDevices.find((d) => d.deviceId === value);
                audio = picked ? { kind: "device", deviceId: picked.deviceId, label: picked.label } : draft.audio;
              }
              patch({ audio });
            }}
            options={audioOptions}
            value={audioValue}
          />
        </FieldRow>
        <FieldRow description={t("inputs.useAsBackgroundHint")} label={t("inputs.useAsBackground")}>
          <Switch checked={draft.useAsBackground} onChange={(e) => patch({ useAsBackground: e.target.checked })} />
        </FieldRow>
      </DialogContent>
      </FieldLayoutContext>
      <DialogFooter>
        <Button onClick={() => onOpenChange(false)} variant="ghost">
          {t("common.cancel")}
        </Button>
        <Button data-testid="input-dialog-save" disabled={!canSave} loading={saving} onClick={() => void save()} variant="primary">
          {t("common.save")}
        </Button>
      </DialogFooter>
    </Modal>
  );
}
