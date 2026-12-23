import { ALBERT_FONT_STACK, ALUMNI_FONT_STACK } from "../fonts";
import { hashText } from "../pages/stylesheet";
import { HEADER_SCRIM, RADII, SURFACES, mixColours, type Palette, type Theme } from "./theme";

// The header takes the brand colour, and its text the on-brand colour. The bottom bar sits inside the header in the
// markup but over the page, so it keeps the page's text colours.
const FILLED_HEADER_CSS = `
html body.event #top { border-top-color: var(--theme-brand); --fg: var(--theme-on-brand); --muted: var(--theme-on-brand); --faint: var(--theme-on-brand); --hairline: color-mix(in srgb, var(--theme-on-brand) 20%, transparent); }
html body.event #top::after { background: var(--theme-brand); -webkit-backdrop-filter: none; backdrop-filter: none; }
html body.event #top .actions { --fg: var(--theme-text); --muted: var(--theme-muted); --faint: var(--theme-muted); --hairline: color-mix(in srgb, var(--theme-text) 12%, transparent); }
`;

const SCRIM = `color-mix(in srgb, var(--theme-brand) ${HEADER_SCRIM * 100}%, transparent)`;
const HEADING_FAMILY = "Company Heading";
const BODY_FAMILY = "Company Body";

function paletteCss({ background, text, mutedText, brand, onBrand }: Palette): string {
  const surfaces = SURFACES.map((surface) => `${surface.variable}: ${mixColours(background, text, surface.towardText)};`).join(" ");
  return [
    `--bg: ${background}; --fg: ${text}; --muted: ${mutedText}; --faint: ${mutedText}; --dim: ${mixColours(background, text, 0.4)}; --link: ${text};`,
    `${surfaces} --line: ${mixColours(background, text, 0.16)};`,
    `--hairline: color-mix(in srgb, ${text} 12%, transparent); --hairline-strong: color-mix(in srgb, ${text} 20%, transparent); --track: color-mix(in srgb, ${text} 12%, transparent);`,
    `--material: color-mix(in srgb, ${background} 92%, transparent); --toast-material: color-mix(in srgb, var(--surface-3) 92%, transparent);`,
    `--accent: ${brand}; --accent-fg: ${onBrand}; --wrapper-cobalt: ${brand};`,
    `--theme-brand: ${brand}; --theme-on-brand: ${onBrand}; --theme-text: ${text}; --theme-muted: ${mutedText};`,
  ].join(" ");
}

// Under the site's path like the icon, so the inline theme on a password screen loads them too.
function siteFileUrl(folder: "site-fonts" | "site-headers", siteId: number, file: string): string {
  return `/${folder}/${siteId}/${file}`;
}

// The image header is the filled one with the image under the brand colour, as the parser's contrast check assumes.
function headerImageCss(file: string, siteId: number): string {
  return `html body.event #top::after { background: linear-gradient(${SCRIM}, ${SCRIM}), url("${siteFileUrl("site-headers", siteId, file)}") center / cover no-repeat; }\n`;
}

function fontFace(family: string, url: string): string {
  return `@font-face { font-family: "${family}"; src: url("${url}") format("woff2"); font-weight: 100 900; font-style: normal; font-display: swap; }`;
}

// The theme's font faces, and the families its body text and headings use, falling back to the app's own.
export function themeFonts({ headingFont, bodyFont }: Theme, siteId: number): { faces: string; body: string; heading: string } {
  const bodyFace = bodyFont ? `${fontFace(BODY_FAMILY, siteFileUrl("site-fonts", siteId, bodyFont))}\n` : "";
  const headingFace = headingFont ? `${fontFace(HEADING_FAMILY, siteFileUrl("site-fonts", siteId, headingFont))}\n` : "";
  const body = bodyFont ? `"${BODY_FAMILY}", ${ALBERT_FONT_STACK}` : ALBERT_FONT_STACK;
  const heading = headingFont ? `"${HEADING_FAMILY}", ${ALUMNI_FONT_STACK}` : ALUMNI_FONT_STACK;
  return { faces: `${bodyFace}${headingFace}`, body, heading };
}

// The heading font takes the app's display font's place, and the event page's title, which is otherwise in the body font.
function fontCss(theme: Theme, siteId: number): string {
  const fonts = themeFonts(theme, siteId);
  const body = theme.bodyFont ? `html:root { --font: ${fonts.body}; }\n` : "";
  const heading = theme.headingFont ? `html:root { --font-display: ${fonts.heading}; }\nhtml body.event #top h1 { font-family: var(--font-display); }\n` : "";
  return `${fonts.faces}${body}${heading}`;
}

// The `html` prefix wins over the app's own :root and #viewer rules, whichever stylesheet comes first. The viewer always
// uses the dark colours.
export function themeCss(theme: Theme, siteId: number): string {
  const { light, dark } = theme.colours;
  const radii = RADII[theme.corners];
  const header = theme.header === "rule" ? "" : FILLED_HEADER_CSS;
  const headerImage = theme.headerImage ? headerImageCss(theme.headerImage, siteId) : "";
  return `html:root { color-scheme: dark; ${paletteCss(dark)} --radius-button: ${radii.button}; --radius-control: ${radii.control}; --radius-sheet: ${radii.sheet}; --brand-line: 4px solid var(--wrapper-cobalt); }
@media (prefers-color-scheme: light) { html:root { color-scheme: light; ${paletteCss(light)} } }
html #viewer { ${paletteCss(dark)} }
${header}${headerImage}${fontCss(theme, siteId)}`;
}

// The browser's bar colour in each mode: the header's colour, so the bar and the header meet without a seam.
export function themeBarColours(theme: Theme): { light: string; dark: string } {
  const { light, dark } = theme.colours;
  return theme.header === "rule" ? { light: light.background, dark: dark.background } : { light: light.brand, dark: dark.brand };
}

// Named by its hash, like the app's own stylesheet, so it can be kept for a year.
export function themeCssFile(theme: Theme, siteId: number): string {
  return `${hashText(themeCss(theme, siteId))}.css`;
}
