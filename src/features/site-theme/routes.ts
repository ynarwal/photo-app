import { Hono } from "hono";
import { EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { eventGate } from "../../core/access";
import { notFound } from "../../core/html";
import type { OpenEvent } from "../../core/queries";
import { companyFor } from "../../core/site";
import { parseThemeJson, themeCss, themeCssFile, type Theme } from "../../core/theme";
import { logoResponse } from "../logo";
import { loadLiveThemeJson, readSiteFile } from "./queries";

export const routes = new Hono<AppEnv>();

routes.get(`${EVENT_BASE_PATH}/theme/:file{[a-z0-9_.-]+}`, eventGate(), (c) => themeFile(c.env, c.var.event, c.req.param("file")));
routes.get("/site-icons/:site{[0-9]+}/:file{[a-z0-9_.-]+}", (c) => siteFile(c.req.raw, c.env, ["icon"], Number(c.req.param("site")), c.req.param("file")));
routes.get("/site-previews/:site{[0-9]+}/:file{[a-z0-9_.-]+}", (c) => siteFile(c.req.raw, c.env, ["preview"], Number(c.req.param("site")), c.req.param("file")));
routes.get("/site-fonts/:site{[0-9]+}/:file{[a-z0-9_.-]+}", (c) => siteFile(c.req.raw, c.env, ["headingFont", "bodyFont"], Number(c.req.param("site")), c.req.param("file")));

// The theme parser allows only these endings for the icon, the preview image and the fonts.
const FILE_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", woff2: "font/woff2", woff: "font/woff" };

type SiteFileField = "icon" | "preview" | "headingFont" | "bodyFont";

// Only the live theme's own files, on the site's own address or on ours, where its members preview their events.
async function siteFile(request: Request, env: Env, fields: SiteFileField[], siteId: number, file: string): Promise<Response> {
  const company = await companyFor(request, env);
  const isOtherCompany = company !== null && company.id !== siteId;
  if (isOtherCompany) return notFound();
  const json = await loadLiveThemeJson(env, siteId);
  const parsed = json === null ? null : parseThemeJson(json);
  const theme: Theme | null = parsed?.ok === true ? parsed.theme : null;
  const isLiveFile = theme !== null && fields.some((field) => theme[field] === file);
  if (!isLiveFile) return notFound();
  const object = await readSiteFile(env, siteId, file);
  if (!object) return notFound();
  const contentType = FILE_TYPES[file.split(".").pop() ?? ""] ?? "application/octet-stream";
  const headers = { "content-type": contentType, etag: object.httpEtag, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" };
  return new Response(object.body, { headers });
}

// Only the live theme's own stylesheet and logo, from the event's own site, whatever the path asks for.
async function themeFile(env: Env, event: OpenEvent, file: string): Promise<Response> {
  const siteTheme = event.site_theme;
  if (!siteTheme) return notFound();
  const { siteId, theme } = siteTheme;
  if (file === themeCssFile(siteTheme)) {
    return new Response(themeCss(siteTheme), { headers: { "content-type": "text/css; charset=utf-8", "cache-control": "private, max-age=31536000, immutable" } });
  }
  if (file !== theme.logo) return notFound();
  const object = await readSiteFile(env, siteId, file);
  return object ? logoResponse(object) : notFound();
}
