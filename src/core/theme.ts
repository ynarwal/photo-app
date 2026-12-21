import { hashText } from "../pages/stylesheet";

// One mode's colours. The surfaces, lines and hairlines the page also needs are made from these.
export type Palette = {
  readonly background: string;
  readonly text: string;
  readonly mutedText: string;
  readonly brand: string;
  readonly onBrand: string;
};

export type Corners = "square" | "soft" | "round";
export type HeaderStyle = "rule" | "filled";

export type Theme = {
  readonly appName: string;
  readonly colours: { readonly light: Palette; readonly dark: Palette };
  readonly corners: Corners;
  readonly header: HeaderStyle;
  // A file in R2 under sites/<site id>/. A changed file needs a new name, since browsers keep it for a year.
  readonly logo: string | null;
  // The app icon (512 by 512 PNG) and link preview image (1200 by 630 PNG or JPEG), in R2 like the logo. Null: our icon, no image.
  readonly icon: string | null;
  readonly preview: string | null;
  // The company's own privacy policy, linked from the privacy and terms pages on its address.
  readonly privacyUrl: string | null;
};

// A company's live theme, on a paid event of that company.
export type SiteTheme = { siteId: number; theme: Theme };

export type ThemeParse = { ok: true; theme: Theme } | { ok: false; errors: string[] };

type Rgb = { r: number; g: number; b: number };

const THEME_FIELDS = ["appName", "colours", "corners", "header", "logo", "icon", "preview", "privacyUrl"];
const MODES = ["light", "dark"];
const ROLES = ["background", "text", "mutedText", "brand", "onBrand"];
const CORNERS: Corners[] = ["square", "soft", "round"];
const HEADER_STYLES: HeaderStyle[] = ["rule", "filled"];
const APP_NAME_MAX = 40;
const COLOUR_PATTERN = /^#[0-9a-f]{6}$/i;
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;
const LOGO_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}\.(png|jpg|jpeg|webp|gif)$/;
const ICON_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}\.png$/;
const PREVIEW_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}\.(png|jpg|jpeg)$/;
const PRIVACY_URL_MAX = 500;
const MIN_TEXT_CONTRAST = 4.5;
const SUGGESTION_STEPS = 100;

// Each surface moves from the background toward the text, as the app's own surfaces do. Text sits on all three.
const SURFACES = [
  { name: "the raised surface", variable: "--raised", towardText: 0.06 },
  { name: "the second surface", variable: "--surface-2", towardText: 0.1 },
  { name: "the third surface", variable: "--surface-3", towardText: 0.16 },
];

// Text colours the app keeps on every theme, as in src/pages/styles.ts. They sit on the company's background.
const FIXED_TEXT: Record<string, { name: string; colour: string }[]> = {
  light: [
    { name: "the app's danger text", colour: "#b23b1d" },
    { name: "the app's live text", colour: "#035d57" },
  ],
  dark: [
    { name: "the app's danger text", colour: "#f37e61" },
    { name: "the app's live text", colour: "#8ed3cc" },
  ],
};

export const RADII: Record<Corners, { button: string; control: string; sheet: string }> = {
  square: { button: "0", control: "0", sheet: "0" },
  soft: { button: "3px", control: "8px", sheet: "20px" },
  round: { button: "999px", control: "16px", sheet: "28px" },
};

// The header takes the brand colour, and its text the on-brand colour. The bottom bar sits inside the header in the
// markup but over the page, so it keeps the page's text colours.
const FILLED_HEADER_CSS = `
html body.event #top { border-top-color: var(--theme-brand); --fg: var(--theme-on-brand); --muted: var(--theme-on-brand); --faint: var(--theme-on-brand); --hairline: color-mix(in srgb, var(--theme-on-brand) 20%, transparent); }
html body.event #top::after { background: var(--theme-brand); -webkit-backdrop-filter: none; backdrop-filter: none; }
html body.event #top .actions { --fg: var(--theme-text); --muted: var(--theme-muted); --faint: var(--theme-muted); --hairline: color-mix(in srgb, var(--theme-text) 12%, transparent); }
`;

function rgbOf(hex: string): Rgb {
  return { r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) };
}

