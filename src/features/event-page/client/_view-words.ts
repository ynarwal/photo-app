import { countedMedia } from "../../../core/clip-words";

type View = { photos: number; clips: number; sort: string; by: string; isMine: boolean };

const ORDERS: Record<string, string> = { newest: "newest first", oldest: "oldest first", liked: "most liked first" };

// Read out after the tab or filter changes, because the photos change without a word to a screen reader.
export function viewWords({ photos, clips, sort, by, isMine }: View): string {
  if (isMine && photos + clips === 0) return "Photos you add show up here";
  const from = by === "" ? "" : ` by ${by}`;
  return `${countedMedia({ photos, clips })}${from}, ${ORDERS[sort] ?? sort}`;
}
