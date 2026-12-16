import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";
import { PHOTO_REVIEW_CSS } from "./views";

export { HeldCard, ReportedCard, ReviewCard, ReviewDeleteSheet, ReviewSheet, type PendingPhoto, type ReportedPhoto } from "./views";

export const photoReview: Feature = {
  name: "photo-review",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  css: PHOTO_REVIEW_CSS,
};
