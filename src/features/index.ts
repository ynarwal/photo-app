import type { Feature } from "../core/feature";
import { auth } from "./auth";
import { guestbook } from "./guestbook";

export const FEATURES: Feature[] = [auth, guestbook];
