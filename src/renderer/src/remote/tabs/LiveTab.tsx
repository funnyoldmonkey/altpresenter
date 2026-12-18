import { useEffect, useState } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Button, Icon } from "@renderer/components/ui";
import { cn } from "@renderer/lib/utils";
import { formatTimerClock } from "@shared/timer";
import type { RemoteDeckSlide, RemoteLive, RemotePlateRow } from "@shared/types/remote";
import { rpc, slideUrl } from "../client";
import { RemoteModelSlide } from "../RemoteModelSlide";
import { PickRow, TabSection, type RemoteContext } from "../RemoteApp";

/** Whatever is on the projector, with its own controls: the PC's LIVE column, for a thumb. */
export function LiveTab({ context }: { context: RemoteContext }) {
  const t = useT();
  const { live, media } = context.state;
  return (
    <div className="flex flex-col" data-testid="remote-live-tab">
      {live.kind === "none" ? <p className="p-6 text-center text-sm text-muted-foreground">{t("remote.nothingLive")}</p> : null}
      {live.kind === "song" ? <LiveSong context={context} live={live} /> : null}
      {live.kind === "bible" ? <LiveBible context={context} live={live} /> : null}
      {live.kind === "deck" ? <LiveDeck context={context} live={live} /> : null}
      {live.kind === "video" ? <LiveVideo context={context} name={live.name} /> : null}
      {live.kind === "image" ? (
        <TabSection title={t("remote.liveImage")}>
          <p className="text-sm">{live.name}</p>
        </TabSection>
      ) : null}
      {live.kind === "timer" ? <LiveTimer context={context} live={live} /> : null}
      {live.kind === "background" ? (
        <TabSection title={t("remote.liveBackground")}>
          <p className="text-sm">{live.name}</p>
        </TabSection>
      ) : null}
      {live.kind === "input" ? (
        <TabSection title={t("remote.liveInput")}>
          <p className="text-sm">{live.name}</p>
        </TabSection>
      ) : null}
      {media.audio.length > 0 ? <LiveAudio context={context} /> : null}
      <PlatesUp context={context} />
    </div>
  );
}

function LiveSong({ context, live }: { context: RemoteContext; live: Extract<RemoteLive, { kind: "song" }> }) {
  const t = useT();
  return (
    <>
      <TabSection
        pinned
        title={live.title}
        trailing={
          <Button onClick={() => void context.act({ op: "song.lyrics" })} size="sm" toggled={live.lyricsHidden} toggledTone="warning" variant="outline">
            <Icon name={live.lyricsHidden ? "eyeOff" : "eye"} />
            {live.lyricsHidden ? t("remote.showLyrics") : t("remote.hideLyrics")}
          </Button>
        }
      />
      {/* No section buttons on a phone (owner, 2026-12-11): the lyrics themselves are what is read and tapped. */}
      <TabSection>
        <div className="flex flex-col gap-1">
          {live.slides.map((slide, i) => (
            <PickRow
              autoScroll={live.slideIndex === i + 1}
              key={i}
              leading={<span className="w-8 self-start pt-0.5 text-xs font-semibold text-muted-foreground">{slide.short}</span>}
              live={live.slideIndex === i + 1}
              onPick={() => void context.act({ op: "song.slide", index: i + 1 })}
              testId="remote-song-slide"
            >
              <span className="whitespace-pre-line">{slide.lines.join("\n") || "…"}</span>
            </PickRow>
          ))}
        </div>
      </TabSection>
    </>
  );
}

