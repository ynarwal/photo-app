import { parseDraft, parseEventName, type EventNameDraft } from "../_event-name-draft";

const STORAGE_KEY = "event-name-draft";

function store(draft: EventNameDraft | null): void {
  try {
    if (draft) localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

function stored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function keepEventName(field: HTMLInputElement): void {
  const name = parseEventName(field.value, field.maxLength);
  store(name === null ? null : { name, savedAt: Date.now(), wasOffered: false });
}

export function keptEventName(maxLength: number): string {
  return parseDraft(stored(), maxLength, Date.now())?.name ?? "";
}

export function fillEventName(form: HTMLFormElement): "new" | "offered" | "none" {
  const field = form.querySelector<HTMLInputElement>('input[name="name"]');
  const draft = field && parseDraft(stored(), field.maxLength, Date.now());
  if (!field || !draft || field.value !== "") return "none";
  field.value = draft.name;
  form.addEventListener("submit", () => store(null));
  store({ ...draft, wasOffered: true });
  return draft.wasOffered ? "offered" : "new";
}
