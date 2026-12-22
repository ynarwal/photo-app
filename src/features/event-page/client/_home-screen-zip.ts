export type AskedZip = { photoIds: string | null };

// Null when the address isn't this event's photos zip. Null photoIds asks for every photo.
export function askedZip(address: string, token: string, formIds: string | null = null): AskedZip | null {
  const { pathname, searchParams } = new URL(address);
  if (pathname !== `/e/${token}/photos.zip`) return null;
  return { photoIds: formIds ?? searchParams.get("ids") };
}
