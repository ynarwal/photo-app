import { countedPhotos } from "../../../core/counted-photos";

type View = { photos: number; sort: string; by: string; isMine: boolean };

const ORDERS: Record<string, string> = { newest: "newest first", oldest: "oldest first", liked: "most liked first" };

// Read out after the tab or filter changes, because the photos change without a word to a screen reader.
export function viewWords({ photos, sort, by, isMine }: View): string {
  if (isMine && photos === 0) return "Photos you add show up here";
  const from = by === "" ? "" : ` by ${by}`;
  return `${countedPhotos(photos)}${from}, ${ORDERS[sort] ?? sort}`;
}
