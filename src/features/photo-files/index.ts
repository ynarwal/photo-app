import type { Feature } from "../../core/feature";
import { clearPendingUploads, clearZipLinks } from "./queries";
import { routes } from "./routes";

export { SELECTION_MAX } from "./routes";
export { viewablePhoto, type ViewablePhoto } from "./queries";
export { directStorage } from "./presign";
export { PHOTO_MAX_BYTES } from "./upload";

// Far longer than an upload may take to finish, so the nightly job never removes files still on their way.
const PENDING_UPLOAD_LIFETIME_MS = 24 * 60 * 60 * 1000;

export const photoFiles: Feature = {
  name: "photo-files",
  basePath: "/",
  routes,
  scheduled: async (env) => {
    await clearZipLinks(env, Date.now());
    await clearPendingUploads(env, Date.now() - PENDING_UPLOAD_LIFETIME_MS);
  },
};
