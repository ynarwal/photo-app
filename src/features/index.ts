import type { Feature } from "../core/feature";
import { auth } from "./auth";
import { eventPage } from "./event-page";
import { guestbook } from "./guestbook";
import { hostEventPage } from "./host-event-page";
import { hostHome } from "./host-home";
import { messages } from "./messages";
import { photoActions } from "./photo-actions";
import { photoFiles } from "./photo-files";
import { photoReview } from "./photo-review";
import { printKit } from "./print-kit";
import { slideshow } from "./slideshow";
import { stats } from "./stats";

export const FEATURES: Feature[] = [
  auth,
  eventPage,
  guestbook,
  hostEventPage,
  hostHome,
  messages,
  photoActions,
  photoFiles,
  photoReview,
  printKit,
  slideshow,
  stats,
];
