import { Hono } from "hono";
import { EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { eventGate } from "../../core/access";
import { notFound } from "../../core/html";
import type { OpenEvent } from "../../core/queries";
import { themeCss, themeCssFile } from "../../core/theme";
import { logoResponse } from "../logo";
import { readSiteFile } from "./queries";

export const routes = new Hono<AppEnv>();

routes.get(`${EVENT_BASE_PATH}/theme/:file{[a-z0-9_.-]+}`, eventGate(), (c) => themeFile(c.env, c.var.event, c.req.param("file")));

// Only the live theme's own stylesheet and logo, from the event's own site, whatever the path asks for.
async function themeFile(env: Env, event: OpenEvent, file: string): Promise<Response> {
  const siteTheme = event.site_theme;
  if (!siteTheme) return notFound();
  const { siteId, theme } = siteTheme;
  if (file === themeCssFile(theme)) {
    return new Response(themeCss(theme), { headers: { "content-type": "text/css; charset=utf-8", "cache-control": "private, max-age=31536000, immutable" } });
  }
  if (file !== theme.logo) return notFound();
  const object = await readSiteFile(env, siteId, file);
  return object ? logoResponse(object) : notFound();
}