function LiveBible({ context, live }: { context: RemoteContext; live: Extract<RemoteLive, { kind: "bible" }> }) {
  const t = useT();
  const [range, setRange] = useState(false);
  const [rangeStart, setRangeStart] = useState<number | null>(null);
  const chapter = live.chapter;
  function pick(index: number) {
    if (range && rangeStart === null) {
      setRangeStart(index);
      return;
    }
    const from = range && rangeStart !== null ? Math.min(rangeStart, index) : index;
    const to = range && rangeStart !== null ? Math.max(rangeStart, index) : index;
    setRangeStart(null);
    setRange(false);
    void context.act({ op: "bible.verse", startIndex: from, endIndex: to });
  }
  const start = chapter?.startIndex ?? null;
  const end = chapter?.endIndex ?? start;
  return (
    <>
      <TabSection
        pinned
        title={live.reference}
        trailing={
          <Button onClick={() => void context.act({ op: "bible.text" })} size="sm" toggled={live.textHidden} toggledTone="warning" variant="outline">
            <Icon name={live.textHidden ? "eyeOff" : "eye"} />
            {live.textHidden ? t("remote.showText") : t("remote.hideText")}
          </Button>
        }
      >
        {chapter ? (
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{chapter.label}</p>
            <Button
              data-testid="remote-live-range"
              onClick={() => {
                setRange((was) => !was);
                setRangeStart(null);
              }}
              size="sm"
              toggled={range}
              variant="outline"
            >
              {t("remote.range")}
            </Button>
          </div>
        ) : null}
        {range ? <p className="text-xs text-accent-ink">{rangeStart === null ? t("remote.rangeFirst") : t("remote.rangeLast")}</p> : null}
      </TabSection>
      <TabSection>
        {chapter ? (
          <>
            <div className="flex flex-col gap-1">
              {chapter.verses.map((verse, i) => (
                <PickRow
                  autoScroll={start === i}
                  key={verse.verse}
                  leading={<span className="w-7 text-right text-xs font-semibold text-muted-foreground">{verse.verse}</span>}
                  live={start !== null && end !== null && i >= start && i <= end}
                  onPick={() => pick(i)}
                  picked={rangeStart === i}
                  testId="remote-live-verse"
                >
                  <span className="line-clamp-2 whitespace-normal">{verse.text}</span>
                </PickRow>
              ))}
            </div>
          </>
        ) : null}
      </TabSection>
    </>
  );
}

