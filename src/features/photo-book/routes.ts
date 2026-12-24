import { Hono } from "hono";
import { eventGate } from "../../core/access";
import { eventHost } from "../../core/host-session";
import { guestId, reactionsOf } from "../../core/event";
import type { AppEnv } from "../../core/feature";
import { renderPage } from "../../core/layout";
import { parseReveal, seesEveryone } from "../../core/reveal";
import { loadBook } from "./load";
import { BookPage } from "./views";

export const routes = new Hono<AppEnv>();

routes.get("/album", eventGate(), async (c) => {
  const event = c.var.event;
  const viewer = { guestId: guestId(c.req.raw, event.share_token), seesEveryone: await seesEveryone(c.req.raw, c.env, event) };
  const { book, photos } = await loadBook(c.env, event, viewer);
  const hiddenUntil = viewer.seesEveryone ? null : parseReveal(event);
  const canAdd = event.just_me === 0 || (await eventHost(c.req.raw, c.env, event)) !== null;
  return renderPage(BookPage({ event, siteTheme: event.site_theme, book, photos, hiddenUntil, canAdd, reactions: reactionsOf(event) }));
});
