import type { EventsRow } from "./db-rows.generated";
import { SHARE_ORIGIN } from "./html";

export function originFor(_event: Pick<EventsRow, "share_token">): string {
  return SHARE_ORIGIN;
}
