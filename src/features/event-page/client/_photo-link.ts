const PHOTO_HASH = "#photo-";

// 600 tiles at once freeze a mid-range phone for longer than any page of 120 does; 300 don’t.
export const LOOKUP_PAGE_SIZE = 300;

export function photoLink(eventUrl: string, photoId: string): string {
  return `${eventUrl}${PHOTO_HASH}${photoId}`;
}

export function linkedPhotoId(hash: string): string | null {
  return hash.startsWith(PHOTO_HASH) ? hash.slice(PHOTO_HASH.length) : null;
}
