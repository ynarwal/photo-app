import { earlyRead, type SeenEvent } from "../../core/early-reads";
import { reactionsOf } from "../../core/event";
import type { SeenPhoto } from "./chapters";
import { composeBook, type Book } from "./compose";
import { loadBookPhotos, loadCoverId, type BookViewer } from "./queries";

export const guestBook = earlyRead(loadBook);

export async function loadBook(env: Env, event: SeenEvent, viewer: BookViewer): Promise<{ book: Book | null; photos: number; seen: SeenPhoto[] }> {
  const [seen, coverId] = await Promise.all([loadBookPhotos(env, event.id, viewer, reactionsOf(event)), loadCoverId(env, event.id)]);
  const photos = seen.filter((photo) => photo.isApproved);
  return { book: composeBook(photos, coverId), photos: photos.length, seen };
}
