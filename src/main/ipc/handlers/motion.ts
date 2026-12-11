import type { Handlers } from "../register";
import { downloadMotionBackgrounds, searchMotionOnline } from "../../services/motion-finder";

export const motionHandlers: Pick<Handlers, "motion:search" | "motion:download"> = {
  "motion:search": ({ query }) => searchMotionOnline(query),
  "motion:download": (req) => downloadMotionBackgrounds(req),
};
