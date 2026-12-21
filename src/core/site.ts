import type { EventRow } from "./event";
import { SHARE_ORIGIN } from "./html";

export function originFor(event: Pick<EventRow, "site_origin">): string {
  return event.site_origin ?? SHARE_ORIGIN;
}
