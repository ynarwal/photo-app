import type { Hono } from "hono";
import type { Child } from "hono/jsx";
import type { EventRow } from "./event";
import type { OpenEvent, OwnedEvent } from "./queries";
import type { ZipEntry } from "./zip";

// What a feature adds to the host event page. The page places each part in FEATURES order.
export type HostEventPageParts = {
  css?: string;
  shareAction?: (event: OwnedEvent) => Child;
  guestPageSetting?: (event: OwnedEvent) => Child;
  sheet?: (event: OwnedEvent) => Child;
};

export type EventPageParts = {
  section?: (event: OpenEvent, isHost: boolean) => Child;
};

// src/index.ts puts every feature's zip files and page parts on c.var, since only it may read the registry.
export type AppEnv = { Bindings: Env; Variables: { zipFiles: ZipFiles[]; hostEventPageParts: HostEventPageParts[]; eventPageParts: EventPageParts[] } };

// What eventGate puts on c.var for the handlers after it.
export type EventEnv = { Bindings: Env; Variables: { event: OpenEvent } };

// Only share tokens reach event features, so other /e/ paths like the sample event at /e/demo stay with their own routes.
export const EVENT_BASE_PATH = "/e/:token{[0-9a-f]{32}}";

// What ownedEventGate puts on c.var for the handlers after it.
export type HostEnv = { Bindings: Env; Variables: { event: OwnedEvent } };

// One host event's routes: the page and everything a host does to that event.
export const HOST_EVENT_BASE_PATH = "/host/events/:id{[0-9]+}";

// Files a feature adds to the host's photos zip, under its own folder.
export type ZipFiles = (env: Env, event: EventRow) => Promise<ZipEntry[]>;

// A feature with no routes of its own leaves out both basePath and routes.
type FeatureRoutes = { basePath: string; routes: Hono<AppEnv> } | { basePath?: undefined; routes?: undefined };

export type Feature = FeatureRoutes & {
  name: string;
  zipFiles?: ZipFiles;
  // Rules for the site's one stylesheet. They follow the shared rules, in FEATURES order.
  css?: string;
  hostEventPage?: HostEventPageParts;
  eventPage?: EventPageParts;
  scheduled?: (env: Env) => Promise<void>;
};
