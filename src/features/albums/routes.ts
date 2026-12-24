import { Hono } from "hono";
import { eventGate } from "../../core/access";
import { guestId } from "../../core/event";
import type { AppEnv } from "../../core/feature";
import { eventHost } from "../../core/host-session";
import { renderPage } from "../../core/layout";
import { seesEveryone } from "../../core/reveal";
import { loadBook } from "../photo-book";
import { loadAlbumNames } from "./queries";
import { shelfOf } from "./shelf";
import { Shelf } from "./views";

export const routes = new Hono<AppEnv>();

routes.get("/albums", eventGate(), async (c) => {
  const event = c.var.event;
  const [everyone, host] = await Promise.all([seesEveryone(c.req.raw, c.env, event), eventHost(c.req.raw, c.env, event)]);
  const viewer = { guestId: guestId(c.req.raw, event.share_token), seesEveryone: everyone };
  const [names, { book, seen }] = await Promise.all([loadAlbumNames(c.env, event.id), loadBook(c.env, event, viewer)]);
  return renderPage(Shelf({ event, book, shelf: shelfOf(names, seen), isHost: host !== null }));
});
