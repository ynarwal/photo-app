import { closest, find } from "../../../../client/dom/find";

function showPasswordField(form: HTMLFormElement): void {
  const isOn = find(form, 'input[name="protect"]', HTMLInputElement).checked;
  const pw = find(form, ".pw");
  const field = find(pw, "input", HTMLInputElement);
  pw.hidden = !isOn;
  field.disabled = !isOn;
  field.required = isOn;
}

function onSwitch(e: Event): void {
  const input = e.target;
  if (!(input instanceof HTMLInputElement) || input.getAttribute("role") !== "switch" || !input.form) return;
  const needsPassword = input.form.classList.contains("protect") && input.checked;
  if (!needsPassword) return input.form.requestSubmit();
  showPasswordField(input.form);
  find(input.form, ".pw input").focus();
}

function updateNoteCount(note: HTMLTextAreaElement): void {
  const count = find(closest(note, "form"), ".char-count");
  count.textContent = `${note.value.length} / ${count.dataset.max}`;
  count.classList.toggle("near-limit", note.value.length >= Number(count.dataset.near));
}

// After the fields were filled in or reset by code, which fires no input or change event.
export function showFormState(form: HTMLFormElement): void {
  if (form.classList.contains("protect")) showPasswordField(form);
  if (form.classList.contains("welcome-form")) updateNoteCount(find(form, "textarea", HTMLTextAreaElement));
}

export function setUpSettingForms(root: HTMLElement): void {
  root.addEventListener("change", onSwitch);
  root.addEventListener("input", (e) => {
    if (e.target instanceof HTMLTextAreaElement && e.target.matches(".welcome-form textarea")) updateNoteCount(e.target);
  });
}

export function fillPickedColour(form: HTMLFormElement, submitter: HTMLElement | null): void {
  const picked = submitter?.dataset.wrapper;
  if (picked !== undefined) find(form, 'input[name="wrapper"]', HTMLInputElement).value = picked;
}
