import type { Feature } from "../core/feature";
import { auth } from "./auth";
import { guestbook } from "./guestbook";
import { hostEventPage } from "./host-event-page";
import { photoActions } from "./photo-actions";
import { slideshow } from "./slideshow";
import { eventPage } from "./event-page";

export const FEATURES: Feature[] = [
  auth,
  guestbook,
  photoActions,
  slideshow,
  hostEventPage,
  eventPage,
];
