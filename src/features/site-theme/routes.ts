import { Hono } from "hono";
import { EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { eventGate } from "../../core/access";
import { notFound } from "../../core/html";
import type { CompanySite, OpenEvent } from "../../core/queries";
import { companyFor } from "../../core/site";
import { parseThemeJson, themeCss, themeCssFile } from "../../core/theme";
import { logoResponse } from "../logo";
import { loadLiveThemeJson, readSiteFile } from "./queries";

export const routes = new Hono<AppEnv>();

routes.get(`${EVENT_BASE_PATH}/theme/:file{[a-z0-9_.-]+}`, eventGate(), (c) => themeFile(c.env, c.var.event, c.req.param("file")));
routes.get("/site-icons/:site{[0-9]+}/:file{[a-z0-9_.-]+}", (c) => siteImage(c.req.raw, c.env, "icon", Number(c.req.param("site")), c.req.param("file")));
routes.get("/site-previews/:site{[0-9]+}/:file{[a-z0-9_.-]+}", (c) => siteImage(c.req.raw, c.env, "preview", Number(c.req.param("site")), c.req.param("file")));

// The theme parser allows only these endings for the icon and the preview image.
const IMAGE_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" };

// Only the live theme's icon or preview image, on the site's own address or on ours, where its members preview their events.
async function siteImage(request: Request, env: Env, field: "icon" | "preview", siteId: number, file: string): Promise<Response> {
  const company = await companyFor(request, env);
  const isOtherCompany = company !== null && company.id !== siteId;
  if (isOtherCompany) return notFound();
  const json = await loadLiveThemeJson(env, siteId);
  const parsed = json === null ? null : parseThemeJson(json);
  const isLiveImage = parsed?.ok === true && parsed.theme[field] === file;
  if (!isLiveImage) return notFound();
  const object = await readSiteFile(env, siteId, file);
  if (!object) return notFound();
  const contentType = IMAGE_TYPES[file.split(".").pop() ?? ""] ?? "image/png";
  const headers = { "content-type": contentType, etag: object.httpEtag, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" };
  return new Response(object.body, { headers });
}

routes.get("/theme/:file{[a-z0-9_.-]+}", async (c) => {
  // Hono also routes HEAD and percent-decoded paths here, which no file route answers.
  const isHead = c.req.method === "HEAD";
  const wasEncoded = c.req.path !== new URL(c.req.url).pathname;
  if (isHead || wasEncoded) return notFound();
  return siteLogo(c.env, await companyFor(c.req.raw, c.env), c.req.param("file"));
});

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

// The live logo on the company's own address. Emails show it from here, since a protected event's files need its cookies.
async function siteLogo(env: Env, company: CompanySite | null, file: string): Promise<Response> {
  const logo = company?.theme?.logo;
  if (!company || file !== logo) return notFound();
  const object = await readSiteFile(env, company.id, file);
  return object ? logoResponse(object) : notFound();
}
