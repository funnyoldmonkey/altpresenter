import { useEffect, useState } from "react";
import { CLOSED_CANVA_WINDOW, type CanvaWindowState } from "@shared/types/canva";
import { api } from "@renderer/lib/api";
import { onIpc } from "@renderer/lib/ipc";

/** The Canva window's state as main tells it (`canva-window`): its pill in the top bar, its own bar's buttons. */
export function useCanvaWindow(): CanvaWindowState {
  const [state, setState] = useState<CanvaWindowState>(CLOSED_CANVA_WINDOW);
  useEffect(() => {
    let live = true;
    const stop = onIpc("canva-window", (next) => setState(next));
    void api.canva
      .state()
      .then((next) => {
        if (live) setState(next);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      stop();
    };
  }, []);
  return state;
}
