import { create } from "zustand";
import type { EditableElement } from "@shared/types/deck-editor";

/**
 * The presentation editor's own clipboard (v1.0.29): an element copied in one presentation pastes into any other while
 * the app runs. Kept in memory, not the system clipboard: an element is a whole object (its picture as a data URL),
 * and the size of the deck it came from goes with it so it lands in the same place on a deck of another size.
 */
type ElementClipboardState = {
  element: { element: EditableElement; deckWidth: number; deckHeight: number } | null;
  style: EditableElement | null;
  copyElement: (element: EditableElement, deckWidth: number, deckHeight: number) => void;
  copyStyle: (element: EditableElement) => void;
};

export const useElementClipboard = create<ElementClipboardState>((set) => ({
  element: null,
  style: null,
  copyElement: (element, deckWidth, deckHeight) => set({ element: { element: structuredClone(element), deckWidth, deckHeight } }),
  copyStyle: (element) => set({ style: structuredClone(element) }),
}));
