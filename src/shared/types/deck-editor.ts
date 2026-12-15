import type { DeckDTO } from "./deck";
import type { MediaAsset } from "./media";
import type { SlideModel } from "./slide-model";

export type DeckEditorImageExt = "png" | "jpg" | "webp" | "gif";

export type EditableDashStyle = "solid" | "dash" | "dot";

export type EditableBorder = {
  color: string;
  widthPt: number;
  dash: EditableDashStyle;
  opacity?: number;
};

export type EditableShapeKind = "rect" | "roundRect" | "ellipse" | "line";

export type EditableSlideBackground =
  | { kind: "original" }
  | { kind: "solid"; color: string }
  | { kind: "gradient"; color1: string; color2: string; angle: number }
  | {
      kind: "image";
      dataUrl: string;
      mimeExt: DeckEditorImageExt;
      overlayColor?: string | null;
      overlayOpacity?: number;
    };

export type EditableTextElement = {
  id: string;
  kind: "text";
  xmlId: string | null;
  sourceElementIndex: number | null;
  dirty: boolean;
  textDirty: boolean;
  fillDirty: boolean;
  styleDirty?: boolean;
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
  fillOpacity?: number;
  border?: EditableBorder | null;
  cornerRadius?: number;
  shadow?: boolean;
  allCaps?: boolean;
  letterSpacing?: number;
  lineSpacing?: number;
};

export type EditableShapeElement = {
  id: string;
  kind: "shape";
  shapeKind: EditableShapeKind;
  xmlId: string | null;
  sourceElementIndex: number | null;
  dirty: boolean;
  styleDirty?: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  fillColor: string | null;
  fillOpacity: number;
  border: EditableBorder | null;
  cornerRadius: number;
  shadow: boolean;
};

export type EditableImageElement = {
  id: string;
  kind: "image";
  xmlId: string | null;
  sourceElementIndex: number | null;
  dirty: boolean;
  styleDirty?: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  part: string | null;
  dataUrl: string | null;
  mimeExt: DeckEditorImageExt | null;
  opacity?: number;
  border?: EditableBorder | null;
  cornerRadius?: number;
  shadow?: boolean;
};

export type EditableElement = EditableTextElement | EditableShapeElement | EditableImageElement;

export type EditableSlide = {
  uid: string;
  sourcePart: string | null;
  baseModel: SlideModel;
  elements: EditableElement[];
  deletedXmlIds: string[];
  backgroundOverride: EditableSlideBackground;
  orderDirty?: boolean;
  bgOverlayXmlId?: string | null;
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

export type DeckEditorMediaImage = {
  assetId: number;
  name: string;
  path: string;
  thumbVersion: string;
  subfolder: string | null;
};

export type DeckEditorAppImages = {
  images: DeckEditorMediaImage[];
  backgrounds: DeckEditorMediaImage[];
};
