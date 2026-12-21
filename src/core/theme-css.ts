import { ALBERT_FONT_STACK, ALUMNI_FONT_STACK } from "../fonts";
import { hashText } from "../pages/stylesheet";
import { RADII, SURFACES, mixColours, themeFontUrl, type Palette, type Theme } from "./theme";

// The header takes the brand colour, and its text the on-brand colour. The bottom bar sits inside the header in the
// markup but over the page, so it keeps the page's text colours.
const FILLED_HEADER_CSS = `
html body.event #top { border-top-color: var(--theme-brand); --fg: var(--theme-on-brand); --muted: var(--theme-on-brand); --faint: var(--theme-on-brand); --hairline: color-mix(in srgb, var(--theme-on-brand) 20%, transparent); }
html body.event #top::after { background: var(--theme-brand); -webkit-backdrop-filter: none; backdrop-filter: none; }
html body.event #top .actions { --fg: var(--theme-text); --muted: var(--theme-muted); --faint: var(--theme-muted); --hairline: color-mix(in srgb, var(--theme-text) 12%, transparent); }
`;

const HEADING_FAMILY = "Company Heading";
const BODY_FAMILY = "Company Body";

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

function fontFace(family: string, url: string): string {
  return `@font-face { font-family: "${family}"; src: url("${url}") format("woff2"); font-weight: 100 900; font-style: normal; font-display: swap; }`;
}

// The heading font takes the app's display font's place, and the event page's title, which is otherwise in the body font.
function fontCss(theme: Theme, siteId: number): string {
  const { headingFont, bodyFont } = theme;
  const body = bodyFont ? `${fontFace(BODY_FAMILY, themeFontUrl(siteId, bodyFont))}\nhtml:root { --font: "${BODY_FAMILY}", ${ALBERT_FONT_STACK}; }\n` : "";
  const heading = headingFont
    ? `${fontFace(HEADING_FAMILY, themeFontUrl(siteId, headingFont))}\nhtml:root { --font-display: "${HEADING_FAMILY}", ${ALUMNI_FONT_STACK}; }\nhtml body.event #top h1 { font-family: var(--font-display); }\n`
    : "";
  return `${body}${heading}`;
}

// The `html` prefix wins over the app's own :root and #viewer rules, whichever stylesheet comes first. The viewer always
// uses the dark colours.
export function themeCss(theme: Theme, siteId: number): string {
  const { light, dark } = theme.colours;
  const radii = RADII[theme.corners];
  const header = theme.header === "filled" ? FILLED_HEADER_CSS : "";
  return `html:root { color-scheme: dark; ${paletteCss(dark)} --radius-button: ${radii.button}; --radius-control: ${radii.control}; --radius-sheet: ${radii.sheet}; }
@media (prefers-color-scheme: light) { html:root { color-scheme: light; ${paletteCss(light)} } }
html #viewer { ${paletteCss(dark)} }
${header}${fontCss(theme, siteId)}`;
}

// The browser's bar colour in each mode: the header's colour, so the bar and the header meet without a seam.
export function themeBarColours(theme: Theme): { light: string; dark: string } {
  const { light, dark } = theme.colours;
  return theme.header === "filled" ? { light: light.brand, dark: dark.brand } : { light: light.background, dark: dark.background };
}

// Named by its hash, like the app's own stylesheet, so it can be kept for a year.
export function themeCssFile(theme: Theme, siteId: number): string {
  return `${hashText(themeCss(theme, siteId))}.css`;
}
