// The pure half of `node scripts/site.ts`: parses a company's folder, reads where its site stands, and plans the SQL.
import { parseTheme, type Theme } from "../src/core/theme.ts";

export type FolderFile = { readonly bytes: Uint8Array; readonly sha256: string };

// A file from the folder to upload: the logo, the app icon, the link preview or header image, or a font.
export type SiteImage = { readonly source: string; readonly file: string; readonly contentType: string };

export type SiteFolder = {
  readonly name: string;
  readonly primary: string;
  readonly others: readonly string[];
  readonly members: readonly string[];
  readonly theme: Theme;
  readonly logo: SiteImage | null;
  readonly icon: SiteImage | null;
  readonly preview: SiteImage | null;
  readonly headingFont: SiteImage | null;
  readonly bodyFont: SiteImage | null;
  readonly headerImage: SiteImage | null;
};

export type HostnameRow = { readonly hostname: string; readonly isPrimary: boolean };

export type CurrentSite =
  | { readonly kind: "new"; readonly id: number }
  | {
      readonly kind: "existing";
      readonly id: number;
      readonly name: string;
      readonly hostnames: readonly HostnameRow[];
      readonly members: readonly string[];
      readonly themeVersion: number;
    };

export type SitePlan = {
  readonly siteId: number;
  // Typed before writing to production: the site's name as it stands, so a folder that matched another company shows.
  readonly confirmName: string;
  readonly changes: readonly string[];
  readonly statements: readonly string[];
  readonly uploads: readonly { readonly key: string; readonly source: string; readonly contentType: string }[];
};

type Parse<T> = { ok: true; value: T } | { ok: false; errors: string[] };

