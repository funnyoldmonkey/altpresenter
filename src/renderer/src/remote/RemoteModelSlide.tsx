import { useEffect, useState, type ReactNode } from "react";
import { SlideView } from "@renderer/components/shared/slide-view/SlideView";
import { fontsChanged } from "@renderer/components/shared/slide-view/slide-metrics";
import type { SlideModel, SlideTextSettings } from "@shared/types/slide-model";
import { deckFontUrl, deckIdOfUrl, deckPartUrl } from "@shared/urls";
import { slideUrl } from "./client";

const MODEL_WARM_CAP_MS = 3000;
const REMOTE_SLIDE_TEXT: SlideTextSettings = { fallbackFont: null, locale: "en" };

const readyModels = new Map<string, SlideModel>();
const pendingModels = new Map<string, Promise<SlideModel | null>>();
const fontLoads = new Map<string, Promise<void>>();
const resolvers = new Map<number, (part: string) => string>();

function remotePartResolver(modelUrl: string): (part: string) => string {
  const deckId = deckIdOfUrl(modelUrl) ?? 0;
  let resolve = resolvers.get(deckId);
  if (!resolve) {
    resolve = (part: string) => slideUrl(deckPartUrl(deckId, part));
    resolvers.set(deckId, resolve);
  }
  return resolve;
}

function registerRemoteFonts(deckId: number, model: SlideModel): Promise<void> {
  return Promise.all(
    model.fonts.map((font) => {
      const url = slideUrl(deckFontUrl(deckId, font.part));
      let load = fontLoads.get(url);
      if (!load) {
        const face = new FontFace(font.family, `url("${url}")`, {
          weight: font.style.startsWith("bold") ? "700" : "400",
          style: font.style.toLowerCase().includes("italic") ? "italic" : "normal",
        });
        const loading = face.load().then(
          (loaded) => {
            document.fonts.add(loaded);
            fontsChanged();
          },
          () => undefined,
        );
        load = Promise.race([loading, new Promise<void>((resolve) => setTimeout(resolve, MODEL_WARM_CAP_MS))]);
        fontLoads.set(url, load);
      }
      return load;
    }),
  ).then(() => undefined);
}

function loadRemoteSlideModel(worshipUrl: string): Promise<SlideModel | null> {
  const cached = readyModels.get(worshipUrl);
  if (cached) return Promise.resolve(cached);
  const inFlight = pendingModels.get(worshipUrl);
  if (inFlight) return inFlight;

  const promise = (async (): Promise<SlideModel | null> => {
    try {
      const response = await fetch(slideUrl(worshipUrl));
      if (!response.ok) return null;
      const model = (await response.json()) as SlideModel;
      const deckId = deckIdOfUrl(worshipUrl) ?? 0;
      await Promise.race([
        registerRemoteFonts(deckId, model),
        new Promise<void>((resolve) => setTimeout(resolve, MODEL_WARM_CAP_MS)),
      ]);
      readyModels.set(worshipUrl, model);
      return model;
    } catch {
      return null;
    } finally {
      pendingModels.delete(worshipUrl);
    }
  })();

  pendingModels.set(worshipUrl, promise);
  return promise;
}

/**
 * Renders a native vector/image deck slide thumbnail on the Phone Remote using the
 * same `SlideView` renderer as the desktop app, proxied cleanly over `/api/slide`.
 */
export function RemoteModelSlide({ url }: { url: string }): ReactNode {
  const [shown, setShown] = useState<{ url: string; model: SlideModel } | null>(() => {
    const cached = readyModels.get(url);
    return cached ? { url, model: cached } : null;
  });

  useEffect(() => {
    const cached = readyModels.get(url);
    if (cached) {
      setShown((prev) => (prev?.url === url ? prev : { url, model: cached }));
      return;
    }
    let alive = true;
    void loadRemoteSlideModel(url).then((loaded) => {
      if (alive && loaded) setShown({ url, model: loaded });
    });
    return () => {
      alive = false;
    };
  }, [url]);

  if (!shown || shown.url !== url) return null;
  const ratio = shown.model.width / shown.model.height;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black"
      data-remote-slide-model={shown.url}
      style={{ containerType: "size" }}
    >
      <div style={{ width: `min(100cqw, ${ratio} * 100cqh)` }}>
        <SlideView key={shown.url} model={shown.model} resolve={remotePartResolver(shown.url)} text={REMOTE_SLIDE_TEXT} />
      </div>
    </div>
  );
}
