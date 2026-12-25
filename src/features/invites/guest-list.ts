import { EMAIL_PATTERN } from "../../core/email";

const EMAIL_MAX = 254;
const NAMES_SHOWN = 3;
const SHOWN_ENTRY_MAX = 40;
// One paste is sent as one batch of emails, and the host may send 100 an hour anyway.
export const PASTE_MAX = 100;

export type GuestList = { addresses: string[]; skipped: string[] };

export function isEmailAddress(entry: string): boolean {
  return entry.length <= EMAIL_MAX && EMAIL_PATTERN.test(entry);
}

// Contacts apps write `Ann Lee <ann@example.com>`, so an entry with angle brackets is the address inside them.
function entryWords(entry: string): string[] {
  const inside = /<([^<>]*)>/.exec(entry)?.[1];
  if (inside !== undefined) return [inside];
  return entry.split(/\s+/);
}

// Splits what the host typed or pasted on commas, semicolons, spaces and new lines.
export function parseGuestList(text: string): GuestList {
  const words = text
    .split(/[,;\n\r]+/)
    .flatMap(entryWords)
    .map((word) => word.trim().toLowerCase())
    .filter((word) => word !== "");
  const unique = [...new Set(words)];
  return { addresses: unique.filter(isEmailAddress), skipped: unique.filter((word) => !isEmailAddress(word)) };
}

function shorten(entry: string): string {
  return entry.length > SHOWN_ENTRY_MAX ? `${entry.slice(0, SHOWN_ENTRY_MAX - 1)}…` : entry;
}

export function listed(entries: string[]): string {
  const shown = entries.slice(0, NAMES_SHOWN).map(shorten).join(", ");
  const more = entries.length - NAMES_SHOWN;
  return more > 0 ? `${shown} and ${more} more` : shown;
}

export type PasteResult = { invited: number; alreadyInvited: string[]; skipped: string[]; listFull: string[]; notEmailed: string[] };

export function pasteMessage({ invited, alreadyInvited, skipped, listFull, notEmailed }: PasteResult): string {
  const sentences = [`Invited ${invited} ${invited === 1 ? "guest" : "guests"}.`];
  if (alreadyInvited.length) sentences.push(`Already invited: ${listed(alreadyInvited)}.`);
  if (skipped.length) sentences.push(`Skipped, not email addresses: ${listed(skipped)}.`);
  if (listFull.length) sentences.push(`The guest list is full, so these weren’t invited: ${listed(listFull)}.`);
  if (notEmailed.length) sentences.push(`Couldn’t email ${listed(notEmailed)} yet. Reload the page later and press Resend beside them.`);
  return sentences.join(" ");
}
