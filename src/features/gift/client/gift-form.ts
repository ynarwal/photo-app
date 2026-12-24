import { readStored, writeStored } from "../../../client/_stored";
import { find } from "../../../client/dom/find";
import { wirePresent } from "../../../client/dom/present";
import { letterIntro, NO_NAME, tidyName } from "../gift-words";
import { draftText, GIFT_DRAFT, PAID_GIFT, unpaidDraft } from "./_gift-draft";

const giving = find(document, ".giving");
const form = find(giving, "form", HTMLFormElement);
const name = find(form, '[name="from_name"]', HTMLInputElement);
const note = find(form, '[name="note"]', HTMLTextAreaElement);
const showPresent = wirePresent(find(giving, ".present"));

function fillPresent(): void {
  const typed = tidyName(name.value);
  find(giving, ".tag b").textContent = typed || NO_NAME;
  find(giving, ".letter-who").textContent = letterIntro(typed);
  find(giving, ".letter-note").textContent = note.value.trim();
}

// After Stripe's own way back, or when its page couldn't open, the server draws the form empty. The email is never kept.
function putBackDraft(): void {
  if (name.value !== "" || note.value !== "") return;
  const draft = unpaidDraft(readStored(() => sessionStorage, GIFT_DRAFT), readStored(() => sessionStorage, PAID_GIFT));
  if (!draft) return;
  name.value = draft.name;
  note.value = draft.note;
  const size = form.querySelector<HTMLInputElement>(`[name="tier"][data-guests="${draft.guests}"]`);
  if (size) size.checked = true;
}

form.addEventListener("input", fillPresent);
note.addEventListener("focus", () => showPresent(true));
form.addEventListener("submit", () => {
  const guests = form.querySelector<HTMLInputElement>('[name="tier"]:checked')?.dataset.guests ?? "";
  writeStored(() => sessionStorage, GIFT_DRAFT, draftText({ name: tidyName(name.value), note: note.value.trim(), guests }));
  writeStored(() => sessionStorage, PAID_GIFT, "");
});
// The browser puts back what was typed when someone returns from Stripe with the back button.
addEventListener("pageshow", fillPresent);
putBackDraft();
fillPresent();
