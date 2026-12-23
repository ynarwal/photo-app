export type Field = { form: string; name: string; kind: string; value: string; saved: string };

// The reveal time is shown by a script, from a hidden field that is compared instead.
const NEVER_IN_THE_PAGE = ["password", "datetime-local"];

export function matching(fields: Field[], field: Field): Field | undefined {
  return fields.find((one) => one.form === field.form && one.name === field.name);
}

// While a save is on its way, what was sent counts as saved, so only what was typed since is a draft.
export function isDraft(field: Field, sent: Field[]): boolean {
  const isEmptyFile = field.kind === "file" && field.value === "";
  if (field.kind === "hidden" || isEmptyFile) return false;
  return field.value !== (matching(sent, field)?.value ?? field.saved);
}

// For a save that got no answer: whether the page the server gives now shows what was sent.
export function hasReachedServer({ sent, before, now }: { sent: Field[]; before: Field[]; now: Field[] | null }): boolean {
  if (now === null) return true;
  const comparable = sent.filter((field) => !NEVER_IN_THE_PAGE.includes(field.kind));
  const shows = (page: Field[]) => comparable.every((field) => matching(page, field)?.saved === field.value);
  return shows(now) && !shows(before);
}
