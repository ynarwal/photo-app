import { hasPaidFeatures, type Plan } from "../../core/event";
import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import type { OpenEvent } from "../../core/queries";
import { isPhotoLocationOn } from "./flag";
import { locatedPhotos, locatedPhotosStatement } from "./queries";
import { routes } from "./routes";

export { isPhotoLocationOn };
import { LOCATION_NOTICE_CSS, LocationNotice, PhotoMapSheet, photoMapSetting } from "./views";

export function savesLocations(env: Env, event: { photo_map: number; plan: Plan }): boolean {
  return isPhotoLocationOn(env) && event.photo_map === 1 && hasPaidFeatures(event.plan);
}

// The notice and the upload script both follow this, so a location is only sent from a page that said so.
export function asksForLocation(env: Env, event: OpenEvent, isHost: boolean): boolean {
  const canAddPhotos = event.just_me !== 1 || isHost;
  return savesLocations(env, event) && canAddPhotos;
}

export const photoMap: Feature = {
  name: "photo-map",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  hostEventPage: {
    load: (env, event) => {
      if (!isPhotoLocationOn(env) || !hasPaidFeatures(event.plan)) return null;
      const enabled = savesLocations(env, event);
      return {
        statement: locatedPhotosStatement(env, event.id),
        render: (result) => ({
          settingAfterWelcome: photoMapSetting(enabled),
          sheetAfterWelcome: PhotoMapSheet({ eventId: event.id, enabled, photos: locatedPhotos(result) }),
        }),
      };
    },
  },
  eventPage: {
    cssAfterStylesheet: LOCATION_NOTICE_CSS,
    noticeBeforeStrips: (env, event, isHost) => (asksForLocation(env, event, isHost) ? LocationNotice() : null),
  },
};
