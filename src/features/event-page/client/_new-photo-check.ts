import { countedMedia } from "../../../core/clip-words";
import { checkDelayMs } from "./_check-delay";

// `ms` is how long a video plays; a photo has none.
export type WaitingPhoto = { id: string; name: string; album: string; ms?: number };

export type CheckState = {
  hasChecked: boolean;
  // The newest photo any check has listed, where the next check starts.
  newestChecked: string;
  waiting: WaitingPhoto[];
  emptyChecks: number;
};

export const NO_CHECKS_YET: CheckState = { hasChecked: false, newestChecked: "", waiting: [], emptyChecks: 0 };

export type Listing = {
  photos: WaitingPhoto[];
  after: string;
  // Whether the server sent every photo instead, because the one at `after` has been deleted.
  isStartDeleted: boolean;
  // Whether this check started before any other check had come back.
  isFirstListing: boolean;
  seenIds: ReadonlySet<string>;
  // Photos this guest added during the visit. Others can arrive just before them, so they don't mark where old photos end.
  ownUploads: ReadonlySet<string>;
  isWholeEventShown: boolean;
  // Only photos by this guest count, or every photo when "".
  by: string;
};

export function waitingLabel(waiting: WaitingPhoto[]): string {
  const clips = waiting.filter((photo) => photo.ms !== undefined).length;
  return countedMedia({ photos: waiting.length - clips, clips }, "new");
}

// The id a check asks for photos after: the newest any check has listed, else the newest the grid shows.
export function checkAfter(state: CheckState, newestSeen: string): string {
  return state.newestChecked !== "" ? state.newestChecked : newestSeen;
}

export function takeListing(state: CheckState, listing: Listing): { state: CheckState; fresh: WaitingPhoto[] } {
  const { photos, isFirstListing } = listing;
  const newest = photos[photos.length - 1];
  const waitingIds = new Set(isFirstListing ? [] : state.waiting.map((p) => p.id));
  // A full listing of a partly loaded grid can't tell new photos from ones not loaded yet.
  const isFullListing = isFirstListing && listing.after === "";
  const canTellNew = !isFullListing || listing.isWholeEventShown;
  const isKnown = (p: WaitingPhoto) => listing.seenIds.has(p.id) || waitingIds.has(p.id);
  const isNew = (p: WaitingPhoto) => !isKnown(p) && (listing.by === "" || p.name === listing.by);
  // Among every photo, the ones before the last known are old, even those the grid hasn't loaded yet.
  const isOldMark = (p: WaitingPhoto) => isKnown(p) && !listing.ownUploads.has(p.id);
  const hasOldPhotos = listing.isStartDeleted && !listing.isWholeEventShown;
  const candidates = hasOldPhotos ? photos.slice(photos.map(isOldMark).lastIndexOf(true) + 1) : photos;
  const fresh = canTellNew ? candidates.filter(isNew) : [];
  const listedIds = new Set(photos.map((p) => p.id));
  const stillWaiting = listing.isStartDeleted ? state.waiting.filter((p) => listedIds.has(p.id)) : state.waiting;
  return {
    fresh,
    state: {
      hasChecked: true,
      newestChecked: newest ? newest.id : state.newestChecked,
      waiting: isFirstListing ? fresh : [...stillWaiting, ...fresh],
      emptyChecks: fresh.length > 0 ? 0 : state.emptyChecks + 1,
    },
  };
}

// A tap brings checks back to full speed, but only moves the next check when it was slowed, so taps never put it off.
export function shouldRescheduleOnTap(emptyChecks: number): boolean {
  return checkDelayMs(emptyChecks) > checkDelayMs(0);
}

// For each photo in grid order, the day label to put before it, or "" for none.
// Labels show only when the order is by time and the photos span more than one day.
export function dayDividers(sort: string, labels: string[]): string[] {
  const isTimeOrder = sort === "newest" || sort === "oldest";
  const spansDays = new Set(labels).size >= 2;
  if (!isTimeOrder || !spansDays) return labels.map(() => "");
  return labels.map((label, i) => (label === labels[i - 1] ? "" : label));
}

export function photosPerDay(labels: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return counts;
}
