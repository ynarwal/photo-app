import { keepEventName, keptEventName } from "../../../client/dom/event-name-draft";
import { eventNameOnSign } from "./_create-event";

const field = document.querySelector<HTMLInputElement>("#event-name");
const sign = document.querySelector(".sign b");

if (!field || !sign) throw new Error("The create page has no name field or no sign");

function show(name: string): void {
  if (!field || !sign) return;
  const { text, isLong } = eventNameOnSign(name, Number(field.dataset.longAfter));
  sign.textContent = text;
  sign.classList.toggle("long", isLong);
}

field.value ||= keptEventName(field.maxLength);
show(field.value);
field.addEventListener("input", () => {
  keepEventName(field);
  show(field.value);
});
