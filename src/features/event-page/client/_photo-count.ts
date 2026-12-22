type GridCounts = { shownPhotos: number; unloaded: number; clips: number; loadedClips: number };

// How many photos the viewer steps through. The grid's count of what it hasn't loaded yet includes videos, which open in a view of their own.
export function photosToStepThrough({ shownPhotos, unloaded, clips, loadedClips }: GridCounts): number {
  const unloadedClips = Math.max(0, clips - loadedClips);
  return shownPhotos + Math.max(0, unloaded - unloadedClips);
}
