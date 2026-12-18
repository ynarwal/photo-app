export const ANNOUNCE_WAIT_MS = 500;

export function photoAnnouncement(name: string, place: number, total: number): string {
  const by = `Photo by ${name}`;
  return place > 0 ? `${by}, ${place} of ${total}` : by;
}
