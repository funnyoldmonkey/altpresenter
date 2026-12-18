import { useEffect, useState } from "react";
import { useI18n } from "@renderer/lib/i18n/i18n-provider";
import { Button, Callout, Caption, FieldGroup, FieldRow, Icon, Input, QrCode, Switch } from "@renderer/components/ui";
import { api } from "@renderer/lib/api";
import { toast } from "@renderer/lib/toast";
import { describeError } from "@renderer/lib/utils";
import { useRemoteStore } from "@renderer/stores/remote.store";
import { useSettingsStore } from "@renderer/stores/settings.store";

/** Settings ▸ Remote (owner, 2026-12-11): the phone remote's switch, its port, the QR code that pairs a phone, and
 *  «Disconnect all phones». The remote itself is in `src/renderer/src/remote/`, served by `main/remote/server.ts`. */
export function RemoteSection() {
  const { t } = useI18n();
  const enabled = useSettingsStore((s) => s.settings["remote.enabled"]);
  const port = useSettingsStore((s) => s.settings["remote.port"]);
  const update = useSettingsStore((s) => s.update);
  const status = useRemoteStore((s) => s.status);
  const [portDraft, setPortDraft] = useState(String(port));

  useEffect(() => setPortDraft(String(port)), [port]);

  const draftNumber = Number(portDraft);
  const portValid = Number.isInteger(draftNumber) && draftNumber >= 1024 && draftNumber <= 65535;
  const url = status?.urls[0] ?? null;

  async function savePort() {
    if (!portValid || draftNumber === port) return;
    try {
      await update({ "remote.port": draftNumber });
    } catch (error) {
      toast.danger(describeError(error, t("remote.settings.portDesc")));
    }
  }

  const teamUrl = status?.teamUrls[0] ?? null;

  async function disconnectTeam() {
    try {
      await api.remote.newTeamKey();
      toast.success(t("remote.team.disconnected"));
    } catch (error) {
      toast.danger(describeError(error, t("remote.team.disconnect")));
    }
  }

  async function disconnectAll() {
    try {
      await api.remote.newKey();
      toast.success(t("remote.settings.disconnected"));
    } catch (error) {
      toast.danger(describeError(error, t("remote.settings.disconnectAll")));
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <FieldGroup description={t("remote.settings.sectionDesc")} title={t("remote.settings.groupTitle")}>
        <FieldRow description={t("remote.settings.enableDesc")} label={t("remote.settings.enable")}>
          <Switch
            checked={enabled}
            data-testid="remote-enable"
            onChange={(e) => void update({ "remote.enabled": e.target.checked })}
          />
        </FieldRow>
        <FieldRow description={t("remote.settings.portDesc")} label={t("remote.settings.port")}>
          <Input
            aria-label={t("remote.settings.port")}
            className="w-24 tabular-nums"
            data-testid="remote-port"
            inputMode="numeric"
            onChange={(e) => setPortDraft(e.target.value.replace(/\D/g, "").slice(0, 5))}
            onKeyDown={(e) => {
              if (e.key === "Enter") void savePort();
            }}
            value={portDraft}
          />
          <Button disabled={!portValid || draftNumber === port} onClick={() => void savePort()} size="sm" variant="outline">
            {t("remote.settings.portSave")}
          </Button>
        </FieldRow>

        {enabled ? (
          <div className="flex flex-col gap-4 border-t border-border p-4" data-testid="remote-pairing">
            {status?.error ? (
              <p className="text-sm text-danger-ink" role="alert">
                {status.error}
              </p>
            ) : !status?.running ? (
              <Caption>{t("remote.settings.starting")}</Caption>
            ) : !url ? (
              <Caption>{t("remote.settings.noNetwork")}</Caption>
            ) : (
              <div className="flex flex-wrap items-start gap-6">
                <QrCode className="size-48 shrink-0" label={t("remote.settings.scan")} value={url} />
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <p className="text-sm font-medium text-foreground">{t("remote.settings.scan")}</p>
                    <Caption>{t("remote.settings.scanDesc")}</Caption>
                  </div>
                  <div className="flex flex-col gap-1">
                    <Caption>{t("remote.settings.address")}</Caption>
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 truncate rounded-sm bg-muted px-2 py-1 text-xs text-foreground select-all" data-testid="remote-url">
                        {url}
                      </code>
                      <Button
                        onClick={() =>
                          void navigator.clipboard
                            .writeText(url)
                            .then(() => toast.success(t("remote.settings.copied")))
                            .catch(() => undefined)
                        }
                        size="sm"
                        variant="outline"
                      >
                        <Icon name="copy" />
                        {t("remote.settings.copy")}
                      </Button>
                    </div>
                    {status.urls.length > 1 ? (
                      <Caption className="select-text">
                        {t("remote.settings.otherAddresses")}: {status.urls.slice(1).map((other) => new URL(other).host).join(", ")}
                      </Caption>
                    ) : null}
                  </div>
                  <p className="flex items-center gap-2 text-sm text-foreground" data-testid="remote-clients">
                    <Icon name="smartphone" />
                    {t("remote.settings.connected", { count: status.clients })}
                  </p>
                </div>
              </div>
            )}
          </div>
        ) : null}

        {enabled ? (
          <FieldRow description={t("remote.settings.disconnectAllDesc")} label={t("remote.settings.disconnectAll")}>
            <Button data-testid="remote-disconnect-all" onClick={() => void disconnectAll()} size="sm" variant="outline">
              {t("remote.settings.disconnectAll")}
            </Button>
          </FieldRow>
        ) : null}
      </FieldGroup>

      {/* The Worship Team's own QR code (owner, 2026-12-18): a phone that scans it sees the team's chord sheets and
          sets, and nothing that moves the projector. */}
      {enabled ? (
        <FieldGroup description={t("remote.team.groupDesc")} title={t("remote.team.groupTitle")}>
          <div className="flex flex-col gap-4 p-4" data-testid="team-pairing">
            {teamUrl && status?.running ? (
              <div className="flex flex-wrap items-start gap-6">
                <QrCode className="size-48 shrink-0" label={t("remote.team.scan")} value={teamUrl} />
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <p className="text-sm font-medium text-foreground">{t("remote.team.scan")}</p>
                    <Caption>{t("remote.team.scanDesc")}</Caption>
                  </div>
                  <div className="flex flex-col gap-1">
                    <Caption>{t("remote.settings.address")}</Caption>
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 truncate rounded-sm bg-muted px-2 py-1 text-xs text-foreground select-all" data-testid="team-url">
                        {teamUrl}
                      </code>
                      <Button
                        onClick={() =>
                          void navigator.clipboard
                            .writeText(teamUrl)
                            .then(() => toast.success(t("remote.settings.copied")))
                            .catch(() => undefined)
                        }
                        size="sm"
                        variant="outline"
                      >
                        <Icon name="copy" />
                        {t("remote.settings.copy")}
                      </Button>
                    </div>
                  </div>
                  <p className="flex items-center gap-2 text-sm text-foreground" data-testid="team-clients">
                    <Icon name="smartphone" />
                    {t("remote.team.connected", { count: status.teamClients })}
                  </p>
                </div>
              </div>
            ) : (
              <Caption>{t("remote.settings.starting")}</Caption>
            )}
          </div>
          <FieldRow description={t("remote.team.disconnectDesc")} label={t("remote.team.disconnect")}>
            <Button data-testid="team-disconnect-all" onClick={() => void disconnectTeam()} size="sm" variant="outline">
              {t("remote.team.disconnect")}
            </Button>
          </FieldRow>
        </FieldGroup>
      ) : null}

      {enabled ? (
        <Callout>
          <p className="font-medium">{t("remote.settings.notesTitle")}</p>
          <p>{t("remote.settings.noteWifi")}</p>
          <p>{t("remote.settings.noteFirewall")}</p>
        </Callout>
      ) : null}
    </div>
  );
}
