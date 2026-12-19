import { hasPaidFeatures } from "../../core/event";
import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import type { OwnedEvent } from "../../core/queries";
import { routes } from "./routes";
import { FlagPhotosRow, FlagPhotosSheet } from "./views";

export { checkPhoto, FLAG_LABELS, isFlag, type Flag } from "./check";
export { emailHostAboutFlag } from "./flag-email";

function canFlagPhotos(event: OwnedEvent): boolean {
  return event.just_me !== 1 && hasPaidFeatures(event.plan);
}

export const aiCheck: Feature = {
  name: "ai-check",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  hostEventPage: {
    settingBeforeJustMe: (event) => (canFlagPhotos(event) ? FlagPhotosRow({ enabled: event.flag_photos === 1 }) : null),
    sheetBeforeJustMe: (event) => (canFlagPhotos(event) ? FlagPhotosSheet({ eventId: event.id, enabled: event.flag_photos === 1 }) : null),
  },
};
