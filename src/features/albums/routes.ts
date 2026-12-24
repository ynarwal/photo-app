import { Hono } from "hono";
import { eventGate } from "../../core/access";
import { guestId } from "../../core/event";
import type { EarlyStart } from "../../core/early-reads";
import type { AppEnv } from "../../core/feature";
import { eventHost } from "../../core/host-session";
import { renderPage } from "../../core/layout";
import { isRevealed, parseReveal, seesEveryone } from "../../core/reveal";
import { guestBook } from "../photo-book";
import { albumNames } from "./queries";
import { shelfOf } from "./shelf";
import { Shelf } from "./views";

export const routes = new Hono<AppEnv>();

routes.get("/albums", eventGate(), async (c) => {
  const event = c.var.event;
  const [everyone, host] = await Promise.all([seesEveryone(c.req.raw, c.env, event), eventHost(c.req.raw, c.env, event)]);
  const viewer = { guestId: guestId(c.req.raw, event.share_token), seesEveryone: everyone };
  const [names, { book, seen }] = await Promise.all([albumNames.load(c.env, event.id), guestBook.load(c.env, event, viewer)]);
  return renderPage(Shelf({ event, book, shelf: shelfOf(names, seen), isHost: host !== null }));
});

export const earlyStarts: EarlyStart[] = [
  {
    path: "/albums",
    start: (request, env, event) => {
      albumNames.start(env, event.id);
      guestBook.start(env, event, { guestId: guestId(request, event.share_token), seesEveryone: isRevealed(parseReveal(event)) });
    },
  },
];
