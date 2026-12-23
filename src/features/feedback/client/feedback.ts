import { whileBusy } from "../../../client/dom/busy";
import { find } from "../../../client/dom/find";
import { fromServer } from "../../../client/dom/server-html";
import { finishesSentence } from "./_crowd";
import { setUpCrowd, type Crowd } from "./dom/crowd";

const NOT_SENT = "That didn’t send. Your words are still here, so check your connection and try again.";
const FLASH_MS = 120;

const stage = find(document, "#listeners");
const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;

function showError(form: HTMLFormElement, message: string): void {
  const line = find(form, "#form-error");
  line.textContent = message;
  line.hidden = false;
}

function clearError(form: HTMLFormElement): void {
  find(form, "#form-error").hidden = true;
  for (const field of form.querySelectorAll("[aria-invalid]")) field.removeAttribute("aria-invalid");
}

function markInvalid(form: HTMLFormElement, name: string): void {
  const field = form.querySelector<HTMLElement>(`[name="${name}"]`);
  field?.setAttribute("aria-invalid", "true");
  field?.setAttribute("aria-describedby", "form-error");
  field?.focus();
}

function flash(): void {
  const light = document.createElement("div");
  light.className = "flash";
  document.body.append(light);
  void light.animate([{ opacity: 0.4 }, { opacity: 0 }], { duration: FLASH_MS }).finished.then(() => light.remove());
}

async function takeThePicture(crowd: Crowd, sent: Element): Promise<void> {
  const camera = find(sent, ".camera", SVGSVGElement);
  camera.classList.add("gathering");
  await crowd.becomeCamera(camera);
  camera.classList.replace("gathering", "lit");
  flash();
}

function showSent(sent: Element, old: HTMLElement, crowd: Crowd | null): void {
  old.replaceWith(sent);
  find(sent, "#sent-title").focus({ preventScroll: true });
  stage.scrollIntoView({ block: "start", behavior: isStill ? "auto" : "smooth" });
  if (crowd && !isStill) void takeThePicture(crowd, sent);
  if (crowd && isStill) find(stage, "#crowd", SVGSVGElement).replaceChildren();
  watchForm(sent.querySelector("form"), null);
}

async function send(form: HTMLFormElement, crowd: Crowd | null): Promise<void> {
  clearError(form);
  try {
    const response = await fetch(form.action, { method: "POST", body: new FormData(form) });
    const page = fromServer(await response.text());
    const sent = page.querySelector("#sent");
    if (response.ok && sent) {
      history.replaceState(null, "", response.url);
      return showSent(sent, form.closest<HTMLElement>("#sent") ?? form, crowd);
    }
    const reopened = page.querySelector("#note");
    if (reopened instanceof HTMLFormElement && form.id !== "note") {
      find(stage, "#sent").replaceWith(reopened);
      return startNote(reopened);
    }
    const isRefused = response.status === 400 || response.status === 429;
    const reason = page.querySelector("#form-error")?.textContent?.trim();
    showError(form, isRefused && reason ? reason : NOT_SENT);
    const invalidField = page.querySelector("[aria-invalid]")?.getAttribute("name");
    if (invalidField) markInvalid(form, invalidField);
  } catch {
    showError(form, NOT_SENT);
  }
}

function watchForm(form: HTMLFormElement | null, crowd: Crowd | null): void {
  if (!form) return;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void whileBusy(find(form, "button", HTMLButtonElement), () => send(form, crowd));
  });
}

function growWithText(field: HTMLTextAreaElement): void {
  if (CSS.supports("field-sizing", "content")) return;
  field.style.height = "auto";
  field.style.height = `${field.scrollHeight}px`;
}

function watchWriting(form: HTMLFormElement, crowd: Crowd): void {
  const field = find(form, "#message", HTMLTextAreaElement);
  let before = field.value;
  const listen = () => crowd.listen(field.value.trim().length, document.activeElement === field);
  field.addEventListener("focus", listen);
  field.addEventListener("blur", listen);
  field.addEventListener("input", () => {
    growWithText(field);
    listen();
    if (finishesSentence(before, field.value)) crowd.nod();
    before = field.value;
  });
  form.addEventListener("change", (event) => {
    if (event.target instanceof HTMLInputElement && event.target.dataset.example) field.placeholder = event.target.dataset.example;
  });
  growWithText(field);
  listen();
}

function startNote(form: HTMLFormElement): void {
  const crowd = setUpCrowd(stage, form, isStill);
  watchWriting(form, crowd);
  watchForm(form, crowd);
}

const note = document.querySelector<HTMLFormElement>("#note");
if (note) startNote(note);
else watchForm(stage.querySelector("form"), null);
