import { SITE_FILE_FIELDS, parseSiteFile, type SiteFileField } from "../../../core/site-setup";
import type { ThemeFiles } from "../theme-form";

// What the person has done to one file field since the page opened. `url` shows a new image before it is uploaded.
export type FileChange = { kind: "removed" } | { kind: "chosen"; file: string; url: string } | { kind: "refused"; errors: string[] };
export type FileChanges = ReadonlyMap<SiteFileField, FileChange>;

// The server names the file by its contents. Until then any name of the right form will do for the checks.
const UNSAVED_HASH = "0".repeat(8);

export function checkFile(field: SiteFileField, name: string, bytes: Uint8Array, url: string): FileChange {
  const errors: string[] = [];
  const parsed = parseSiteFile(field, name, { bytes, sha256: UNSAVED_HASH }, errors);
  return parsed && errors.length === 0 ? { kind: "chosen", file: parsed.file, url } : { kind: "refused", errors };
}

export function filesAfter(live: ThemeFiles, changes: FileChanges): ThemeFiles {
  const files = { ...live };
  for (const field of SITE_FILE_FIELDS) {
    const change = changes.get(field);
    if (change?.kind === "removed") files[field] = null;
    if (change?.kind === "chosen") files[field] = change.file;
  }
  return files;
}

export function fileErrors(changes: FileChanges): string[] {
  return [...changes.values()].flatMap((change) => (change.kind === "refused" ? change.errors : []));
}

// Where the page loads a field's file from, or null when the look has none. A refused file leaves the saved one showing.
export function shownUrl(field: SiteFileField, live: ThemeFiles, changes: FileChanges, base: string): string | null {
  const change = changes.get(field);
  if (change?.kind === "removed") return null;
  if (change?.kind === "chosen") return change.url;
  const file = live[field];
  return file === null ? null : `${base}${file}`;
}
