import { useEffect, useState } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Icon, type IconName } from "@renderer/components/ui";
import type { RemoteScheduleRow } from "@shared/types/remote";
import { rpc } from "../client";
import { PickRow, TabSection, type RemoteContext } from "../RemoteApp";

const ICONS: Record<string, IconName> = { song: "song", bible: "bible", media: "media", ppt: "ppt", utility: "timer", plate: "overlay" };

/** The order of service, to use, never to edit (owner, 2026-12-11). */
export function ScheduleTab({ context }: { context: RemoteContext }) {
  const t = useT();
  const [rows, setRows] = useState<RemoteScheduleRow[] | null>(null);
  const version = context.state.schedule.version;
  useEffect(() => {
    let alive = true;
    void rpc<RemoteScheduleRow[]>({ op: "schedule" })
      .then((list) => {
        if (alive) setRows(list);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [version]);
  const picked = context.ready?.target.kind === "schedule" ? context.ready.target.itemId : null;
  return (
    <TabSection title={t("remote.tabs.schedule")}>
      {rows === null ? <p className="text-sm text-muted-foreground">{t("remote.loading")}</p> : null}
      {rows?.length === 0 ? <p className="text-sm text-muted-foreground">{t("remote.emptySchedule")}</p> : null}
      <div className="flex flex-col gap-1">
        {rows?.map((row) => (
          <PickRow
            detail={row.detail}
            key={row.itemId}
            leading={
              <span className="flex w-10 items-center gap-1 text-xs text-muted-foreground tabular-nums">
                {row.index + 1}
                <Icon name={ICONS[row.kind] ?? "file"} />
              </span>
            }
            live={context.state.schedule.activeIndex === row.index}
            onPick={() => context.pick({ label: row.label, detail: row.detail ?? undefined, target: { kind: "schedule", index: row.index, itemId: row.itemId } })}
            picked={picked === row.itemId}
            testId="remote-schedule-row"
          >
            {row.label}
          </PickRow>
        ))}
      </div>
    </TabSection>
  );
}
