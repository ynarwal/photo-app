// The checks a company's name, hostnames, members and theme files pass, shared by the admin pages and `scripts/site.ts`.
import type { Theme } from "./theme";

export type SiteUpload = { readonly bytes: Uint8Array; readonly sha256: string };

// A checked file's name in R2 under sites/<site id>/. It is made from the contents, since browsers keep these files for a year by name.
export type SiteFile = { readonly file: string; readonly contentType: string };

export type SiteFileField = keyof Pick<Theme, "logo" | "icon" | "preview" | "headingFont" | "bodyFont" | "headerImage">;

export const SITE_FILE_FIELDS: readonly SiteFileField[] = ["logo", "icon", "preview", "headingFont", "bodyFont", "headerImage"];

export const SITE_NAME_MAX = 80;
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
export const ICON_SIZE = 512;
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

export function parseSiteName(value: unknown, errors: string[]): string | null {
  const name = typeof value === "string" ? value.trim() : "";
  const isValid = name !== "" && name.length <= SITE_NAME_MAX && !CONTROL_CHARACTER.test(name);
  if (isValid) return name;
  errors.push(`name: give the company's name as text of 1 to ${SITE_NAME_MAX} characters.`);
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
  errors.push(`${field}: give a bare hostname like "photos.acme.com", without https://, a port, a path or a trailing dot.`);
  return null;
}

// Lower-cased, as sign-in stores emails.
export function parseMemberEmail(field: string, value: unknown, errors: string[]): string | null {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (EMAIL_PATTERN.test(email)) return email;
  errors.push(`${field}: give an email address like "ann@acme.com".`);
  return null;
}

function parseLogo(upload: SiteUpload, source: string, errors: string[]): SiteFile | null {
  const extension = source.split(".").pop()?.toLowerCase() ?? "";
  const type = LOGO_TYPES[extension];
  if (!type) {
    errors.push(`logo: ${source} must end in ${Object.keys(LOGO_TYPES).map((name) => `.${name}`).join(", ")}.`);
    return null;
  }
  if (!type.starts(upload.bytes)) errors.push(`logo: ${source} is not a ${extension.toUpperCase()} image.`);
  if (upload.bytes.length > LOGO_MAX_BYTES) errors.push(`logo: ${source} must be under ${LOGO_MAX_BYTES / 1024 / 1024} MB.`);
  if (upload.bytes.length === 0) errors.push(`logo: ${source} is empty.`);
  return { file: `logo-${upload.sha256.slice(0, 8)}.${extension}`, contentType: type.contentType };
}

function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  const isPng = startsWith(bytes, 0, PNG_SIGNATURE) && startsWith(bytes, 12, PNG_HEADER_CHUNK) && bytes.length >= 24;
  if (!isPng) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

// The icon is named by its contents like the logo. It must be a square PNG, which every phone and browser takes.
function parseIcon(upload: SiteUpload, source: string, errors: string[]): SiteFile | null {
  if (!source.toLowerCase().endsWith(".png")) {
    errors.push(`icon: ${source} must end in .png.`);
    return null;
  }
  const size = pngSize(upload.bytes);
  const isRightSize = size !== null && size.width === ICON_SIZE && size.height === ICON_SIZE;
  if (size === null) errors.push(`icon: ${source} is not a PNG image.`);
  else if (!isRightSize) errors.push(`icon: ${source} is ${size.width} by ${size.height} pixels. Make it ${ICON_SIZE} by ${ICON_SIZE}.`);
  if (upload.bytes.length > ICON_MAX_BYTES) errors.push(`icon: ${source} must be under ${ICON_MAX_BYTES / 1024 / 1024} MB.`);
  return { file: `icon-${upload.sha256.slice(0, 8)}.png`, contentType: "image/png" };
}

// Reads the size from the first frame header, walking the segments before it.
function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (!startsWith(bytes, 0, [0xff, 0xd8])) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;
  while (offset + 9 <= bytes.length && bytes[offset] === 0xff) {
    const marker = view.getUint8(offset + 1);
    const isFrameHeader = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrameHeader) return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) };
    offset += 2 + view.getUint16(offset + 2);
  }
  return null;
}

// The preview is named by its contents like the logo. Chat apps show it at this size, and skip a big file.
function parsePreview(upload: SiteUpload, source: string, errors: string[]): SiteFile | null {
  const extension = source.split(".").pop()?.toLowerCase() ?? "";
  const type = PREVIEW_TYPES[extension];
  if (!type) {
    errors.push(`preview: ${source} must end in .png, .jpg or .jpeg.`);
    return null;
  }
  const size = type.size(upload.bytes);
  const isRightSize = size !== null && size.width === PREVIEW_WIDTH && size.height === PREVIEW_HEIGHT;
  if (size === null) errors.push(`preview: ${source} is not a ${extension.toUpperCase()} image.`);
  else if (!isRightSize) errors.push(`preview: ${source} is ${size.width} by ${size.height} pixels. Make it ${PREVIEW_WIDTH} by ${PREVIEW_HEIGHT}.`);
  if (upload.bytes.length > PREVIEW_MAX_BYTES) errors.push(`preview: ${source} must be under ${PREVIEW_MAX_BYTES / 1024} KB, or chat apps leave it out. Try a JPEG.`);
  return { file: `preview-${upload.sha256.slice(0, 8)}.${extension}`, contentType: type.contentType };
}

// Any size works, since the header covers it; a wide photo suits it best.
function parseHeaderImage(upload: SiteUpload, source: string, errors: string[]): SiteFile | null {
  const extension = source.split(".").pop()?.toLowerCase() ?? "";
  const type = PREVIEW_TYPES[extension];
  if (!type) {
    errors.push(`headerImage: ${source} must end in .png, .jpg or .jpeg.`);
    return null;
  }
  if (type.size(upload.bytes) === null) errors.push(`headerImage: ${source} is not a ${extension.toUpperCase()} image.`);
  if (upload.bytes.length > HEADER_IMAGE_MAX_BYTES) errors.push(`headerImage: ${source} must be under ${HEADER_IMAGE_MAX_BYTES / 1024 / 1024} MB.`);
  return { file: `header-${upload.sha256.slice(0, 8)}.${extension}`, contentType: type.contentType };
}

// A font is named by its contents like the logo. Only woff2, which every browser the app supports reads.
function parseFont(upload: SiteUpload, field: "headingFont" | "bodyFont", source: string, errors: string[]): SiteFile | null {
  if (!source.toLowerCase().endsWith(".woff2")) {
    errors.push(`${field}: ${source} must end in .woff2.`);
    return null;
  }
  if (!startsWith(upload.bytes, 0, WOFF2_SIGNATURE)) errors.push(`${field}: ${source} is not a woff2 font.`);
  if (upload.bytes.length > FONT_MAX_BYTES) errors.push(`${field}: ${source} must be under ${FONT_MAX_BYTES / 1024 / 1024} MB.`);
  return { file: `font-${upload.sha256.slice(0, 8)}.woff2`, contentType: "font/woff2" };
}

// The errors name the field at fault. The file is good only when none were added.
export function parseSiteFile(field: SiteFileField, source: string, upload: SiteUpload, errors: string[]): SiteFile | null {
  switch (field) {
    case "logo":
      return parseLogo(upload, source, errors);
    case "icon":
      return parseIcon(upload, source, errors);
    case "preview":
      return parsePreview(upload, source, errors);
    case "headerImage":
      return parseHeaderImage(upload, source, errors);
    case "headingFont":
    case "bodyFont":
      return parseFont(upload, field, source, errors);
  }
}
