import { Hono, type MiddlewareHandler } from "hono";
import type { AppEnv } from "../../core/feature";
import { keepOutOfCache, notFound } from "../../core/html";
import { toHex } from "../../core/event";
import { MAIN_HOSTNAMES } from "../../core/site";
import { SITE_FILE_FIELDS, parseHostname, parseMemberEmail, parseSiteFile, parseSiteName } from "../../core/site-setup";
import { parseThemeJson, type Theme, type ThemeParse } from "../../core/theme";
import { adminGate, type AdminEnv } from "./gate";
import {
  addHostname,
  addMember,
  findSite,
  findSites,
  hostnameOwner,
  insertSite,
  isNameTaken,
  makePrimary,
  readThemeFile,
  removeHostname,
  removeMember,
  renameSite,
  saveTheme,
} from "./queries";
import type { NewFile, SiteDetails } from "./site-details";
import { STARTING_THEME, filesOf, themeFromForm, type ReadField, type ThemeFiles } from "./theme-form";
import { sitePage, sitesPage, type Done, type Refusal } from "./views";

const SITE_PATH = "/sites/:id{[0-9]+}";

type SiteEnv = { Bindings: Env; Variables: AdminEnv["Variables"] & { site: SiteDetails } };
type Parsed<T> = { ok: true; value: T } | { ok: false; errors: string[] };

export const routes = new Hono<AppEnv>();

routes.get("/", adminGate(), async (c) => privatePage(await sitesPage({ email: c.var.admin.email, sites: await findSites(c.env), refusal: null })));
routes.post("/sites", adminGate(), async (c) => createSite(c.env, c.var.admin.email, await sentForm(c.req.raw)));
routes.get(SITE_PATH, adminGate(), siteFromPath(), (c) => showSite(c.var.site, null, c.req.query("done") ?? null));
routes.post(`${SITE_PATH}/name`, adminGate(), siteFromPath(), async (c) => rename(c.env, c.var.site, await sentForm(c.req.raw)));
routes.post(`${SITE_PATH}/hostnames`, adminGate(), siteFromPath(), async (c) => newHostname(c.env, c.var.site, await sentForm(c.req.raw)));
routes.post(`${SITE_PATH}/hostnames/primary`, adminGate(), siteFromPath(), async (c) => {
  await makePrimary(c.env, c.var.site.id, textOf(await sentForm(c.req.raw))("hostname"));
  return backTo(c.var.site.id, "primary");
});
routes.post(`${SITE_PATH}/hostnames/remove`, adminGate(), siteFromPath(), async (c) => {
  await removeHostname(c.env, c.var.site.id, textOf(await sentForm(c.req.raw))("hostname"));
  return backTo(c.var.site.id, "hostname-removed");
});
routes.post(`${SITE_PATH}/members`, adminGate(), siteFromPath(), async (c) => newMember(c.env, c.var.site, await sentForm(c.req.raw)));
routes.post(`${SITE_PATH}/members/remove`, adminGate(), siteFromPath(), async (c) => {
  await removeMember(c.env, c.var.site.id, textOf(await sentForm(c.req.raw))("email"));
  return backTo(c.var.site.id, "member-removed");
});
routes.post(`${SITE_PATH}/theme`, adminGate(), siteFromPath(), async (c) => publishTheme(c.env, c.var.site, await sentForm(c.req.raw)));
routes.post(`${SITE_PATH}/theme/restore`, adminGate(), siteFromPath(), async (c) => restoreTheme(c.env, c.var.site, await sentForm(c.req.raw)));
routes.get(`${SITE_PATH}/files/:file{[a-z0-9_.-]+}`, adminGate(), siteFromPath(), (c) => themeFile(c.env, c.var.site.id, c.req.param("file")));

function siteFromPath(): MiddlewareHandler<SiteEnv> {
  return async (c, next) => {
    const site = await findSite(c.env, Number(c.req.param("id")));
    if (!site) return notFound();
    c.set("site", site);
    return next();
  };
}

function sentForm(body: Request): Promise<FormData> {
  return body.formData().catch(() => new FormData());
}

function textOf(form: FormData): ReadField {
  return (name) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
}

function privatePage(page: Response): Response {
  keepOutOfCache(page);
  return page;
}

function backTo(id: number, done: Done): Response {
  return new Response(null, { status: 303, headers: { location: `/admin/sites/${id}?done=${done}` } });
}

function liveTheme(site: SiteDetails): ThemeParse | null {
  const [newest] = site.themes;
  return newest ? parseThemeJson(newest.theme) : null;
}

// The live theme, or the starting one when there is none or it no longer parses.
function editableTheme(site: SiteDetails): Theme {
  const live = liveTheme(site);
  return live?.ok ? live.theme : { ...STARTING_THEME, appName: site.name };
}

async function showSite(site: SiteDetails, refusal: Refusal | null, done: string | null = null): Promise<Response> {
  const live = liveTheme(site);
  const brokenTheme = live?.ok === false ? live.errors : [];
  return privatePage(await sitePage({ site, theme: editableTheme(site), brokenTheme, refusal, done }));
}

