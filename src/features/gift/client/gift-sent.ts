import { readStored, writeStored } from "../../../client/_stored";
import { find } from "../../../client/dom/find";
import { openOnceSeen, wirePresent } from "../../../client/dom/present";
import { letterIntro } from "../gift-words";
import { GIFT_DRAFT, PAID_GIFT, parseDraft } from "./_gift-draft";

const present = find(document, ".giving .present");
const stored = readStored(() => sessionStorage, GIFT_DRAFT);
const draft = parseDraft(stored);
if (stored) writeStored(() => sessionStorage, PAID_GIFT, stored);
if (draft) {
  find(present, ".tag b").textContent = draft.name;
  find(present, ".letter-title").textContent = `${letterIntro(draft.name)} for up to ${draft.guests} guests`;
  find(present, ".letter-note").textContent = draft.note;
}
openOnceSeen(present, wirePresent(present));
