import type { Feature } from "../core/feature";
import { auth } from "./auth";
import { eventPage } from "./event-page";
import { guestbook } from "./guestbook";
import { hostEventPage } from "./host-event-page";
import { hostHome } from "./host-home";
import { photoActions } from "./photo-actions";
import { slideshow } from "./slideshow";

export const FEATURES: Feature[] = [
  auth,
  eventPage,
  guestbook,
  hostEventPage,
  hostHome,
  photoActions,
  slideshow,
];
