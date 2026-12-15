import type { Feature } from "../core/feature";
import { auth } from "./auth";
import { guestbook } from "./guestbook";
import { hostEventPage } from "./host-event-page";
import { photoActions } from "./photo-actions";
import { slideshow } from "./slideshow";

export const FEATURES: Feature[] = [
  auth,
  guestbook,
  photoActions,
  slideshow,
  hostEventPage,
];
