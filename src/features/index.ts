import type { Feature } from "../core/feature";
import { auth } from "./auth";
import { guestbook } from "./guestbook";
import { slideshow } from "./slideshow";

export const FEATURES: Feature[] = [
  auth,
  guestbook,
  slideshow,
];
