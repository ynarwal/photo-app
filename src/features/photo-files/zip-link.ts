export type ZipViewer = { everyone: boolean; guestId: string | null };
// Null photoIds means every photo the viewer may see. The host also gets what other features add to the zip.
export type ZipRequest = { viewer: ZipViewer; isHost: boolean; photoIds: string[] | null };
export type ZipLink = ZipRequest & { eventId: number };

export function parseZipLink({ event_id, guest_id, sees_everyone, is_host, photo_ids }: Record<string, unknown>): ZipLink {
  if (typeof event_id !== "number") throw new Error("A zip link has a column of the wrong type");
  const photoIds = typeof photo_ids === "string" ? photo_ids.split(",") : null;
  return { eventId: event_id, viewer: { everyone: sees_everyone === 1, guestId: typeof guest_id === "string" ? guest_id : null }, isHost: is_host === 1, photoIds };
}
