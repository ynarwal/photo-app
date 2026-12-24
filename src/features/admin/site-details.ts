import type { EventsRow, SiteHostnamesRow, SiteThemesRow, SitesRow } from "../../core/db-rows.generated";
import type { SiteFile } from "../../core/site-setup";

export type SiteCard = Pick<SitesRow, "id" | "name"> & { hostname: string | null; members: number; events: number; paid_events: number; theme: string | null };

export type SiteHostname = Pick<SiteHostnamesRow, "hostname" | "is_primary">;
export type SavedTheme = Pick<SiteThemesRow, "version" | "theme" | "created_at">;
// Never the event's link: only the people it was shared with may open an event.
export type SiteEvent = Pick<EventsRow, "id" | "name" | "event_date" | "host_email" | "plan" | "expires_at"> & { photos: number };

export type SiteDetails = Pick<SitesRow, "id" | "name" | "created_at"> & {
  hostnames: SiteHostname[];
  members: string[];
  // Newest first, so the first one is live.
  themes: SavedTheme[];
  events: SiteEvent[];
};

export type NewFile = SiteFile & { bytes: Uint8Array };