function hexOf({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

// `share` of the way from one colour to the other, in sRGB like CSS color-mix.
export function mixColours(from: string, to: string, share: number): string {
  const a = rgbOf(from);
  const b = rgbOf(to);
  return hexOf({ r: a.r + (b.r - a.r) * share, g: a.g + (b.g - a.g) * share, b: a.b + (b.b - a.b) * share });
}

function luminance(hex: string): number {
  const linear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const { r, g, b } = rgbOf(hex);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

// The WCAG contrast ratio, from 1 to 21.
export function contrastRatio(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function isReadable(foreground: string, background: string): boolean {
  return contrastRatio(foreground, background) >= MIN_TEXT_CONTRAST;
}

// The smallest move toward black or white that makes the text readable. Pure black or white always reaches 4.58:1.
function readableColourNear(foreground: string, background: string): string {
  const shares = Array.from({ length: SUGGESTION_STEPS }, (_, index) => (index + 1) / SUGGESTION_STEPS);
  const candidates = shares.flatMap((share) => ["#000000", "#ffffff"].map((end) => mixColours(foreground, end, share)));
  return candidates.find((colour) => isReadable(colour, background)) ?? "#000000";
}

function lowContrast(mode: string, pair: string, foreground: string, background: string, suggestion: string | null): string {
  const ratio = Math.floor(contrastRatio(foreground, background) * 100) / 100;
  const tryInstead = suggestion ? ` ${suggestion} would pass.` : "";
  return `colours.${mode}: ${pair} has a contrast of ${ratio}:1, under ${MIN_TEXT_CONTRAST}:1.${tryInstead}`;
}

function contrastErrors(mode: string, palette: Palette): string[] {
  const { background, brand, onBrand } = palette;
  const errors: string[] = [];
  for (const role of ["text", "mutedText"] as const) {
    const colour = palette[role];
    if (!isReadable(colour, background)) {
      errors.push(lowContrast(mode, `${role} ${colour} on background ${background}`, colour, background, readableColourNear(colour, background)));
      continue;
    }
    for (const surface of SURFACES) {
      const fill = mixColours(background, palette.text, surface.towardText);
      if (isReadable(colour, fill)) continue;
      const pair = `${role} ${colour} on ${surface.name} ${fill} (background moved ${surface.towardText * 100}% toward text)`;
      errors.push(lowContrast(mode, pair, colour, fill, null));
      break;
    }
  }
  if (!isReadable(onBrand, brand)) errors.push(lowContrast(mode, `onBrand ${onBrand} on brand ${brand}`, onBrand, brand, readableColourNear(onBrand, brand)));
  for (const { name, colour } of FIXED_TEXT[mode] ?? []) {
    if (!isReadable(colour, background)) errors.push(lowContrast(mode, `${name} ${colour} on background ${background}`, colour, background, null));
  }
  return errors;
}

function fieldsOf(value: unknown): Map<string, unknown> | null {
  const isObject = typeof value === "object" && value !== null && !Array.isArray(value);
  return isObject ? new Map(Object.entries(value)) : null;
}

function unknownFields(prefix: string, fields: Map<string, unknown>, known: string[]): string[] {
  return [...fields.keys()].filter((key) => !known.includes(key)).map((key) => `${prefix}${key}: not part of a theme. Use ${known.join(", ")}.`);
}

function parseAppName(value: unknown, errors: string[]): string | null {
  const name = typeof value === "string" ? value.trim() : "";
  const isValid = name !== "" && name.length <= APP_NAME_MAX && !CONTROL_CHARACTER.test(name);
  if (isValid) return name;
  errors.push(`appName: give the app's name as text of 1 to ${APP_NAME_MAX} characters.`);
  return null;
}

function parseChoice<T extends string>(field: string, value: unknown, options: T[], errors: string[]): T | null {
  const choice = options.find((option) => option === value);
  if (choice) return choice;
  errors.push(`${field}: use one of ${options.map((option) => `"${option}"`).join(", ")}.`);
  return null;
}

// The logo's or icon's file name in R2, or null for none.
function parseFileName(field: "logo" | "icon" | "preview",pattern: RegExp, endings: string, value: unknown, errors: string[]): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "string" && pattern.test(value)) return value;
  errors.push(`${field}: give a file name like "${field}.png": lower-case letters, digits, - and _, ending in ${endings}.`);
  return null;
}

function parsePrivacyUrl(value: unknown, errors: string[]): string | null {
  if (value === undefined || value === null) return null;
  const url = typeof value === "string" && value.length <= PRIVACY_URL_MAX && URL.canParse(value) ? new URL(value) : null;
  const isPlainHttps = url !== null && url.protocol === "https:" && url.username === "" && url.password === "";
  if (isPlainHttps) return url.href;
  errors.push(`privacyUrl: give the company's privacy policy as an https:// address of at most ${PRIVACY_URL_MAX} characters.`);
  return null;
}

function parsePalette(mode: string, value: unknown, errors: string[]): Palette | null {
  const fields = fieldsOf(value);
  if (!fields) {
    errors.push(`colours.${mode}: give the ${ROLES.join(", ")} colours.`);
    return null;
  }
  errors.push(...unknownFields(`colours.${mode}.`, fields, ROLES));
  const colour = (role: string): string | null => {
    const given = fields.get(role);
    if (typeof given === "string" && COLOUR_PATTERN.test(given)) return given.toLowerCase();
    errors.push(`colours.${mode}.${role}: give a colour like "#1f4fd8".`);
    return null;
  };
  const background = colour("background");
  const text = colour("text");
  const mutedText = colour("mutedText");
  const brand = colour("brand");
  const onBrand = colour("onBrand");
  if (background === null || text === null || mutedText === null || brand === null || onBrand === null) return null;
  const palette = { background, text, mutedText, brand, onBrand };
  errors.push(...contrastErrors(mode, palette));
  return palette;
}

function parseColours(value: unknown, errors: string[]): Theme["colours"] | null {
  const fields = fieldsOf(value);
  if (!fields) {
    errors.push("colours: give light and dark colours.");
    return null;
  }
  errors.push(...unknownFields("colours.", fields, MODES));
  const light = parsePalette("light", fields.get("light"), errors);
  const dark = parsePalette("dark", fields.get("dark"), errors);
  return light && dark ? { light, dark } : null;
}

// Every problem with a saved theme, each naming its field, or the theme itself.
export function parseTheme(value: unknown): ThemeParse {
  const fields = fieldsOf(value);
  if (!fields) return { ok: false, errors: [`The theme must be an object with ${THEME_FIELDS.join(", ")}.`] };
  const errors = unknownFields("", fields, THEME_FIELDS);
  const appName = parseAppName(fields.get("appName"), errors);
  const colours = parseColours(fields.get("colours"), errors);
  const corners = parseChoice("corners", fields.get("corners"), CORNERS, errors);
  const header = parseChoice("header", fields.get("header"), HEADER_STYLES, errors);
  const logo = parseFileName("logo", LOGO_PATTERN, ".png, .jpg, .jpeg, .webp or .gif", fields.get("logo"), errors);
  const icon = parseFileName("icon", ICON_PATTERN, ".png", fields.get("icon"), errors);
  const preview = parseFileName("preview", PREVIEW_PATTERN, ".png, .jpg or .jpeg", fields.get("preview"), errors);
  const privacyUrl = parsePrivacyUrl(fields.get("privacyUrl"), errors);
  if (errors.length > 0 || appName === null || colours === null || corners === null || header === null) return { ok: false, errors };
  return { ok: true, theme: { appName, colours, corners, header, logo, icon, preview, privacyUrl } };
}

export function parseThemeJson(json: string): ThemeParse {
  try {
    return parseTheme(JSON.parse(json));
  } catch (err) {
    return { ok: false, errors: [`The theme is not JSON: ${err instanceof Error ? err.message : String(err)}`] };
  }
}

function paletteCss({ background, text, mutedText, brand, onBrand }: Palette): string {
  const surfaces = SURFACES.map((surface) => `${surface.variable}: ${mixColours(background, text, surface.towardText)};`).join(" ");
  return [
    `--bg: ${background}; --fg: ${text}; --muted: ${mutedText}; --faint: ${mutedText}; --dim: ${mixColours(background, text, 0.4)}; --link: ${text};`,
    `${surfaces} --line: ${mixColours(background, text, 0.16)};`,
    `--hairline: color-mix(in srgb, ${text} 12%, transparent); --hairline-strong: color-mix(in srgb, ${text} 20%, transparent); --track: color-mix(in srgb, ${text} 12%, transparent);`,
    `--material: color-mix(in srgb, ${background} 92%, transparent); --toast-material: color-mix(in srgb, var(--surface-3) 92%, transparent);`,
    `--accent: ${brand}; --accent-fg: ${onBrand}; --wrapper-cobalt: ${brand}; --wrapper-cobalt-deep: ${brand};`,
    `--theme-brand: ${brand}; --theme-on-brand: ${onBrand}; --theme-text: ${text}; --theme-muted: ${mutedText};`,
  ].join(" ");
}

// The `html` prefix wins over the app's own :root and #viewer rules, whichever stylesheet comes first. The viewer always
// uses the dark colours.
export function themeCss(theme: Theme): string {
  const { light, dark } = theme.colours;
  const radii = RADII[theme.corners];
  const header = theme.header === "filled" ? FILLED_HEADER_CSS : "";
  return `html:root { color-scheme: dark; ${paletteCss(dark)} --radius-button: ${radii.button}; --radius-control: ${radii.control}; --radius-sheet: ${radii.sheet}; }
@media (prefers-color-scheme: light) { html:root { color-scheme: light; ${paletteCss(light)} } }
html #viewer { ${paletteCss(dark)} }
${header}`;
}

// The browser's bar colour in each mode: the header's colour, so the bar and the header meet without a seam.
export function themeBarColours(theme: Theme): { light: string; dark: string } {
  const { light, dark } = theme.colours;
  return theme.header === "filled" ? { light: light.brand, dark: dark.brand } : { light: light.background, dark: dark.background };
}

export function themeFileUrl(shareToken: string, file: string): string {
  return `/e/${shareToken}/theme/${file}`;
}

// Under the site's path, not an event's, so a phone saving it to the home screen never meets an event's gates.
export function themeIconUrl(siteId: number, theme: Theme | null): string | null {
  return theme?.icon ? `/site-icons/${siteId}/${theme.icon}` : null;
}

// Named by its hash, like the app's own stylesheet, so it can be kept for a year.
export function themeCssFile(theme: Theme): string {
  return `${hashText(themeCss(theme))}.css`;
}