const SITE_FIELDS = ["name", "hostnames", "members"];
const HOSTNAME_FIELDS = ["primary", "others"];
const NAME_MAX = 80;
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HOSTNAME_LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const HOSTNAME_MAX = 253;
const NOT_A_BARE_HOSTNAME = /[/:@?#\s]|\.$/;
const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const LOGO_TYPES: Record<string, { contentType: string; starts: (bytes: Uint8Array) => boolean }> = {
  png: { contentType: "image/png", starts: (bytes) => startsWith(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  jpg: { contentType: "image/jpeg", starts: (bytes) => startsWith(bytes, 0, [0xff, 0xd8, 0xff]) },
  jpeg: { contentType: "image/jpeg", starts: (bytes) => startsWith(bytes, 0, [0xff, 0xd8, 0xff]) },
  gif: { contentType: "image/gif", starts: (bytes) => startsWith(bytes, 0, [0x47, 0x49, 0x46, 0x38]) },
  webp: { contentType: "image/webp", starts: (bytes) => startsWith(bytes, 0, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, 8, [0x57, 0x45, 0x42, 0x50]) },
};
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_HEADER_CHUNK = [0x49, 0x48, 0x44, 0x52];
// The manifest lists the icon at this size, and phones scale it down for the home screen.
const ICON_SIZE = 512;
const ICON_MAX_BYTES = 1024 * 1024;
const PREVIEW_WIDTH = 1200;
const PREVIEW_HEIGHT = 630;
const PREVIEW_MAX_BYTES = 300 * 1024;
const FONT_MAX_BYTES = 2 * 1024 * 1024;
const HEADER_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
const WOFF2_SIGNATURE = [0x77, 0x4f, 0x46, 0x32];
const PREVIEW_TYPES: Record<string, { contentType: string; size: (bytes: Uint8Array) => { width: number; height: number } | null }> = {
  png: { contentType: "image/png", size: (bytes) => pngSize(bytes) },
  jpg: { contentType: "image/jpeg", size: (bytes) => jpegSize(bytes) },
  jpeg: { contentType: "image/jpeg", size: (bytes) => jpegSize(bytes) },
};

function startsWith(bytes: Uint8Array, offset: number, expected: number[]): boolean {
  return expected.every((byte, index) => bytes[offset + index] === byte);
}

function fieldsOf(value: unknown): Map<string, unknown> | null {
  const isObject = typeof value === "object" && value !== null && !Array.isArray(value);
  return isObject ? new Map(Object.entries(value)) : null;
}

function unknownFields(prefix: string, fields: Map<string, unknown>, known: string[]): string[] {
  return [...fields.keys()].filter((key) => !known.includes(key)).map((key) => `${prefix}${key}: not a setting. Use ${known.join(", ")}.`);
}

function readJson(files: ReadonlyMap<string, FolderFile>, name: string, errors: string[]): unknown {
  const file = files.get(name);
  if (!file) {
    errors.push(`${name}: missing from the folder.`);
    return undefined;
  }
  try {
    return JSON.parse(new TextDecoder().decode(file.bytes));
  } catch (err) {
    errors.push(`${name}: not JSON: ${err instanceof Error ? err.message : String(err)}`);
    return undefined;
  }
}

function parseName(value: unknown, errors: string[]): string | null {
  const name = typeof value === "string" ? value.trim() : "";
  const isValid = name !== "" && name.length <= NAME_MAX && !CONTROL_CHARACTER.test(name);
  if (isValid) return name;
  errors.push(`site.json: name: give the company's name as text of 1 to ${NAME_MAX} characters.`);
  return null;
}

// Lower-cased, and in punycode when it has other letters, as a request's hostname arrives.
export function parseHostname(field: string, value: unknown, errors: string[]): string | null {
  const given = typeof value === "string" ? value.trim() : "";
  const url = given !== "" && !NOT_A_BARE_HOSTNAME.test(given) && URL.canParse(`https://${given}`) ? new URL(`https://${given}`) : null;
  const hostname = url?.hostname ?? "";
  const labels = hostname.split(".");
  const isValid = labels.length >= 2 && hostname.length <= HOSTNAME_MAX && labels.every((label) => HOSTNAME_LABEL.test(label));
  if (isValid) return hostname;
  errors.push(`site.json: ${field}: give a bare hostname like "photos.acme.com", without https://, a port, a path or a trailing dot.`);
  return null;
}

function parseHostnames(value: unknown, errors: string[]): { primary: string; others: string[] } | null {
  const fields = fieldsOf(value);
  if (!fields) {
    errors.push('site.json: hostnames: give { "primary": "photos.acme.com", "others": [] }.');
    return null;
  }
  errors.push(...unknownFields("site.json: hostnames.", fields, HOSTNAME_FIELDS));
  const primary = parseHostname("hostnames.primary", fields.get("primary"), errors);
  const givenOthers = fields.get("others") ?? [];
  if (!Array.isArray(givenOthers)) {
    errors.push("site.json: hostnames.others: give a list of hostnames.");
    return null;
  }
  const others = givenOthers.map((other: unknown, index) => parseHostname(`hostnames.others[${index}]`, other, errors));
  if (primary === null || others.some((other) => other === null)) return null;
  const all = [primary, ...others.filter((other) => other !== null)];
  const repeated = all.filter((hostname, index) => all.indexOf(hostname) !== index);
  for (const hostname of new Set(repeated)) errors.push(`site.json: hostnames: ${hostname} is listed more than once.`);
  return repeated.length === 0 ? { primary, others: all.slice(1) } : null;
}

function parseMembers(value: unknown, errors: string[]): string[] | null {
  if (!Array.isArray(value)) {
    errors.push("site.json: members: give a list of email addresses, which may be empty.");
    return null;
  }
  const members: string[] = [];
  value.forEach((given: unknown, index) => {
    const email = typeof given === "string" ? given.trim().toLowerCase() : "";
    if (!EMAIL_PATTERN.test(email)) errors.push(`site.json: members[${index}]: give an email address like "ann@acme.com".`);
    else if (members.includes(email)) errors.push(`site.json: members: ${email} is listed more than once.`);
    else members.push(email);
  });
  return members.length === value.length ? members : null;
}

function parseSiteJson(value: unknown, errors: string[]): Omit<SiteFolder, "theme" | "logo" | "icon" | "preview" | "headingFont" | "bodyFont" | "headerImage"> | null {
  if (value === undefined) return null;
  const fields = fieldsOf(value);
  if (!fields) {
    errors.push(`site.json: give an object with ${SITE_FIELDS.join(", ")}.`);
    return null;
  }
  errors.push(...unknownFields("site.json: ", fields, SITE_FIELDS));
  const name = parseName(fields.get("name"), errors);
  const hostnames = parseHostnames(fields.get("hostnames"), errors);
  const members = parseMembers(fields.get("members"), errors);
  if (name === null || hostnames === null || members === null) return null;
  return { name, ...hostnames, members };
}

// The logo is saved under a name made from its contents, since browsers keep a logo for a year by its name.
function parseLogo(files: ReadonlyMap<string, FolderFile>, source: string, errors: string[]): SiteImage | null {
  const file = files.get(source);
  const extension = source.split(".").pop()?.toLowerCase() ?? "";
  const type = LOGO_TYPES[extension];
  if (!file) {
    errors.push(`theme.json: logo: ${source} is not in the folder.`);
    return null;
  }
  if (!type) {
    errors.push(`theme.json: logo: ${source} must end in ${Object.keys(LOGO_TYPES).map((name) => `.${name}`).join(", ")}.`);
    return null;
  }
  if (!type.starts(file.bytes)) errors.push(`theme.json: logo: ${source} is not a ${extension.toUpperCase()} image.`);
  if (file.bytes.length > LOGO_MAX_BYTES) errors.push(`theme.json: logo: ${source} must be under ${LOGO_MAX_BYTES / 1024 / 1024} MB.`);
  if (file.bytes.length === 0) errors.push(`theme.json: logo: ${source} is empty.`);
  return { source, file: `logo-${file.sha256.slice(0, 8)}.${extension}`, contentType: type.contentType };
}

function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  const isPng = startsWith(bytes, 0, PNG_SIGNATURE) && startsWith(bytes, 12, PNG_HEADER_CHUNK) && bytes.length >= 24;
  if (!isPng) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

// The icon is named by its contents like the logo. It must be a square PNG, which every phone and browser takes.
function parseIcon(files: ReadonlyMap<string, FolderFile>, source: string, errors: string[]): SiteImage | null {
  const file = files.get(source);
  if (!file) {
    errors.push(`theme.json: icon: ${source} is not in the folder.`);
    return null;
  }
  if (!source.toLowerCase().endsWith(".png")) {
    errors.push(`theme.json: icon: ${source} must end in .png.`);
    return null;
  }
  const size = pngSize(file.bytes);
  const isRightSize = size !== null && size.width === ICON_SIZE && size.height === ICON_SIZE;
  if (size === null) errors.push(`theme.json: icon: ${source} is not a PNG image.`);
  else if (!isRightSize) errors.push(`theme.json: icon: ${source} is ${size.width} by ${size.height} pixels. Make it ${ICON_SIZE} by ${ICON_SIZE}.`);
  if (file.bytes.length > ICON_MAX_BYTES) errors.push(`theme.json: icon: ${source} must be under ${ICON_MAX_BYTES / 1024 / 1024} MB.`);
  return { source, file: `icon-${file.sha256.slice(0, 8)}.png`, contentType: "image/png" };
}

// Reads the size from the first frame header, walking the segments before it.
function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (!startsWith(bytes, 0, [0xff, 0xd8])) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;
  while (offset + 9 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1]!;
    const isFrameHeader = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrameHeader) return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) };
    offset += 2 + view.getUint16(offset + 2);
  }
  return null;
}

