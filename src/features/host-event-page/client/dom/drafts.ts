import { isBackVisit } from "../../../../client/_history-visit";
import { readStored, writeStored } from "../../../../client/_stored";
import { historyVisit } from "../../../../client/dom/history-visit";
import { draftsToStore, isDraft, matching, parseDrafts, type Field } from "../_drafts";
import { showFormState } from "./setting-forms";

type Control = HTMLInputElement | HTMLTextAreaElement;
type Filled = { form: HTMLFormElement; control: Control; field: Field };

const sentFields = new WeakMap<HTMLFormElement, Field[]>();

export function formKey(form: HTMLFormElement): string {
  return new URL(form.getAttribute("action") ?? "", location.href).pathname;
}

function isTicked(control: Control): control is HTMLInputElement {
  return control.type === "checkbox" || control.type === "radio";
}

function fieldOf(form: HTMLFormElement, control: Control): Field {
  const onOff = (isOn: boolean) => (isOn ? "on" : "off");
  const values = isTicked(control) ? { value: onOff(control.checked), saved: onOff(control.defaultChecked) } : { value: control.value, saved: control.defaultValue };
  const name = control.type === "radio" ? `${control.name}=${control.value}` : control.name;
  return { form: formKey(form), name, kind: control.type, ...values };
}

function filledIn(form: HTMLFormElement): Filled[] {
  return [...form.querySelectorAll<Control>("input, textarea")].map((control) => ({ form, control, field: fieldOf(form, control) }));
}

export function fieldsOf(form: HTMLFormElement): Field[] {
  return filledIn(form).map(({ field }) => field);
}

function draftsIn(root: ParentNode): Filled[] {
  const forms = [...root.querySelectorAll("form")];
  return forms.flatMap((form) => filledIn(form).filter(({ field }) => isDraft(field, sentFields.get(form) ?? [])));
}

function fill(control: Control, value: string): void {
  if (isTicked(control)) control.checked = value === "on";
  else control.value = value;
}

export function markSent(form: HTMLFormElement): void {
  sentFields.set(form, fieldsOf(form));
}

export function markNotSaved(form: HTMLFormElement): void {
  sentFields.delete(form);
}

export function hasDrafts(root: ParentNode): boolean {
  return draftsIn(root).length > 0;
}

function discard(form: HTMLFormElement): void {
  form.reset();
  for (const { control, field } of filledIn(form)) {
    const sent = matching(sentFields.get(form) ?? [], field);
    if (sent) fill(control, sent.value);
  }
  showFormState(form);
}

export function mayDiscard(root: ParentNode): boolean {
  const drafts = draftsIn(root);
  if (drafts.length === 0) return true;
  if (!confirm("Discard changes?")) return false;
  for (const form of new Set(drafts.map((draft) => draft.form))) discard(form);
  return true;
}

export function askBeforeDiscarding(root: HTMLElement): void {
  root.addEventListener("beforeclose", (e) => {
    if (e.target instanceof HTMLDialogElement && !mayDiscard(e.target)) e.preventDefault();
  });
}

// Firefox forgets what was typed on a page it was told not to store.
export function keepDraftsForBack(root: ParentNode): void {
  const key = `drafts-${location.pathname}`;
  const stored = isBackVisit(historyVisit()) ? parseDrafts(readStored(() => sessionStorage, key)) : [];
  const fields = [...root.querySelectorAll("form")].flatMap(filledIn);
  for (const { form, name, value } of stored) {
    const typed = fields.find(({ field }) => field.form === form && field.name === name);
    if (!typed) continue;
    fill(typed.control, value);
    showFormState(typed.form);
  }
  addEventListener("pagehide", () => writeStored(() => sessionStorage, key, draftsToStore(draftsIn(root).map(({ field }) => field))));
}

// Redraws the element without losing what the host typed in it, or their place in it.
export function keepDrafts(root: ParentNode, redraw: () => void): void {
  const drafts = draftsIn(root);
  const typing = [...root.querySelectorAll("form")].flatMap(filledIn).find(({ control }) => control === document.activeElement);
  const start = typing?.control.selectionStart ?? null;
  const end = typing?.control.selectionEnd ?? null;
  redraw();
  const redrawn = [...root.querySelectorAll("form")].flatMap(filledIn);
  const sameAs = (old: Filled) => redrawn.find(({ field }) => matching([field], old.field));
  for (const draft of drafts) {
    const now = sameAs(draft);
    if (!now) continue;
    fill(now.control, draft.field.value);
    showFormState(now.form);
  }
  const control = typing && sameAs(typing)?.control;
  if (!control) return;
  control.focus({ preventScroll: true });
  if (start !== null) control.setSelectionRange(start, end);
}
