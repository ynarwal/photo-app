import type { Feature } from "../core/feature";
import { admin } from "./admin";
import { aiCheck } from "./ai-check";
import { albums } from "./albums";
import { auth } from "./auth";
import { challenges } from "./challenges";
import { demo } from "./demo";
import { eventPage } from "./event-page";
import { expiry } from "./expiry";
import { faces } from "./faces";
import { feedback } from "./feedback";
import { gift } from "./gift";
import { guestbook } from "./guestbook";
import { hostAgent } from "./host-agent";
import { hostEventPage } from "./host-event-page";
import { hostHome } from "./host-home";
import { invites } from "./invites";
import { messages } from "./messages";
import { notifications } from "./notifications";
import { photoActions } from "./photo-actions";
import { photoBook } from "./photo-book";
import { photoFiles } from "./photo-files";
import { photoMap } from "./photo-map";
import { photoReview } from "./photo-review";
import { plans } from "./plans";
import { printKit } from "./print-kit";
import { reveal } from "./reveal";
import { siteTheme } from "./site-theme";
import { slideshow } from "./slideshow";
import { stats } from "./stats";

export const FEATURES: Feature[] = [
  admin,
  aiCheck,
  albums,
  auth,
  demo,
  eventPage,
  expiry,
  faces,
  feedback,
  gift,
  guestbook,
  hostAgent,
  hostEventPage,
  hostHome,
  invites,
  siteTheme,
  messages,
  challenges,
  notifications,
  photoActions,
  photoBook,
  photoFiles,
  photoMap,
  photoReview,
  printKit,
  reveal,
  // After every other host event page part, so the upgrade styles still come last.
  plans,
  slideshow,
  stats,
];
