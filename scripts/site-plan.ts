// The pure half of `node scripts/site.ts`: parses a company's folder, reads where its site stands, and plans the SQL.
import { parseHostname, parseMemberEmail, parseSiteFile, parseSiteName, type SiteFile, type SiteFileField, type SiteUpload } from "../src/core/site-setup.ts";
import { parseTheme, type Theme } from "../src/core/theme.ts";

export type FolderFile = SiteUpload;

// A file from the folder to upload: the logo, the app icon, the link preview or header image, or a font.
export type SiteImage = SiteFile & { readonly source: string };

export type SiteFolder = {
  readonly name: string;
  readonly primary: string;
  readonly others: readonly string[];
  readonly members: readonly string[];
  readonly theme: Theme;
} & ThemeImages;

type ThemeImages = { readonly [field in SiteFileField]: SiteImage | null };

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

function fieldsOf(value: unknown): Map<string, unknown> | null {
  const isObject = typeof value === "object" && value !== null && !Array.isArray(value);
  return isObject ? new Map(Object.entries(value)) : null;
}

function unknownFields(prefix: string, fields: Map<string, unknown>, known: string[]): string[] {
  return [...fields.keys()].filter((key) => !known.includes(key)).map((key) => `${prefix}${key}: not a setting. Use ${known.join(", ")}.`);
}

// Core's checks name the field at fault, and the folder's reader needs the file it is in too.
function inFile<T>(name: string, errors: string[], parse: (found: string[]) => T): T {
  const found: string[] = [];
  const value = parse(found);
  errors.push(...found.map((error) => `${name}: ${error}`));
  return value;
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

function parseHostnames(value: unknown, errors: string[]): { primary: string; others: string[] } | null {
  const fields = fieldsOf(value);
  if (!fields) {
    errors.push('site.json: hostnames: give { "primary": "photos.acme.com", "others": [] }.');
    return null;
  }
  errors.push(...unknownFields("site.json: hostnames.", fields, HOSTNAME_FIELDS));
  const primary = inFile("site.json", errors, (found) => parseHostname("hostnames.primary", fields.get("primary"), found));
  const givenOthers = fields.get("others") ?? [];
  if (!Array.isArray(givenOthers)) {
    errors.push("site.json: hostnames.others: give a list of hostnames.");
    return null;
  }
  const others = givenOthers.map((other: unknown, index) => inFile("site.json", errors, (found) => parseHostname(`hostnames.others[${index}]`, other, found)));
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
    const email = inFile("site.json", errors, (found) => parseMemberEmail(`members[${index}]`, given, found));
    if (email === null) return;
    if (members.includes(email)) errors.push(`site.json: members: ${email} is listed more than once.`);
    else members.push(email);
  });
  return members.length === value.length ? members : null;
}

function parseSiteJson(value: unknown, errors: string[]): Omit<SiteFolder, "theme" | SiteFileField> | null {
  if (value === undefined) return null;
  const fields = fieldsOf(value);
  if (!fields) {
    errors.push(`site.json: give an object with ${SITE_FIELDS.join(", ")}.`);
    return null;
  }
  errors.push(...unknownFields("site.json: ", fields, SITE_FIELDS));
  const name = inFile("site.json", errors, (found) => parseSiteName(fields.get("name"), found));
  const hostnames = parseHostnames(fields.get("hostnames"), errors);
  const members = parseMembers(fields.get("members"), errors);
  if (name === null || hostnames === null || members === null) return null;
  return { name, ...hostnames, members };
}

function parseImage(files: ReadonlyMap<string, FolderFile>, field: SiteFileField, source: unknown, errors: string[]): SiteImage | null {
  if (typeof source !== "string") return null;
  const upload = files.get(source);
  if (!upload) {
    errors.push(`theme.json: ${field}: ${source} is not in the folder.`);
    return null;
  }
  const file = inFile("theme.json", errors, (found) => parseSiteFile(field, source, upload, found));
  return file ? { source, ...file } : null;
}

// The theme as saved names each file by the name it is uploaded as, not the one in the folder.
function parseThemeJson(files: ReadonlyMap<string, FolderFile>, value: unknown, errors: string[]): Pick<SiteFolder, "theme" | SiteFileField> | null {
  if (value === undefined) return null;
  const fields = fieldsOf(value);
  const image = (field: SiteFileField): SiteImage | null => {
    const source = fields?.get(field);
    const parsed = parseImage(files, field, source, errors);
    if (typeof source === "string") fields?.set(field, parsed?.file ?? null);
    return parsed;
  };
  const images: ThemeImages = {
    logo: image("logo"),
    icon: image("icon"),
    preview: image("preview"),
    headingFont: image("headingFont"),
    bodyFont: image("bodyFont"),
    headerImage: image("headerImage"),
  };
  const theme = inFile("theme.json", errors, (found) => {
    const parsed = parseTheme(fields ? Object.fromEntries(fields) : value);
    if (parsed.ok) return parsed.theme;
    found.push(...parsed.errors);
    return null;
  });
  return theme ? { theme, ...images } : null;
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