function LiveDeck({ context, live }: { context: RemoteContext; live: Extract<RemoteLive, { kind: "deck" }> }) {
  const t = useT();
  const [slides, setSlides] = useState<RemoteDeckSlide[]>([]);
  useEffect(() => {
    let alive = true;
    void rpc<RemoteDeckSlide[]>({ op: "deck.slides", assetId: live.assetId })
      .then((list) => {
        if (alive) setSlides(list);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [live.assetId, live.total]);
  return (
    <TabSection title={live.name} trailing={<span className="text-sm text-muted-foreground">{t("remote.slideOf", { index: live.slideIndex, total: live.total })}</span>}>
      <div className="grid grid-cols-2 gap-2">
        {slides.map((slide) => {
          const hasVisual = Boolean(slide.image || slide.model);
          return (
            <button
              className={cn(
                "focus-ring-inset relative flex aspect-video items-center justify-center overflow-hidden rounded-md border bg-card text-sm font-medium",
                live.slideIndex === slide.index ? "border-on-air ring-2 ring-on-air" : "border-border",
              )}
              data-live={live.slideIndex === slide.index || undefined}
              data-testid="remote-deck-slide"
              key={slide.index}
              onClick={() => void context.act({ op: "deck.slide", index: slide.index })}
              type="button"
            >
              {slide.image ? (
                <img alt="" className="size-full object-cover" loading="lazy" src={slideUrl(slide.image)} />
              ) : slide.model ? (
                <RemoteModelSlide url={slide.model} />
              ) : (
                slide.index
              )}
              {hasVisual ? (
                <span className="absolute bottom-0.5 left-0.5 z-10 rounded-sm bg-card/90 px-1 text-xs">{slide.index}</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </TabSection>
  );
}

function clock(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "–:––";
  const whole = Math.max(0, Math.floor(seconds));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = String(whole % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

function Transport({
  duration,
  name,
  onSeek,
  onToggle,
  onVolume,
  paused,
  position,
  testId,
  trailing,
  volume,
}: {
  duration: number | null;
  name: string;
  onSeek?: ((seconds: number) => void) | undefined;
  onToggle: () => void;
  onVolume: (volume: number) => void;
  paused: boolean;
  position: number;
  testId: string;
  trailing?: React.ReactNode;
  volume: number;
}) {
  const t = useT();
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-border bg-card p-2.5" data-testid={testId}>
      <div className="flex items-center gap-2">
        <Button aria-label={paused ? t("remote.play") : t("remote.pause")} data-testid={`${testId}-toggle`} onClick={onToggle} size="touch" variant="outline">
          <Icon className="size-5" name={paused ? "play" : "pause"} />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {clock(position)} / {clock(duration)}
          </p>
        </div>
        {trailing}
      </div>
      {onSeek && duration ? (
        <input
          aria-label={t("remote.position")}
          className="h-8 w-full accent-[var(--color-accent)]"
          max={duration}
          min={0}
          onChange={(e) => onSeek(Number(e.target.value))}
          step={1}
          type="range"
          value={Math.min(position, duration)}
        />
      ) : null}
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon name="volume" />
        <input
          aria-label={t("remote.volume")}
          className="h-8 flex-1 accent-[var(--color-accent)]"
          max={100}
          min={0}
          onChange={(e) => onVolume(Number(e.target.value) / 100)}
          type="range"
          value={Math.round(volume * 100)}
        />
        <span className="w-9 text-right tabular-nums">{Math.round(volume * 100)}%</span>
      </label>
    </div>
  );
}

function LiveVideo({ context, name }: { context: RemoteContext; name: string }) {
  const t = useT();
  const video = context.state.media.video;
  if (!video) return null;
  return (
    <TabSection title={t("remote.liveVideo")}>
      <Transport
        duration={video.durationSeconds}
        name={name}
        onSeek={(seconds) => void context.act({ op: "video.seek", seconds })}
        onToggle={() => void context.act({ op: "video.toggle" })}
        onVolume={(volume) => void context.act({ op: "video.volume", volume })}
        paused={video.paused}
        position={video.positionSeconds}
        testId="remote-video"
        volume={video.volume}
      />
    </TabSection>
  );
}

function LiveAudio({ context }: { context: RemoteContext }) {
  const t = useT();
  return (
    <TabSection title={t("remote.liveAudio")}>
      {context.state.media.audio.map((track) => (
        <Transport
          duration={track.durationSeconds}
          key={track.trackId}
          name={track.name}
          onToggle={() => void context.act({ op: "audio.toggle", trackId: track.trackId })}
          onVolume={(volume) => void context.act({ op: "audio.volume", trackId: track.trackId, volume })}
          paused={track.paused}
          position={track.positionSeconds}
          testId="remote-audio"
          trailing={
            <Button aria-label={t("remote.stopAudio")} onClick={() => void context.act({ op: "audio.stop", trackId: track.trackId })} size="touch" variant="ghost">
              <Icon name="close" />
            </Button>
          }
          volume={track.volume}
        />
      ))}
    </TabSection>
  );
}

function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

function LiveTimer({ context, live }: { context: RemoteContext; live: Extract<RemoteLive, { kind: "timer" }> }) {
  const t = useT();
  const running = live.clock.mode === "clock" || ("state" in live.clock && live.clock.state === "running");
  const now = useNow(true);
  return (
    <TabSection title={live.name}>
      <p className="text-center text-5xl font-light tabular-nums" data-testid="remote-timer-value">
        {formatTimerClock(live.clock, now, live.format)}
      </p>
      {live.clock.mode !== "clock" ? (
        <div className="grid grid-cols-2 gap-2">
          <Button data-testid="remote-timer-toggle" onClick={() => void context.act({ op: "timer.toggle", sceneId: live.sceneId })} size="touch" variant="outline">
            <Icon name={running ? "pause" : "play"} />
            {running ? t("remote.pause") : t("remote.start")}
          </Button>
          <Button onClick={() => void context.act({ op: "timer.reset", sceneId: live.sceneId })} size="touch" variant="outline">
            <Icon name="restart" />
            {t("remote.reset")}
          </Button>
        </div>
      ) : null}
    </TabSection>
  );
}

function PlatesUp({ context }: { context: RemoteContext }) {
  const t = useT();
  const up = context.state.platesUp;
  const [plates, setPlates] = useState<RemotePlateRow[]>([]);
  useEffect(() => {
    if (up.length === 0) return;
    let alive = true;
    void rpc<RemotePlateRow[]>({ op: "plates" })
      .then((list) => {
        if (alive) setPlates(list);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [up.length]);
  if (up.length === 0) return null;
  return (
    <TabSection title={t("remote.overlaysUp")}>
      {up.map((id) => (
        <div className="flex items-center gap-2" key={id}>
          <span className="min-w-0 flex-1 truncate text-sm">{plates.find((p) => p.id === id)?.name ?? "…"}</span>
          <Button onClick={() => void context.act({ op: "plate.hide", plateId: id })} size="touch" variant="outline">
            {t("remote.takeDown")}
          </Button>
        </div>
      ))}
    </TabSection>
  );
}
