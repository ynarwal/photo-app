import { writeStored } from "../../../client/_stored";
import { find } from "../../../client/dom/find";
import { wirePresent } from "../../../client/dom/present";
import { letterIntro, NO_NAME, tidyName } from "../gift-words";
import { draftText, GIFT_DRAFT } from "./_gift-draft";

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

form.addEventListener("input", fillPresent);
note.addEventListener("focus", () => showPresent(true));
form.addEventListener("submit", () => {
  const guests = form.querySelector<HTMLInputElement>('[name="tier"]:checked')?.dataset.guests ?? "";
  writeStored(() => sessionStorage, GIFT_DRAFT, draftText({ name: tidyName(name.value), note: note.value.trim(), guests }));
});
// The browser puts back what was typed when someone returns from Stripe with the back button.
addEventListener("pageshow", fillPresent);
fillPresent();
