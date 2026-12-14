import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Button, Icon, type IconName } from "@renderer/components/ui";
import type { RemotePlateRow, RemoteTimerRow } from "@shared/types/remote";
import { rpc } from "../client";
import { PickRow, TabSection, type RemoteContext } from "../RemoteApp";

const TOOL_ICON: Record<string, IconName> = { countdown: "hourglass", "countdown-to-time": "alarm", clock: "clock", stopwatch: "timer" };

/** Timers and overlays, like the PC's Functions tab: picked here, sent with GO LIVE. */
export function FunctionsTab({ active = true, context }: { active?: boolean; context: RemoteContext }) {
  const t = useT();
  const [timers, setTimers] = useState<RemoteTimerRow[] | null>(null);
  const [plates, setPlates] = useState<RemotePlateRow[] | null>(null);
  const reqIdRef = useRef(0);

  const loadFunctions = useCallback((initial: boolean) => {
    const reqId = ++reqIdRef.current;
    void rpc<RemoteTimerRow[]>({ op: "timers" })
      .then((list) => {
        if (reqIdRef.current === reqId) setTimers(list);
      })
      .catch(() => {
        if (reqIdRef.current === reqId && initial) setTimers([]);
      });
    void rpc<RemotePlateRow[]>({ op: "plates" })
      .then((list) => {
        if (reqIdRef.current === reqId) setPlates(list);
      })
      .catch(() => {
        if (reqIdRef.current === reqId && initial) setPlates([]);
      });
  }, []);

  useEffect(() => {
    loadFunctions(true);
  }, [loadFunctions]);

  const wasActiveRef = useRef(active);
  useEffect(() => {
    const wasActive = wasActiveRef.current;
    wasActiveRef.current = active;
    if (active && !wasActive) loadFunctions(false);
  }, [active, loadFunctions]);
  const live = context.state.live;
  const liveTimer = live.kind === "timer" ? live.sceneId : null;
  const ready = context.ready?.target;
  return (
    <div className="flex flex-col">
      <TabSection title={t("remote.timers")}>
        {timers?.length === 0 ? <p className="text-sm text-muted-foreground">{t("remote.noTimers")}</p> : null}
        <div className="flex flex-col gap-1">
          {timers?.map((timer) => {
            const running = context.state.timerRun?.sceneId === timer.id;
            return (
              <PickRow
                detail={running ? t("remote.timerArmed") : null}
                key={timer.id}
                leading={<Icon className="text-muted-foreground" name={TOOL_ICON[timer.tool] ?? "timer"} />}
                live={liveTimer === timer.id}
                onPick={() => context.pick({ label: timer.name, target: { kind: "timer", sceneId: timer.id } })}
                picked={ready?.kind === "timer" && ready.sceneId === timer.id}
                testId="remote-timer-row"
              >
                {timer.name}
              </PickRow>
            );
          })}
        </div>
      </TabSection>
      <TabSection title={t("remote.overlays")}>
        {plates?.length === 0 ? <p className="text-sm text-muted-foreground">{t("remote.noOverlays")}</p> : null}
        <div className="flex flex-col gap-1">
          {plates?.map((plate) => {
            const up = context.state.platesUp.includes(plate.id);
            return (
              <div className="flex items-center gap-2" key={plate.id}>
                <div className="min-w-0 flex-1">
                  <PickRow
                    leading={<Icon className="text-muted-foreground" name="overlay" />}
                    live={up}
                    onPick={() => context.pick({ label: plate.name, target: { kind: "plate", plateId: plate.id } })}
                    picked={ready?.kind === "plate" && ready.plateId === plate.id}
                    testId="remote-plate-row"
                  >
                    {plate.name}
                  </PickRow>
                </div>
                {up ? (
                  <Button onClick={() => void context.act({ op: "plate.hide", plateId: plate.id })} size="touch" variant="outline">
                    {t("remote.takeDown")}
                  </Button>
                ) : null}
              </div>
            );
          })}
        </div>
      </TabSection>
    </div>
  );
}
