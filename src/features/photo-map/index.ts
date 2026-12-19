import { hasPaidFeatures, type Plan } from "../../core/event";
import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import type { OpenEvent } from "../../core/queries";
import { locatedPhotos, locatedPhotosStatement } from "./queries";
import { routes } from "./routes";
import { LOCATION_NOTICE_CSS, LocationNotice, PhotoMapRow, PhotoMapSheet } from "./views";

export function savesLocations(event: { photo_map: number; plan: Plan }): boolean {
  return event.photo_map === 1 && hasPaidFeatures(event.plan);
}

// The notice and the upload script both follow this, so a location is only sent from a page that said so.
export function asksForLocation(event: OpenEvent, isHost: boolean): boolean {
  const canAddPhotos = event.just_me !== 1 || isHost;
  return savesLocations(event) && canAddPhotos;
}

export const photoMap: Feature = {
  name: "photo-map",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  hostEventPage: {
    load: (env, event) => {
      if (!hasPaidFeatures(event.plan)) return null;
      const enabled = savesLocations(event);
      return {
        statement: locatedPhotosStatement(env, event.id),
        render: (result) => ({
          settingAfterWelcome: PhotoMapRow({ enabled }),
          sheetAfterWelcome: PhotoMapSheet({ eventId: event.id, enabled, photos: locatedPhotos(result) }),
        }),
      };
    },
  },
  eventPage: {
    cssAfterStylesheet: LOCATION_NOTICE_CSS,
    noticeBeforeStrips: (event, isHost) => (asksForLocation(event, isHost) ? LocationNotice() : null),
  },
};
