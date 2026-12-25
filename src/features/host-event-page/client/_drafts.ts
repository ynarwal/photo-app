import { CONFIRM_NAME_FIELD } from "../../../core/host-pages";

export type Field = { form: string; name: string; kind: string; value: string; saved: string };

// The reveal time is shown by a script, from a hidden field that is compared instead.
const NEVER_IN_THE_PAGE = ["password", "datetime-local"];

export function matching(fields: Field[], field: Field): Field | undefined {
  return fields.find((one) => one.form === field.form && one.name === field.name);
}

// While a save is on its way, what was sent counts as saved, so only what was typed since is a draft.
// The event's name typed to delete it is a question, not a change to keep.
export function isDraft(field: Field, sent: Field[]): boolean {
  const isAnswer = field.kind === "hidden" || field.name === CONFIRM_NAME_FIELD;
  if (isAnswer) return false;
  return field.value !== (matching(sent, field)?.value ?? field.saved);
}

export type StoredDraft = Pick<Field, "form" | "name" | "value">;

function isStoredDraft(entry: unknown): entry is StoredDraft {
  if (typeof entry !== "object" || entry === null) return false;
  return "form" in entry && typeof entry.form === "string" && "name" in entry && typeof entry.name === "string" && "value" in entry && typeof entry.value === "string";
}

export function parseDrafts(stored: string | null): StoredDraft[] {
  const entries: unknown = JSON.parse(stored || "[]");
  return Array.isArray(entries) ? entries.filter(isStoredDraft) : [];
}

// A password is never written down.
export function draftsToStore(drafts: Field[]): string {
  const kept = drafts.filter((field) => field.kind !== "password");
  return JSON.stringify(kept.map(({ form, name, value }) => ({ form, name, value })));
}

// For a save that got no answer: whether the page the server gives now shows what was sent.
export function hasReachedServer({ sent, before, now }: { sent: Field[]; before: Field[]; now: Field[] | null }): boolean {
  if (now === null) return true;
  const comparable = sent.filter((field) => !NEVER_IN_THE_PAGE.includes(field.kind));
  const shows = (page: Field[]) => comparable.every((field) => matching(page, field)?.saved === field.value);
  return shows(now) && !shows(before);
}
