/**
 * Settings ▸ Canva is a tab that opens a window, not a page (v1.0.26): clicked it reports itself, but it is never the
 * selected tab, owns no panel, and walking the list with the arrows passes it by — an arrow must not open a window.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { Tabs } from "@renderer/components/ui";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mount(value: string, onChange: (value: string) => void): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  act(() =>
    createRoot(host).render(
      createElement(Tabs<string>, {
        idBase: "test",
        onChange,
        tabs: [
          { label: "YouTube", value: "youtube" },
          { label: "Canva", opens: true, value: "canva" },
          { label: "AI Settings", value: "ai" },
        ],
        value,
        variant: "sidebar",
      }),
    ),
  );
  return host;
}

test("the opening tab is never selected and has no panel, but a click reports it", () => {
  const onChange = vi.fn();
  const host = mount("youtube", onChange);
  const canva = host.querySelector<HTMLButtonElement>('[data-tab="canva"]')!;
  expect(canva.getAttribute("aria-selected")).toBe("false");
  expect(canva.hasAttribute("aria-controls")).toBe(false);
  expect(canva.tabIndex).toBe(-1);
  act(() => canva.click());
  expect(onChange).toHaveBeenCalledWith("canva");
});

test("the arrows walk past it, both ways", () => {
  const down = vi.fn();
  const youtube = mount("youtube", down).querySelector<HTMLButtonElement>('[data-tab="youtube"]')!;
  act(() => {
    youtube.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  expect(down).toHaveBeenCalledExactlyOnceWith("ai");

  const up = vi.fn();
  const ai = mount("ai", up).querySelector<HTMLButtonElement>('[data-tab="ai"]')!;
  act(() => {
    ai.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
  });
  expect(up).toHaveBeenCalledExactlyOnceWith("youtube");
});