// The preview is named by its contents like the logo. Chat apps show it at this size, and skip a big file.
function parsePreview(files: ReadonlyMap<string, FolderFile>, source: string, errors: string[]): SiteImage | null {
  const file = files.get(source);
  const extension = source.split(".").pop()?.toLowerCase() ?? "";
  const type = PREVIEW_TYPES[extension];
  if (!file) {
    errors.push(`theme.json: preview: ${source} is not in the folder.`);
    return null;
  }
  if (!type) {
    errors.push(`theme.json: preview: ${source} must end in .png, .jpg or .jpeg.`);
    return null;
  }
  const size = type.size(file.bytes);
  const isRightSize = size !== null && size.width === PREVIEW_WIDTH && size.height === PREVIEW_HEIGHT;
  if (size === null) errors.push(`theme.json: preview: ${source} is not a ${extension.toUpperCase()} image.`);
  else if (!isRightSize) errors.push(`theme.json: preview: ${source} is ${size.width} by ${size.height} pixels. Make it ${PREVIEW_WIDTH} by ${PREVIEW_HEIGHT}.`);
  if (file.bytes.length > PREVIEW_MAX_BYTES) errors.push(`theme.json: preview: ${source} must be under ${PREVIEW_MAX_BYTES / 1024} KB, or chat apps leave it out. Try a JPEG.`);
  return { source, file: `preview-${file.sha256.slice(0, 8)}.${extension}`, contentType: type.contentType };
}

