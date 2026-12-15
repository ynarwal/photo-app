import type { Feature } from "../core/feature";
import { auth } from "./auth";
import { challenges } from "./challenges";
import { demo } from "./demo";
import { eventPage } from "./event-page";
import { expiry } from "./expiry";
import { guestbook } from "./guestbook";
import { hostEventPage } from "./host-event-page";
import { hostHome } from "./host-home";
import { invites } from "./invites";
import { logo } from "./logo";
import { messages } from "./messages";
import { photoActions } from "./photo-actions";
import { photoFiles } from "./photo-files";
import { photoReview } from "./photo-review";
import { plans } from "./plans";
import { printKit } from "./print-kit";
import { reveal } from "./reveal";
import { slideshow } from "./slideshow";
import { stats } from "./stats";
import { wrapper } from "./wrapper";

export const FEATURES: Feature[] = [
  auth,
  challenges,
  demo,
  eventPage,
  expiry,
  guestbook,
  hostEventPage,
  hostHome,
  invites,
  wrapper,
  logo,
  messages,
  photoActions,
  photoFiles,
  photoReview,
  plans,
  printKit,
  reveal,
  slideshow,
  stats,
];
