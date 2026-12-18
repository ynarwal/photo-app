import { Hono } from "hono";
import { eventGate } from "../../core/access";
import { guestId } from "../../core/event";
import type { AppEnv } from "../../core/feature";
import { eventHost } from "../../core/host-session";
import { renderPage } from "../../core/layout";
import { seesEveryone } from "../../core/reveal";
import { loadShelf } from "./queries";
import { Shelf } from "./views";

export const routes = new Hono<AppEnv>();

routes.get("/albums", eventGate(), async (c) => {
  const event = c.var.event;
  const [everyone, host] = await Promise.all([seesEveryone(c.req.raw, c.env, event), eventHost(c.req.raw, c.env, event)]);
  const shelf = await loadShelf(c.env, event.id, { guestId: guestId(c.req.raw, event.share_token), seesEveryone: everyone });
  return renderPage(Shelf({ token: event.share_token, shelf, isHost: host !== null }));
});
