export const MOST_SHARED = 10;

// Empty anywhere but an iPhone that can share files: elsewhere a zip is easy to find and open.
export function zipHint({ userAgent, canShareFiles }: { userAgent: string; canShareFiles: boolean }): string {
  const isIphone = /iPhone/.test(userAgent);
  if (!isIphone || !canShareFiles) return "";
  return `You get one zip file, in the Files app. To save to Photos instead, tap Select, pick up to ${MOST_SHARED} photos and tap Share.`;
}
