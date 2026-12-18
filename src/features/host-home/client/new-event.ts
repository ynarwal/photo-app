import { fillEventName } from "../../../client/dom/event-name-draft";
import "./dom/today";

const form = document.querySelector<HTMLFormElement>("form.card");
if (form) fillEventName(form);
