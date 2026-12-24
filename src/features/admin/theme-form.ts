// The theme form's fields as a theme, read the same way by the page's live preview and by the save.
import type { SiteFileField } from "../../core/site-setup";
import { COLOUR_PATTERN, HEADER_SCRIM, RADII, paletteCss, parseTheme, type Corners, type Palette, type Theme, type ThemeParse } from "../../core/theme";

export type Mode = "light" | "dark";
export type ThemeFiles = Record<SiteFileField, string | null>;
export type ReadField = (name: string) => string;

export const MODES: readonly Mode[] = ["light", "dark"];

export const COLOUR_ROLES: readonly { role: keyof Palette; label: string }[] = [
  { role: "background", label: "Background" },
  { role: "text", label: "Text" },
  { role: "mutedText", label: "Quiet text" },
  { role: "brand", label: "Brand" },
  { role: "onBrand", label: "Text on brand" },
];

// A new company starts from the app's own colours, which pass every check.
export const STARTING_THEME: Theme = {
  appName: "",
  colours: {
    light: { background: "#f8f8f8", text: "#1b1b1b", mutedText: "#585858", brand: "#1b1b1b", onBrand: "#f8f8f8" },
    dark: { background: "#0f0f0f", text: "#e8e8e8", mutedText: "#b4b4b4", brand: "#e8e8e8", onBrand: "#0f0f0f" },
  },
  corners: "soft",
  header: "filled",
  logo: null,
  icon: null,
  preview: null,
  headingFont: null,
  bodyFont: null,
  headerImage: null,
  privacyUrl: null,
};

export function colourField(mode: Mode, role: keyof Palette): string {
  return `${mode}.${role}`;
}

function paletteFields(read: ReadField, mode: Mode): Palette {
  const colour = (role: keyof Palette) => read(colourField(mode, role)).trim();
  return { background: colour("background"), text: colour("text"), mutedText: colour("mutedText"), brand: colour("brand"), onBrand: colour("onBrand") };
}

// The header image is kept only by the header that shows it, so changing the header style never needs the image removed first.
export function themeFromForm(read: ReadField, files: ThemeFiles): ThemeParse {
  const header = read("header");
  const headerImage = header === "image" ? files.headerImage : null;
  const colours = { light: paletteFields(read, "light"), dark: paletteFields(read, "dark") };
  const privacyUrl = read("privacyUrl").trim() || null;
  return parseTheme({ appName: read("appName"), colours, corners: read("corners"), header, ...files, headerImage, privacyUrl });
}

// Null while a colour is half typed, so the preview keeps the last one that worked.
export function previewPalette(read: ReadField, mode: Mode): Palette | null {
  const palette = paletteFields(read, mode);
  const isComplete = Object.values(palette).every((colour) => COLOUR_PATTERN.test(colour));
  return isComplete ? palette : null;
}

export function previewCss(palette: Palette, corners: Corners): string {
  const { button, control, sheet } = RADII[corners];
  return `${paletteCss(palette)} --radius-button: ${button}; --radius-control: ${control}; --radius-sheet: ${sheet};`;
}

export function headerBackground(url: string): string {
  const scrim = `color-mix(in srgb, var(--theme-brand) ${HEADER_SCRIM * 100}%, transparent)`;
  return `linear-gradient(${scrim}, ${scrim}), url("${url}")`;
}

// A saved theme as the form's fields, for a form nobody has edited yet.
export function formOf(theme: Theme): ReadField {
  const fields = new Map([
    ["appName", theme.appName],
    ["corners", theme.corners],
    ["header", theme.header],
    ["privacyUrl", theme.privacyUrl ?? ""],
    ...MODES.flatMap((mode) => COLOUR_ROLES.map(({ role }): [string, string] => [colourField(mode, role), theme.colours[mode][role]])),
  ]);
  return (name) => fields.get(name) ?? "";
}

export function filesOf({ logo, icon, preview, headingFont, bodyFont, headerImage }: Theme): ThemeFiles {
  return { logo, icon, preview, headingFont, bodyFont, headerImage };
}
