import { useEffect, useRef } from "react";
import { cn } from "@renderer/lib/utils";
import { useInputStream } from "@renderer/lib/input-streams";
import { inputFeed, type VideoInput } from "@shared/types/inputs";

/**
 * A camera or capture device's live picture, silent, filling its box (owner, 2026-12-17: the Inputs list and the BG
 * popup show it moving). The device is opened once per window and shared (`useInputStream`), so a thumbnail costs no
 * second camera. Black while it opens or while it is unplugged.
 */
export function InputPicture({ className, input }: { className?: string | undefined; input: VideoInput }) {
  const stream = useInputStream(inputFeed(input, false));
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (element.srcObject !== stream) element.srcObject = stream;
    if (stream) void element.play().catch(() => undefined);
  }, [stream]);
  return (
    <video
      aria-hidden="true"
      autoPlay
      className={cn("size-full bg-black object-cover", className)}
      data-input-picture={input.id}
      muted
      playsInline
      ref={ref}
    />
  );
}