// The shared checks start with the field's name for the script's output. Under a field it would repeat the label.
function sentence(error: string): string {
  const words = error.slice(error.indexOf(": ") + 2);
  return words.charAt(0).toUpperCase() + words.slice(1);
}

async function freeName(env: Env, given: string, exceptId: number | null): Promise<Parsed<string>> {
  const errors: string[] = [];
  const name = parseSiteName(given, errors);
  if (name === null) return { ok: false, errors: errors.map(sentence) };
  if (await isNameTaken(env, name, exceptId)) return { ok: false, errors: [`There is already a company named ${name}.`] };
  return { ok: true, value: name };
}

async function freeHostname(env: Env, given: string): Promise<Parsed<string>> {
  const errors: string[] = [];
  const hostname = parseHostname("hostname", given, errors);
  if (hostname === null) return { ok: false, errors: errors.map(sentence) };
  if (MAIN_HOSTNAMES.includes(hostname)) return { ok: false, errors: [`${hostname} is this site’s own address.`] };
  const owner = await hostnameOwner(env, hostname);
  if (owner !== null) return { ok: false, errors: [`${hostname} already belongs to ${owner}.`] };
  return { ok: true, value: hostname };
}

async function createSite(env: Env, email: string, form: FormData): Promise<Response> {
  const read = textOf(form);
  const [name, hostname] = await Promise.all([freeName(env, read("name"), null), freeHostname(env, read("hostname"))]);
  if (name.ok && hostname.ok) return backTo(await insertSite(env, name.value, hostname.value), "created");
  const refusal = { read, name: name.ok ? [] : name.errors, hostname: hostname.ok ? [] : hostname.errors };
  return privatePage(await sitesPage({ email, sites: await findSites(env), refusal }));
}

async function rename(env: Env, site: SiteDetails, form: FormData): Promise<Response> {
  const read = textOf(form);
  const name = await freeName(env, read("name"), site.id);
  if (!name.ok) return showSite(site, { form: "name", errors: name.errors, read });
  await renameSite(env, site.id, name.value);
  return backTo(site.id, "renamed");
}

async function newHostname(env: Env, site: SiteDetails, form: FormData): Promise<Response> {
  const read = textOf(form);
  const hostname = await freeHostname(env, read("hostname"));
  if (!hostname.ok) return showSite(site, { form: "hostname", errors: hostname.errors, read });
  await addHostname(env, site.id, hostname.value);
  return backTo(site.id, "hostname-added");
}

async function newMember(env: Env, site: SiteDetails, form: FormData): Promise<Response> {
  const read = textOf(form);
  const errors: string[] = [];
  const email = parseMemberEmail("email", read("email"), errors);
  if (email === null) return showSite(site, { form: "member", errors: errors.map(sentence), read });
  await addMember(env, site.id, email);
  return backTo(site.id, "member-added");
}

async function sha256(bytes: Uint8Array): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}

// A field with no new file keeps the live theme's, unless its Remove box is ticked.
async function chosenFiles(form: FormData, live: ThemeFiles): Promise<Parsed<{ files: ThemeFiles; uploads: NewFile[] }>> {
  const errors: string[] = [];
  const files = { ...live };
  const uploads: NewFile[] = [];
  for (const field of SITE_FILE_FIELDS) {
    if (form.has(`${field}-remove`)) files[field] = null;
    const chosen = form.get(field);
    if (!(chosen instanceof File) || chosen.size === 0) continue;
    const bytes = new Uint8Array(await chosen.arrayBuffer());
    const parsed = parseSiteFile(field, chosen.name, { bytes, sha256: await sha256(bytes) }, errors);
    if (!parsed) continue;
    files[field] = parsed.file;
    uploads.push({ ...parsed, bytes });
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: { files, uploads } };
}

async function publishTheme(env: Env, site: SiteDetails, form: FormData): Promise<Response> {
  const read = textOf(form);
  const chosen = await chosenFiles(form, filesOf(editableTheme(site)));
  if (!chosen.ok) return showSite(site, { form: "theme", errors: chosen.errors, read });
  const { files, uploads } = chosen.value;
  const parsed = themeFromForm(read, files);
  if (!parsed.ok) return showSite(site, { form: "theme", errors: parsed.errors, read });
  const used = Object.values(filesOf(parsed.theme));
  await saveTheme(env, site.id, parsed.theme, uploads.filter((upload) => used.includes(upload.file)));
  return backTo(site.id, "theme");
}

// Saves the old theme again as the newest, so nothing in the history is lost. Its files are still in storage.
async function restoreTheme(env: Env, site: SiteDetails, form: FormData): Promise<Response> {
  const read = textOf(form);
  const saved = site.themes.find((theme) => String(theme.version) === read("version"));
  if (!saved) return notFound();
  const parsed = parseThemeJson(saved.theme);
  if (!parsed.ok) return showSite(site, { form: "restore", errors: parsed.errors, read });
  await saveTheme(env, site.id, parsed.theme, []);
  return backTo(site.id, "restored");
}

async function themeFile(env: Env, id: number, file: string): Promise<Response> {
  const object = await readThemeFile(env, id, file);
  if (!object) return notFound();
  const headers = new Headers({ "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff" });
  object.writeHttpMetadata(headers);
  return new Response(object.body, { headers });
}
