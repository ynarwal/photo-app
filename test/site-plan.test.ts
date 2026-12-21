import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { currentSiteStatements, parseCurrentSite, parseSiteFolder, planSite, type FolderFile, type SiteFolder, type SitePlan } from "../scripts/site-plan";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const THEME = {
  appName: "Acme Photos",
  colours: {
    light: { background: "#ffffff", text: "#1b1b1b", mutedText: "#555555", brand: "#0b3d91", onBrand: "#ffffff" },
    dark: { background: "#101820", text: "#f2f2f2", mutedText: "#b8b8b8", brand: "#ffcc00", onBrand: "#101820" },
  },
  corners: "round",
  header: "filled",
  logo: "Acme Logo.PNG",
  privacyUrl: null,
};

function file(bytes: Uint8Array, sha256 = "ab12cd34ef56"): FolderFile {
  return { bytes, sha256 };
}

// A PNG's signature and header chunk, padded to `bytes` long.
function pngOf(width: number, height: number, bytes = 64): Uint8Array {
  const png = new Uint8Array(bytes);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(png.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return png;
}

// A JPEG's start, an APP0 segment it must skip, then a baseline frame header with the size.
function jpegOf(width: number, height: number): Uint8Array {
  const jpeg = new Uint8Array(40);
  jpeg.set([0xff, 0xd8, 0xff, 0xe0, 0, 6, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xc0, 0, 17, 8]);
  const view = new DataView(jpeg.buffer);
  view.setUint16(15, height);
  view.setUint16(17, width);
  return jpeg;
}

// A web font's signature, padded to `bytes` long.
function fontOf(format: "woff2" | "woff", bytes = 64): Uint8Array {
  const font = new Uint8Array(bytes);
  font.set(format === "woff2" ? [0x77, 0x4f, 0x46, 0x32] : [0x77, 0x4f, 0x46, 0x46]);
  return font;
}

function json(value: unknown): FolderFile {
  return file(new TextEncoder().encode(JSON.stringify(value)));
}

function folderFiles(site: Record<string, unknown>, theme: Record<string, unknown> = THEME): Map<string, FolderFile> {
  return new Map([
    ["site.json", json(site)],
    ["theme.json", json(theme)],
    ["Acme Logo.PNG", file(PNG)],
  ]);
}

function parsed(files: Map<string, FolderFile>): SiteFolder {
  const result = parseSiteFolder(files);
  if (!result.ok) throw new Error(result.errors.join("\n"));
  return result.value;
}

function errorsOf(files: Map<string, FolderFile>): string[] {
  const result = parseSiteFolder(files);
  return result.ok ? [] : result.errors;
}

async function plan(folder: SiteFolder): Promise<SitePlan> {
  const output = await env.DB.batch(currentSiteStatements(folder).map((statement) => env.DB.prepare(statement)));
  const current = parseCurrentSite(folder, output);
  if (!current.ok) throw new Error(current.errors.join("\n"));
  return planSite(folder, current.value, 1_000);
}

async function apply(folder: SiteFolder): Promise<SitePlan> {
  const sitePlan = await plan(folder);
  await env.DB.batch(sitePlan.statements.map((statement) => env.DB.prepare(statement)));
  return sitePlan;
}

async function refusal(folder: SiteFolder): Promise<string> {
  const output = await env.DB.batch(currentSiteStatements(folder).map((statement) => env.DB.prepare(statement)));
  const current = parseCurrentSite(folder, output);
  return current.ok ? "" : current.errors.join("\n");
}

async function rowsOf(siteId: number) {
  const hostnames = await env.DB.prepare("SELECT hostname, is_primary FROM site_hostnames WHERE site_id = ? ORDER BY hostname").bind(siteId).all();
  const members = await env.DB.prepare("SELECT email FROM site_members WHERE site_id = ? ORDER BY email").bind(siteId).all<{ email: string }>();
  const themes = await env.DB.prepare("SELECT version, theme FROM site_themes WHERE site_id = ? ORDER BY version").bind(siteId).all<{ version: number; theme: string }>();
  const site = await env.DB.prepare("SELECT name FROM sites WHERE id = ?").bind(siteId).first<{ name: string }>();
  return { name: site?.name, hostnames: hostnames.results, members: members.results.map((row) => row.email), themes: themes.results };
}

describe("parsing a company's folder", () => {
  it("lower-cases hostnames and emails, and names the logo by its contents", () => {
    const folder = parsed(folderFiles({ name: " Acme ", hostnames: { primary: "Photos.ACME.com", others: ["acme.everyone.camera"] }, members: [" Ann@Acme.com "] }));
    expect(folder).toMatchObject({ name: "Acme", primary: "photos.acme.com", others: ["acme.everyone.camera"], members: ["ann@acme.com"] });
    expect(folder.logo).toEqual({ source: "Acme Logo.PNG", file: "logo-ab12cd34.png", contentType: "image/png" });
    expect(folder.theme.logo).toBe("logo-ab12cd34.png");
  });

  it("takes a theme with no logo and no other hostnames", () => {
    const folder = parsed(folderFiles({ name: "Acme", hostnames: { primary: "photos.acme.com" }, members: [] }, { ...THEME, logo: null }));
    expect(folder.logo).toBeNull();
    expect(folder.others).toEqual([]);
  });

  it("refuses a hostname with a scheme, port, path, trailing dot or bad label, naming each", () => {
    const others = ["https://a.acme.com", "b.acme.com:8443", "c.acme.com/x", "d.acme.com.", "-e.acme.com", "localhost"];
    const errors = errorsOf(folderFiles({ name: "Acme", hostnames: { primary: "photos.acme.com", others }, members: [] }));
    expect(errors).toHaveLength(others.length);
    others.forEach((_, index) => expect(errors[index]).toContain(`hostnames.others[${index}]: give a bare hostname`));
  });

  it("refuses two primaries and a hostname listed twice", () => {
    expect(errorsOf(folderFiles({ name: "Acme", hostnames: { primary: ["a.acme.com", "b.acme.com"] }, members: [] }))).toEqual([
      'site.json: hostnames.primary: give a bare hostname like "photos.acme.com", without https://, a port, a path or a trailing dot.',
    ]);
    expect(errorsOf(folderFiles({ name: "Acme", hostnames: { primary: "a.acme.com", others: ["A.acme.com"] }, members: [] }))).toEqual([
      "site.json: hostnames: a.acme.com is listed more than once.",
    ]);
  });

  it("refuses a bad email, a repeated member and an unknown setting", () => {
    const errors = errorsOf(folderFiles({ name: "Acme", hostnames: { primary: "a.acme.com" }, members: ["ann", "bo@acme.com", "BO@acme.com"], owner: "x" }));
    expect(errors).toEqual([
      "site.json: owner: not a setting. Use name, hostnames, members.",
      'site.json: members[0]: give an email address like "ann@acme.com".',
      "site.json: members: bo@acme.com is listed more than once.",
    ]);
  });

  it("refuses text that doesn't stand out from its background, with the theme parser's words", () => {
    const light = { ...THEME.colours.light, mutedText: "#dddddd" };
    const errors = errorsOf(folderFiles({ name: "Acme", hostnames: { primary: "a.acme.com" }, members: [] }, { ...THEME, colours: { ...THEME.colours, light } }));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^theme\.json: colours\.light: mutedText #dddddd on background #ffffff has a contrast of/);
  });

  it("refuses a missing logo, a logo that isn't the image it says, and missing or broken files", () => {
    const site = { name: "Acme", hostnames: { primary: "a.acme.com" }, members: [] };
    const missingLogo = folderFiles(site, { ...THEME, logo: "gone.png" });
    expect(errorsOf(missingLogo)).toEqual(["theme.json: logo: gone.png is not in the folder."]);
    const fakePng = folderFiles(site);
    fakePng.set("Acme Logo.PNG", file(new TextEncoder().encode("<svg></svg>")));
    expect(errorsOf(fakePng)).toEqual(["theme.json: logo: Acme Logo.PNG is not a PNG image."]);
    const svg = folderFiles(site, { ...THEME, logo: "logo.svg" });
    svg.set("logo.svg", file(new TextEncoder().encode("<svg></svg>")));
    expect(errorsOf(svg)).toEqual(["theme.json: logo: logo.svg must end in .png, .jpg, .jpeg, .gif, .webp."]);
    const broken = new Map([["theme.json", file(new TextEncoder().encode("{"))]]);
    expect(errorsOf(broken)).toEqual(["site.json: missing from the folder.", expect.stringMatching(/^theme\.json: not JSON: /)]);
  });

  it("names the app icon by its contents", () => {
    const files = folderFiles({ name: "Acme", hostnames: { primary: "a.acme.com" }, members: [] }, { ...THEME, icon: "Acme Icon.png" });
    files.set("Acme Icon.png", file(pngOf(512, 512), "99ff00aa11"));
    const folder = parsed(files);
    expect(folder.icon).toEqual({ source: "Acme Icon.png", file: "icon-99ff00aa.png", contentType: "image/png" });
    expect(folder.theme.icon).toBe("icon-99ff00aa.png");
  });

  it("takes a theme with no icon, which keeps ours", () => {
    const folder = parsed(folderFiles({ name: "Acme", hostnames: { primary: "a.acme.com" }, members: [] }));
    expect(folder.icon).toBeNull();
    expect(folder.theme.icon).toBeNull();
  });

  it("refuses an icon that isn't a PNG image, is too big, or isn't 512 by 512", () => {
    const site = { name: "Acme", hostnames: { primary: "a.acme.com" }, members: [] };
    const withIcon = (name: string, bytes: Uint8Array) => {
      const files = folderFiles(site, { ...THEME, icon: name });
      files.set(name, file(bytes));
      return errorsOf(files);
    };
    expect(withIcon("icon.png", new TextEncoder().encode("<svg></svg>"))).toEqual(["theme.json: icon: icon.png is not a PNG image."]);
    expect(withIcon("icon.png", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]))).toEqual(["theme.json: icon: icon.png is not a PNG image."]);
    expect(withIcon("icon.jpg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]))).toEqual(["theme.json: icon: icon.jpg must end in .png."]);
    expect(withIcon("icon.png", pngOf(512, 512, 1024 * 1024 + 1))).toEqual(["theme.json: icon: icon.png must be under 1 MB."]);
    expect(withIcon("icon.png", pngOf(1024, 1024))).toEqual(["theme.json: icon: icon.png is 1024 by 1024 pixels. Make it 512 by 512."]);
    expect(withIcon("icon.png", pngOf(512, 256))).toEqual(["theme.json: icon: icon.png is 512 by 256 pixels. Make it 512 by 512."]);
    const missing = folderFiles(site, { ...THEME, icon: "gone.png" });
    expect(errorsOf(missing)).toEqual(["theme.json: icon: gone.png is not in the folder."]);
  });

  it("names the link preview image by its contents, as a PNG or a JPEG", () => {
    const site = { name: "Acme", hostnames: { primary: "a.acme.com" }, members: [] };
    const png = folderFiles(site, { ...THEME, preview: "Share.png" });
    png.set("Share.png", file(pngOf(1200, 630), "1234abcd99"));
    expect(parsed(png).preview).toEqual({ source: "Share.png", file: "preview-1234abcd.png", contentType: "image/png" });
    expect(parsed(png).theme.preview).toBe("preview-1234abcd.png");
    const jpeg = folderFiles(site, { ...THEME, preview: "share.JPG" });
    jpeg.set("share.JPG", file(jpegOf(1200, 630), "5678ef0011"));
    expect(parsed(jpeg).preview).toEqual({ source: "share.JPG", file: "preview-5678ef00.jpg", contentType: "image/jpeg" });
    expect(parsed(folderFiles(site)).preview).toBeNull();
    expect(parsed(folderFiles(site)).theme.preview).toBeNull();
  });

  it("refuses a preview image that isn't a 1200 by 630 PNG or JPEG under 300 KB", () => {
    const site = { name: "Acme", hostnames: { primary: "a.acme.com" }, members: [] };
    const withPreview = (name: string, bytes: Uint8Array) => {
      const files = folderFiles(site, { ...THEME, preview: name });
      files.set(name, file(bytes));
      return errorsOf(files);
    };
    expect(withPreview("p.webp", pngOf(1200, 630))).toEqual(["theme.json: preview: p.webp must end in .png, .jpg or .jpeg."]);
    expect(withPreview("p.png", jpegOf(1200, 630))).toEqual(["theme.json: preview: p.png is not a PNG image."]);
    expect(withPreview("p.jpg", pngOf(1200, 630))).toEqual(["theme.json: preview: p.jpg is not a JPG image."]);
    expect(withPreview("p.jpg", jpegOf(1080, 1080))).toEqual(["theme.json: preview: p.jpg is 1080 by 1080 pixels. Make it 1200 by 630."]);
    expect(withPreview("p.png", pngOf(1200, 630, 300 * 1024 + 1))).toEqual(["theme.json: preview: p.png must be under 300 KB, or chat apps leave it out. Try a JPEG."]);
    expect(errorsOf(folderFiles(site, { ...THEME, preview: "gone.jpg" }))).toEqual(["theme.json: preview: gone.jpg is not in the folder."]);
  });

  it("names the heading and body fonts by their contents, as WOFF2 or WOFF", () => {
    const site = { name: "Acme", hostnames: { primary: "a.acme.com" }, members: [] };
    const files = folderFiles(site, { ...THEME, headingFont: "Brand Display.WOFF2", bodyFont: "text.woff" });
    files.set("Brand Display.WOFF2", file(fontOf("woff2"), "aa11bb22cc"));
    files.set("text.woff", file(fontOf("woff"), "dd33ee44ff"));
    const folder = parsed(files);
    expect(folder.headingFont).toEqual({ source: "Brand Display.WOFF2", file: "heading-aa11bb22.woff2", contentType: "font/woff2" });
    expect(folder.bodyFont).toEqual({ source: "text.woff", file: "body-dd33ee44.woff", contentType: "font/woff" });
    expect(folder.theme).toMatchObject({ headingFont: "heading-aa11bb22.woff2", bodyFont: "body-dd33ee44.woff" });
    expect(parsed(folderFiles(site)).theme).toMatchObject({ headingFont: null, bodyFont: null });
  });

  it("refuses a font that isn't a web font or is 300 KB or more", () => {
    const site = { name: "Acme", hostnames: { primary: "a.acme.com" }, members: [] };
    const withFont = (name: string, bytes: Uint8Array) => {
      const files = folderFiles(site, { ...THEME, bodyFont: name });
      files.set(name, file(bytes));
      return errorsOf(files);
    };
    expect(withFont("f.ttf", new Uint8Array([0, 1, 0, 0, 9]))).toEqual(["theme.json: bodyFont: f.ttf must be a web font ending in .woff2 or .woff. Convert a .ttf or .otf to WOFF2 first."]);
    expect(withFont("f.woff2", fontOf("woff"))).toEqual(["theme.json: bodyFont: f.woff2 is not a WOFF2 font."]);
    expect(withFont("f.woff", PNG)).toEqual(["theme.json: bodyFont: f.woff is not a WOFF font."]);
    expect(withFont("f.woff2", fontOf("woff2", 300 * 1024 + 1))).toEqual(["theme.json: bodyFont: f.woff2 must be under 300 KB. Keep only the Latin characters, or use WOFF2."]);
    expect(errorsOf(folderFiles(site, { ...THEME, headingFont: "gone.woff2" }))).toEqual(["theme.json: headingFont: gone.woff2 is not in the folder."]);
  });
});

describe("planning a company's site", () => {
  it("creates the site, its hostnames, members and first theme on the first run", async () => {
    const folder = parsed(folderFiles({ name: "Acme", hostnames: { primary: "photos.acme.com", others: ["acme.everyone.camera"] }, members: ["ann@acme.com"] }));
    const sitePlan = await apply(folder);
    expect(sitePlan.changes).toEqual([
      `Create site ${sitePlan.siteId}, "Acme".`,
      "+ hostname photos.acme.com (primary)",
      "+ hostname acme.everyone.camera",
      "+ member ann@acme.com",
      `+ theme version 1, logo Acme Logo.PNG saved as sites/${sitePlan.siteId}/logo-ab12cd34.png`,
    ]);
    expect(sitePlan.confirmName).toBe("Acme");
    expect(sitePlan.uploads).toEqual([{ key: `sites/${sitePlan.siteId}/logo-ab12cd34.png`, source: "Acme Logo.PNG", contentType: "image/png" }]);
    const rows = await rowsOf(sitePlan.siteId);
    expect(rows.hostnames).toEqual([
      { hostname: "acme.everyone.camera", is_primary: 0 },
      { hostname: "photos.acme.com", is_primary: 1 },
    ]);
    expect(rows.members).toEqual(["ann@acme.com"]);
    expect(rows.themes.map((row) => [row.version, JSON.parse(row.theme).logo])).toEqual([[1, "logo-ab12cd34.png"]]);
  });

  it("on a rerun, matches the folder: adds and removes members and hostnames, moves the primary and saves a new theme", async () => {
    const first = await apply(parsed(folderFiles({ name: "Initech", hostnames: { primary: "photos.initech.com", others: ["old.initech.com"] }, members: ["ann@initech.com", "bob@initech.com"] })));
    const rerun = await apply(parsed(folderFiles({ name: "Initech", hostnames: { primary: "new.initech.com", others: ["photos.initech.com"] }, members: ["ann@initech.com", "cy@initech.com"] })));
    expect(rerun.siteId).toBe(first.siteId);
    expect(rerun.changes).toEqual([
      `Update site ${first.siteId}, "Initech".`,
      "- hostname old.initech.com",
      "~ hostname photos.initech.com is no longer the primary",
      "+ hostname new.initech.com (primary)",
      "- member bob@initech.com",
      "+ member cy@initech.com",
      `+ theme version 2, logo Acme Logo.PNG saved as sites/${first.siteId}/logo-ab12cd34.png`,
    ]);
    const rows = await rowsOf(first.siteId);
    expect(rows.hostnames).toEqual([
      { hostname: "new.initech.com", is_primary: 1 },
      { hostname: "photos.initech.com", is_primary: 0 },
    ]);
    expect(rows.members).toEqual(["ann@initech.com", "cy@initech.com"]);
    expect(rows.themes.map((row) => row.version)).toEqual([1, 2]);
  });

  it("promotes an existing hostname to primary after demoting the old one", async () => {
    const first = await apply(parsed(folderFiles({ name: "Hooli", hostnames: { primary: "a.hooli.com", others: ["b.hooli.com"] }, members: [] })));
    const rerun = await apply(parsed(folderFiles({ name: "Hooli", hostnames: { primary: "b.hooli.com", others: ["a.hooli.com"] }, members: [] })));
    expect(rerun.changes.slice(1, 3)).toEqual(["~ hostname a.hooli.com is no longer the primary", "~ hostname b.hooli.com becomes the primary"]);
    expect((await rowsOf(first.siteId)).hostnames).toEqual([
      { hostname: "a.hooli.com", is_primary: 0 },
      { hostname: "b.hooli.com", is_primary: 1 },
    ]);
  });

  it("uploads the icon with the logo and saves its new name in the theme", async () => {
    const files = folderFiles({ name: "Vandelay", hostnames: { primary: "photos.vandelay.com" }, members: [] }, { ...THEME, icon: "icon.png" });
    files.set("icon.png", file(pngOf(512, 512), "77ee66dd55"));
    const sitePlan = await apply(parsed(files));
    const { siteId } = sitePlan;
    expect(sitePlan.changes.at(-1)).toBe(`+ theme version 1, logo Acme Logo.PNG saved as sites/${siteId}/logo-ab12cd34.png, icon icon.png saved as sites/${siteId}/icon-77ee66dd.png`);
    expect(sitePlan.uploads).toEqual([
      { key: `sites/${siteId}/logo-ab12cd34.png`, source: "Acme Logo.PNG", contentType: "image/png" },
      { key: `sites/${siteId}/icon-77ee66dd.png`, source: "icon.png", contentType: "image/png" },
    ]);
    const rows = await rowsOf(siteId);
    expect(rows.themes.map((row) => JSON.parse(row.theme).icon)).toEqual(["icon-77ee66dd.png"]);
  });

  it("uploads the preview image with the logo and saves its new name in the theme", async () => {
    const files = folderFiles({ name: "Kramerica", hostnames: { primary: "photos.kramerica.com" }, members: [] }, { ...THEME, preview: "share.jpg" });
    files.set("share.jpg", file(jpegOf(1200, 630), "44cc33bb22"));
    const sitePlan = await apply(parsed(files));
    const { siteId } = sitePlan;
    expect(sitePlan.changes.at(-1)).toBe(`+ theme version 1, logo Acme Logo.PNG saved as sites/${siteId}/logo-ab12cd34.png, preview share.jpg saved as sites/${siteId}/preview-44cc33bb.jpg`);
    expect(sitePlan.uploads).toEqual([
      { key: `sites/${siteId}/logo-ab12cd34.png`, source: "Acme Logo.PNG", contentType: "image/png" },
      { key: `sites/${siteId}/preview-44cc33bb.jpg`, source: "share.jpg", contentType: "image/jpeg" },
    ]);
    const rows = await rowsOf(siteId);
    expect(rows.themes.map((row) => JSON.parse(row.theme).preview)).toEqual(["preview-44cc33bb.jpg"]);
  });

  it("uploads the fonts with the logo and saves their new names in the theme", async () => {
    const files = folderFiles({ name: "Pendant", hostnames: { primary: "photos.pendant.com" }, members: [] }, { ...THEME, headingFont: "display.woff2", bodyFont: "text.woff2" });
    files.set("display.woff2", file(fontOf("woff2"), "11aa22bb33"));
    files.set("text.woff2", file(fontOf("woff2"), "44cc55dd66"));
    const sitePlan = await apply(parsed(files));
    const { siteId } = sitePlan;
    const fonts = `heading font display.woff2 saved as sites/${siteId}/heading-11aa22bb.woff2, body font text.woff2 saved as sites/${siteId}/body-44cc55dd.woff2`;
    expect(sitePlan.changes.at(-1)).toBe(`+ theme version 1, logo Acme Logo.PNG saved as sites/${siteId}/logo-ab12cd34.png, ${fonts}`);
    expect(sitePlan.uploads).toEqual([
      { key: `sites/${siteId}/logo-ab12cd34.png`, source: "Acme Logo.PNG", contentType: "image/png" },
      { key: `sites/${siteId}/heading-11aa22bb.woff2`, source: "display.woff2", contentType: "font/woff2" },
      { key: `sites/${siteId}/body-44cc55dd.woff2`, source: "text.woff2", contentType: "font/woff2" },
    ]);
    const rows = await rowsOf(siteId);
    expect(rows.themes.map((row) => JSON.parse(row.theme))).toMatchObject([{ headingFont: "heading-11aa22bb.woff2", bodyFont: "body-44cc55dd.woff2" }]);
  });

  it("stores a name and app name with quotes and semicolons exactly, and renames the site", async () => {
    const theme = { ...THEME, appName: "O'Brien's; Photos", logo: null };
    const first = await apply(parsed(folderFiles({ name: "O'Brien's; DROP TABLE sites", hostnames: { primary: "photos.obrien.ie" }, members: [] }, theme)));
    const rows = await rowsOf(first.siteId);
    expect(rows.name).toBe("O'Brien's; DROP TABLE sites");
    expect(JSON.parse(rows.themes[0]?.theme ?? "{}").appName).toBe("O'Brien's; Photos");
    const renamed = await apply(parsed(folderFiles({ name: "O'Brien & Sons", hostnames: { primary: "photos.obrien.ie" }, members: [] }, theme)));
    expect(renamed.confirmName).toBe("O'Brien's; DROP TABLE sites");
    expect(renamed.changes[0]).toBe(`Rename site ${first.siteId} from "O'Brien's; DROP TABLE sites" to "O'Brien & Sons".`);
    expect((await rowsOf(first.siteId)).name).toBe("O'Brien & Sons");
  });

  it("refuses hostnames of two different sites, and a known name whose hostnames are all new", async () => {
    await apply(parsed(folderFiles({ name: "Globex", hostnames: { primary: "photos.globex.com" }, members: [] })));
    await apply(parsed(folderFiles({ name: "Umbrella", hostnames: { primary: "photos.umbrella.com" }, members: [] })));
    const both = parsed(folderFiles({ name: "Globex", hostnames: { primary: "photos.globex.com", others: ["photos.umbrella.com"] }, members: [] }));
    expect(await refusal(both)).toMatch(/photos\.globex\.com belongs to site \d+ \(Globex\), photos\.umbrella\.com belongs to site \d+ \(Umbrella\)\. A folder can only describe one site\./);
    const allNew = parsed(folderFiles({ name: "Globex", hostnames: { primary: "photos.globex.net" }, members: [] }));
    expect(await refusal(allNew)).toMatch(/Site \d+ is already named "Globex", but none of its hostnames are in site\.json\./);
  });
});