// Any size works, since the header covers it; a wide photo suits it best.
function parseHeaderImage(files: ReadonlyMap<string, FolderFile>, source: string, errors: string[]): SiteImage | null {
  const file = files.get(source);
  const extension = source.split(".").pop()?.toLowerCase() ?? "";
  const type = PREVIEW_TYPES[extension];
  if (!file) {
    errors.push(`theme.json: headerImage: ${source} is not in the folder.`);
    return null;
  }
  if (!type) {
    errors.push(`theme.json: headerImage: ${source} must end in .png, .jpg or .jpeg.`);
    return null;
  }
  if (type.size(file.bytes) === null) errors.push(`theme.json: headerImage: ${source} is not a ${extension.toUpperCase()} image.`);
  if (file.bytes.length > HEADER_IMAGE_MAX_BYTES) errors.push(`theme.json: headerImage: ${source} must be under ${HEADER_IMAGE_MAX_BYTES / 1024 / 1024} MB.`);
  return { source, file: `header-${file.sha256.slice(0, 8)}.${extension}`, contentType: type.contentType };
}

// A font is named by its contents like the logo. Only woff2, which every browser the app supports reads.
function parseFont(files: ReadonlyMap<string, FolderFile>, field: "headingFont" | "bodyFont", source: string, errors: string[]): SiteImage | null {
  const file = files.get(source);
  if (!file) {
    errors.push(`theme.json: ${field}: ${source} is not in the folder.`);
    return null;
  }
  if (!source.toLowerCase().endsWith(".woff2")) {
    errors.push(`theme.json: ${field}: ${source} must end in .woff2.`);
    return null;
  }
  if (!startsWith(file.bytes, 0, WOFF2_SIGNATURE)) errors.push(`theme.json: ${field}: ${source} is not a woff2 font.`);
  if (file.bytes.length > FONT_MAX_BYTES) errors.push(`theme.json: ${field}: ${source} must be under ${FONT_MAX_BYTES / 1024 / 1024} MB.`);
  return { source, file: `font-${file.sha256.slice(0, 8)}.woff2`, contentType: "font/woff2" };
}

// The theme as saved names each file by the name it is uploaded as, not the one in the folder.
function parseThemeJson(files: ReadonlyMap<string, FolderFile>, value: unknown, errors: string[]): Pick<SiteFolder, "theme" | "logo" | "icon" | "preview" | "headingFont" | "bodyFont" | "headerImage"> | null {
  if (value === undefined) return null;
  const fields = fieldsOf(value);
  const logoSource = fields?.get("logo");
  const iconSource = fields?.get("icon");
  const previewSource = fields?.get("preview");
  const headingSource = fields?.get("headingFont");
  const bodySource = fields?.get("bodyFont");
  const headerImageSource = fields?.get("headerImage");
  const logo = typeof logoSource === "string" ? parseLogo(files, logoSource, errors) : null;
  const icon = typeof iconSource === "string" ? parseIcon(files, iconSource, errors) : null;
  const preview = typeof previewSource === "string" ? parsePreview(files, previewSource, errors) : null;
  const headingFont = typeof headingSource === "string" ? parseFont(files, "headingFont", headingSource, errors) : null;
  const bodyFont = typeof bodySource === "string" ? parseFont(files, "bodyFont", bodySource, errors) : null;
  const headerImage = typeof headerImageSource === "string" ? parseHeaderImage(files, headerImageSource, errors) : null;
  if (fields && typeof logoSource === "string") fields.set("logo", logo?.file ?? null);
  if (fields && typeof iconSource === "string") fields.set("icon", icon?.file ?? null);
  if (fields && typeof previewSource === "string") fields.set("preview", preview?.file ?? null);
  if (fields && typeof headingSource === "string") fields.set("headingFont", headingFont?.file ?? null);
  if (fields && typeof bodySource === "string") fields.set("bodyFont", bodyFont?.file ?? null);
  if (fields && typeof headerImageSource === "string") fields.set("headerImage", headerImage?.file ?? null);
  const parsed = parseTheme(fields ? Object.fromEntries(fields) : value);
  if (!parsed.ok) {
    errors.push(...parsed.errors.map((error) => `theme.json: ${error}`));
    return null;
  }
  return { theme: parsed.theme, logo, icon, preview, headingFont, bodyFont, headerImage };
}

// Every problem with the folder's site.json, theme.json and images, or the company they describe.
export function parseSiteFolder(files: ReadonlyMap<string, FolderFile>): Parse<SiteFolder> {
  const errors: string[] = [];
  const site = parseSiteJson(readJson(files, "site.json", errors), errors);
  const theme = parseThemeJson(files, readJson(files, "theme.json", errors), errors);
  if (errors.length > 0 || site === null || theme === null) return { ok: false, errors };
  return { ok: true, value: { ...site, ...theme } };
}

