import { reactionsOf } from "../../core/event";
import type { OpenEvent } from "../../core/queries";
import { composeBook, type Book } from "./compose";
import { loadBookPhotos, loadCoverId, type BookViewer } from "./queries";

export async function loadBook(env: Env, event: OpenEvent, viewer: BookViewer): Promise<{ book: Book | null; photos: number }> {
  const [photos, coverId] = await Promise.all([loadBookPhotos(env, event.id, viewer, reactionsOf(event)), loadCoverId(env, event.id)]);
  return { book: composeBook(photos, coverId), photos: photos.length };
}
