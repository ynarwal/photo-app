export type SaveWay = "share" | "link" | "zip";

type Saving = { bytes: number | null; canShareFiles: boolean; hasTouch: boolean; isIphoneApp: boolean };

// The share sheet needs the whole file in memory, and a phone drops the tap's permission if it takes long to arrive.
const SHARE_MAX_BYTES = 25 * 1024 * 1024;

// The share sheet is the only way into an iPhone's Photos app. A clip too big for it downloads as a file instead.
// An iPhone's Home Screen app gets stuck on a file opened from the event's address, but opens a zip outside the app.
export function saveWay({ bytes, canShareFiles, hasTouch, isIphoneApp }: Saving): SaveWay {
  const isSmall = bytes !== null && bytes <= SHARE_MAX_BYTES;
  if (canShareFiles && hasTouch && isSmall) return "share";
  return isIphoneApp ? "zip" : "link";
}

export const MOST_SHARED = 10;

// Empty anywhere but an iPhone that can share files: elsewhere a zip is easy to find and open.
export function zipHint({ userAgent, canShareFiles }: { userAgent: string; canShareFiles: boolean }): string {
  const isIphone = /iPhone/.test(userAgent);
  if (!isIphone || !canShareFiles) return "";
  return `You get one zip file, in the Files app. To save to Photos instead, tap Select, pick up to ${MOST_SHARED} photos and tap Share.`;
}
