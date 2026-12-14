import type { DeckDTO } from "./deck";
import type { MediaAsset } from "./media";
import type { SlideModel } from "./slide-model";

export type DeckEditorImageExt = "png" | "jpg" | "webp" | "gif";

export type EditableSlideBackground =
  | { kind: "original" }
  | { kind: "solid"; color: string }
  | { kind: "image"; dataUrl: string; mimeExt: DeckEditorImageExt };

export type EditableTextElement = {
  id: string;
  kind: "text";
  xmlId: string | null;
  sourceElementIndex: number | null;
  dirty: boolean;
  textDirty: boolean;
  fillDirty: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  text: string;
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string;
  align: "l" | "ctr" | "r";
  valign: "t" | "ctr" | "b";
  fillColor: string | null;
};

export type EditableImageElement = {
  id: string;
  kind: "image";
  xmlId: string | null;
  sourceElementIndex: number | null;
  dirty: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  part: string | null;
  dataUrl: string | null;
  mimeExt: DeckEditorImageExt | null;
};

export type EditableElement = EditableTextElement | EditableImageElement;

export type EditableSlide = {
  uid: string;
  sourcePart: string | null;
  baseModel: SlideModel;
  elements: EditableElement[];
  deletedXmlIds: string[];
  backgroundOverride: EditableSlideBackground;
};

export type EditableDeck = {
  assetId: number | null;
  deckId: number | null;
  filePath: string | null;
  title: string;
  width: number;
  height: number;
  slides: EditableSlide[];
};

export type DeckEditorSlidePayload = Omit<EditableSlide, "baseModel">;

export type DeckEditorSaveRequest = {
  assetId: number | null;
  folderPath: string | null;
  title: string;
  width: number;
  height: number;
  slides: DeckEditorSlidePayload[];
  saveAsCopy?: boolean;
};

export type DeckEditorSaveResponse = {
  asset: MediaAsset;
  deck: DeckDTO;
};

export type DeckEditorPickedImage = {
  dataUrl: string;
  mimeExt: DeckEditorImageExt;
  width: number;
  height: number;
  name: string;
};
