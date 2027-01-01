import { fillEventName } from "../../../client/dom/event-name-draft";
import { limitEndDates } from "../../../client/dom/end-date-range";

const form = document.querySelector<HTMLFormElement>("form.card");
if (form) fillEventName(form);
limitEndDates();