export function sqlText(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function hostnamesOf(folder: SiteFolder): string[] {
  return [folder.primary, ...folder.others];
}

// Read-only statements whose results parseCurrentSite reads, in this order.
export function currentSiteStatements(folder: SiteFolder): string[] {
  const listed = hostnamesOf(folder).map(sqlText).join(", ");
  const matched = `SELECT site_id FROM site_hostnames WHERE hostname IN (${listed})`;
  return [
    `SELECT id, name, (SELECT COALESCE(MAX(version), 0) FROM site_themes WHERE site_id = sites.id) AS theme_version FROM sites WHERE id IN (${matched}) OR name = ${sqlText(folder.name)};`,
    `SELECT site_id, hostname, is_primary FROM site_hostnames WHERE site_id IN (${matched});`,
    `SELECT site_id, email FROM site_members WHERE site_id IN (${matched});`,
    "SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM sites;",
  ];
}

type Row = Map<string, unknown>;

function rowsOf(output: unknown, index: number): Row[] {
  const result = Array.isArray(output) ? fieldsOf(output[index]) : null;
  const rows = result?.get("results");
  if (!Array.isArray(rows)) throw new Error(`The database's answer to query ${index + 1} has no results: ${JSON.stringify(output)}`);
  return rows.map((row: unknown) => fieldsOf(row) ?? new Map());
}

function numberOf(row: Row, column: string): number {
  const value = row.get(column);
  if (typeof value !== "number") throw new Error(`Expected a number in ${column}, got ${JSON.stringify(value)}.`);
  return value;
}

function textOf(row: Row, column: string): string {
  const value = row.get(column);
  if (typeof value !== "string") throw new Error(`Expected text in ${column}, got ${JSON.stringify(value)}.`);
  return value;
}

// A name that matches a site none of the hostnames do is refused, so replacing every hostname can't make a second company.
export function parseCurrentSite(folder: SiteFolder, output: unknown): Parse<CurrentSite> {
  const sites = rowsOf(output, 0);
  const hostnameRows = rowsOf(output, 1);
  const memberRows = rowsOf(output, 2);
  const nextId = numberOf(rowsOf(output, 3)[0] ?? new Map(), "next_id");
  const listed = hostnamesOf(folder);
  const owners = hostnameRows.filter((row) => listed.includes(textOf(row, "hostname")));
  const ownerIds = [...new Set(owners.map((row) => numberOf(row, "site_id")))];
  const siteName = (id: number) => textOf(sites.find((row) => numberOf(row, "id") === id) ?? new Map(), "name");
  if (ownerIds.length > 1) {
    const owned = owners.map((row) => `${textOf(row, "hostname")} belongs to site ${numberOf(row, "site_id")} (${siteName(numberOf(row, "site_id"))})`);
    return { ok: false, errors: [`site.json: hostnames: ${owned.join(", ")}. A folder can only describe one site.`] };
  }
  const [id] = ownerIds;
  if (id === undefined) {
    const sameName = sites.find((row) => textOf(row, "name") === folder.name);
    if (!sameName) return { ok: true, value: { kind: "new", id: nextId } };
    const existing = `Site ${numberOf(sameName, "id")} is already named "${folder.name}", but none of its hostnames are in site.json.`;
    return { ok: false, errors: [`site.json: ${existing} List one of them so this run updates that site, or choose another name.`] };
  }
  const site = sites.find((row) => numberOf(row, "id") === id) ?? new Map();
  const ofSite = (row: Row) => numberOf(row, "site_id") === id;
  const hostnames = hostnameRows.filter(ofSite).map((row) => ({ hostname: textOf(row, "hostname"), isPrimary: numberOf(row, "is_primary") === 1 }));
  const members = memberRows.filter(ofSite).map((row) => textOf(row, "email"));
  return { ok: true, value: { kind: "existing", id, name: textOf(site, "name"), hostnames, members, themeVersion: numberOf(site, "theme_version") } };
}

function hostnameStatements(id: number, folder: SiteFolder, current: readonly HostnameRow[], changes: string[]): string[] {
  const listed = hostnamesOf(folder);
  const where = (hostname: string) => `WHERE site_id = ${id} AND hostname = ${sqlText(hostname)};`;
  const removed = current.filter((row) => !listed.includes(row.hostname));
  const demoted = current.filter((row) => row.isPrimary && folder.others.includes(row.hostname));
  const promoted = current.filter((row) => !row.isPrimary && row.hostname === folder.primary);
  const added = listed.filter((hostname) => !current.some((row) => row.hostname === hostname));
  const statements: string[] = [];
  for (const { hostname } of removed) {
    changes.push(`- hostname ${hostname}`);
    statements.push(`DELETE FROM site_hostnames ${where(hostname)}`);
  }
  for (const { hostname } of demoted) {
    changes.push(`~ hostname ${hostname} is no longer the primary`);
    statements.push(`UPDATE site_hostnames SET is_primary = 0 ${where(hostname)}`);
  }
  for (const { hostname } of promoted) {
    changes.push(`~ hostname ${hostname} becomes the primary`);
    statements.push(`UPDATE site_hostnames SET is_primary = 1 ${where(hostname)}`);
  }
  for (const hostname of added) {
    const isPrimary = hostname === folder.primary;
    changes.push(`+ hostname ${hostname}${isPrimary ? " (primary)" : ""}`);
    statements.push(`INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (${sqlText(hostname)}, ${id}, ${isPrimary ? 1 : 0});`);
  }
  return statements;
}

function memberStatements(id: number, folder: SiteFolder, current: readonly string[], now: number, changes: string[]): string[] {
  const removed = current.filter((email) => !folder.members.includes(email));
  const added = folder.members.filter((email) => !current.includes(email));
  const statements: string[] = [];
  for (const email of removed) {
    changes.push(`- member ${email}`);
    statements.push(`DELETE FROM site_members WHERE site_id = ${id} AND email = ${sqlText(email)};`);
  }
  for (const email of added) {
    changes.push(`+ member ${email}`);
    statements.push(`INSERT INTO site_members (site_id, email, created_at) VALUES (${id}, ${sqlText(email)}, ${now});`);
  }
  return statements;
}

// One statement per line, in an order the one-primary index accepts: removals and demotions before the new primary.
export function planSite(folder: SiteFolder, current: CurrentSite, now: number): SitePlan {
  const { id } = current;
  const isNew = current.kind === "new";
  const changes: string[] = [];
  const statements: string[] = [];
  if (isNew) {
    changes.push(`Create site ${id}, "${folder.name}".`);
    statements.push(`INSERT INTO sites (id, name, created_at) VALUES (${id}, ${sqlText(folder.name)}, ${now});`);
  } else if (current.name !== folder.name) {
    changes.push(`Rename site ${id} from "${current.name}" to "${folder.name}".`);
    statements.push(`UPDATE sites SET name = ${sqlText(folder.name)} WHERE id = ${id};`);
  } else {
    changes.push(`Update site ${id}, "${folder.name}".`);
  }
  statements.push(...hostnameStatements(id, folder, isNew ? [] : current.hostnames, changes));
  statements.push(...memberStatements(id, folder, isNew ? [] : current.members, now, changes));
  const version = isNew ? 1 : current.themeVersion + 1;
  const upload = (image: SiteImage) => ({ key: `sites/${id}/${image.file}`, source: image.source, contentType: image.contentType });
  const logo = folder.logo ? upload(folder.logo) : null;
  const icon = folder.icon ? upload(folder.icon) : null;
  const preview = folder.preview ? upload(folder.preview) : null;
  const logoChange = logo ? `logo ${logo.source} saved as ${logo.key}` : "no logo";
  const iconChange = icon ? `, icon ${icon.source} saved as ${icon.key}` : "";
  const previewChange = preview ? `, preview ${preview.source} saved as ${preview.key}` : "";
  const headingFont = folder.headingFont ? upload(folder.headingFont) : null;
  const bodyFont = folder.bodyFont ? upload(folder.bodyFont) : null;
  const headingChange = headingFont ? `, heading font ${headingFont.source} saved as ${headingFont.key}` : "";
  const bodyChange = bodyFont ? `, body font ${bodyFont.source} saved as ${bodyFont.key}` : "";
  const headerImage = folder.headerImage ? upload(folder.headerImage) : null;
  const headerImageChange = headerImage ? `, header image ${headerImage.source} saved as ${headerImage.key}` : "";
  changes.push(`+ theme version ${version}, ${logoChange}${iconChange}${previewChange}${headingChange}${bodyChange}${headerImageChange}`);
  statements.push(`INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (${id}, ${version}, ${sqlText(JSON.stringify(folder.theme))}, ${now});`);
  const confirmName = isNew ? folder.name : current.name;
  // One font file can serve as both, and goes up once.
  const files = [logo, icon, preview, headingFont, bodyFont, headerImage].filter((file) => file !== null);
  const uploads = files.filter((file, index) => files.findIndex((other) => other.key === file.key) === index);
  return { siteId: id, confirmName, changes, statements, uploads };
}
