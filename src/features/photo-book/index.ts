import { EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";

export { guestBook } from "./load";
export type { SeenPhoto } from "./chapters";
export type { Book } from "./compose";

export const photoBook: Feature = { name: "photo-book", basePath: EVENT_BASE_PATH, routes };
