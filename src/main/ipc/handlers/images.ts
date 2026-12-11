import type { Handlers } from "../register";
import {
  downloadFoundImages,
  openImageDestinationFolder,
  openPixabayKeyPage,
  searchImagesOnline,
} from "../../services/image-finder";

export const imagesHandlers: Pick<
  Handlers,
  "images:search" | "images:download" | "images:openFolder" | "images:openKeyPage"
> = {
  "images:search": ({ query }) => searchImagesOnline(query),
  "images:download": (req) => downloadFoundImages(req),
  "images:openFolder": ({ destination }) => openImageDestinationFolder(destination),
  "images:openKeyPage": () => openPixabayKeyPage(),
};
