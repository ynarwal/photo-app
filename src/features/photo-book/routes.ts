import { Hono } from "hono";
import { eventGate } from "../../core/access";
import { guestId, reactionsOf } from "../../core/event";
import type { AppEnv } from "../../core/feature";
import { renderPage } from "../../core/layout";
import { seesEveryone } from "../../core/reveal";
import { loadBook } from "./load";
import { BookPage } from "./views";

export const routes = new Hono<AppEnv>();

routes.get("/album", eventGate(), async (c) => {
  const event = c.var.event;
  const viewer = { guestId: guestId(c.req.raw, event.share_token), seesEveryone: await seesEveryone(c.req.raw, c.env, event) };
  const { book, photos } = await loadBook(c.env, event, viewer);
  return renderPage(BookPage({ event, siteTheme: event.site_theme, book, photos, reactions: reactionsOf(event) }));
});
