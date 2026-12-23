import { whileBusy } from "../../../client/dom/busy";
import { byId, closest, find } from "../../../client/dom/find";
import { fromServer } from "../../../client/dom/server-html";
import { showToast } from "../../../client/dom/toast";
import { readStored, writeStored } from "../../../client/_stored";
import { isSeenAtOnce, leavesEvent, staysOpen } from "./_edit-event";
import { actionFrom } from "./_host-page";
import { setUpCoverPicker } from "./dom/cover-picker";
import { removeControls, showControls } from "./dom/edit-controls";
import { clearError, focusAgain, focusOpener, openSheets, sameControl, showError, showSheets } from "./dom/edit-sheets";
import { showSavedPage } from "./dom/saved-page";
import { sendForm } from "./dom/send-form";
import { fillPickedColour, setUpSettingForms } from "./dom/setting-forms";

const openButton = byId("edit-open", HTMLButtonElement);
const EVENT_PAGE = `/e/${openButton.dataset.token}`;
const EDIT_PARTS = `/host/events/${openButton.dataset.eventId}/edit`;
const STEP_BACK_WAIT_MS = 1000;
const SAVED_KEY = `event-edited-${openButton.dataset.token}`;

let container: HTMLElement | null = null;
let scrollBefore = 0;
let hasSaved = false;
let savesWaiting = 0;
let lastSave: Promise<void> = Promise.resolve();
let savedParts: Document | null = null;
let loadCovers = async (): Promise<void> => {};

const isEditing = () => document.body.classList.contains("editing");

async function fetchText(url: string): Promise<string | null> {
  const res = await fetch(url, { cache: "no-store" }).catch(() => null);
  if (!res?.ok || new URL(res.url).pathname !== url) return null;
  return res.text().catch(() => null);
}

function setUpNewSheet(sheet: HTMLDialogElement): void {
  if (sheet.id !== "cover-sheet") return;
  const form = () => find(sheet, ".cover-form", HTMLFormElement);
  const cover = () => find(form(), 'input[name="cover"]', HTMLInputElement);
  loadCovers = setUpCoverPicker(sheet, {
    currentCover: () => cover().value,
    choose: (id) => {
      cover().value = id;
      form().requestSubmit();
    },
  });
}

function makeContainer(served: ParentNode): HTMLElement {
  const made = document.createElement("div");
  made.id = "edit-event";
  made.append(...served.querySelectorAll("#edit-event > style"));
  document.body.append(made);
  setUpSettingForms(made);
  made.addEventListener("submit", onSubmit);
  made.addEventListener("click", (e) => {
    if (e.target instanceof Element) e.target.closest(".cancel")?.closest("dialog")?.close();
  });
  // After the page's own handler, which gives focus to the hidden + button.
  made.addEventListener("close", (e) => { if (e.target instanceof HTMLDialogElement) setTimeout(focusOpener, 0, e.target.id); }, { capture: true });
  return made;
}

function showParts(served: ParentNode): void {
  // Parsed without scripts running, the buttons for a browser without them would become real ones.
  for (const fallback of served.querySelectorAll("noscript")) fallback.remove();
  container ??= makeContainer(served);
  removeControls();
  showControls(served);
  showSheets(container, served, setUpNewSheet);
}

async function edit(): Promise<void> {
  const html = await fetchText(EDIT_PARTS);
  if (html === null) return showToast("Couldn’t open Edit event. Try again.");
  const served = fromServer(html);
  const scripts = [...served.querySelectorAll("script")].map((script) => script.getAttribute("src") ?? "");
  scrollBefore = scrollY;
  scrollTo(0, 0);
  document.body.classList.add("editing");
  showParts(served);
  byId("edit-done").focus();
  // Imported by address, so one the page already runs doesn't run twice.
  await Promise.all(scripts.map((src) => import(src))).catch(() => showToast("Some settings didn’t load. Reload the page and try again."));
}

function isUploading(): boolean {
  return window.onbeforeunload !== null;
}

// Closing a sheet steps back off its history entry, and a reload before that lands would be cancelled.
function sheetStepBack(): Promise<void> {
  if (!history.state?.sheet) return Promise.resolve();
  return new Promise((resolve) => {
    addEventListener("popstate", () => resolve(), { once: true });
    setTimeout(resolve, STEP_BACK_WAIT_MS);
  });
}

// The page's own script set up the header, note and likes as they were, so after a change the page starts again.
async function leave(): Promise<void> {
  await lastSave;
  if (hasSaved && !isUploading()) {
    await sheetStepBack();
    writeStored(() => sessionStorage, SAVED_KEY, String(scrollBefore));
    return location.reload();
  }
  removeControls();
  document.body.classList.remove("editing");
  scrollTo(0, scrollBefore);
  openButton.focus({ preventScroll: true });
  if (hasSaved) showToast("Saved. Reload the page once your photos are added, to see every change.");
}

async function showSaved(parts: Document): Promise<void> {
  const html = await fetchText(EVENT_PAGE);
  if (html !== null) showSavedPage(new DOMParser().parseFromString(html, "text/html"));
  showParts(parts);
}

type Save = { form: HTMLFormElement; submitter: HTMLButtonElement | null; action: string; sheet: HTMLDialogElement };

async function save({ form, submitter, action, sheet }: Save): Promise<void> {
  const control = sameControl(document.activeElement);
  const isInList = sheet.id === "edit-more-sheet";
  clearError(form);
  const sent = await sendForm(form, submitter);
  if (sent.isSaved) {
    hasSaved = true;
    savedParts = sent.page;
  }
  savesWaiting -= 1;
  // Each answer is the event as it was at that save, so only the last one of several is shown.
  if (savesWaiting === 0 && savedParts) {
    await showSaved(savedParts);
    savedParts = null;
  }
  if (!sent.isSaved) {
    if (isInList) showToast(sent.message);
    else showError(form, sent.message);
    return submitter ? submitter.focus({ preventScroll: true }) : focusAgain(sheet, control);
  }
  if (isInList || staysOpen(action)) focusAgain(sheet, control);
  else sheet.close();
  // Extending an event takes its sheet away, and no close event reaches here from a sheet that is gone.
  if (!sheet.isConnected) focusOpener(sheet.id);
  showToast(isSeenAtOnce(action) ? "Saved. Guests see it now." : "Saved");
}

function onSubmit(e: SubmitEvent): void {
  const form = e.target;
  if (!(form instanceof HTMLFormElement)) return;
  const submitter = e.submitter instanceof HTMLButtonElement ? e.submitter : null;
  const target = submitter?.hasAttribute("formaction") ? submitter : null;
  const action = target ? target.formAction : form.action;
  if (leavesEvent(action)) return;
  e.preventDefault();
  if (target) target.formAction = actionFrom(action, "edit");
  else form.action = actionFrom(action, "edit");
  fillPickedColour(form, submitter);
  savesWaiting += 1;
  const sheet = closest(form, "dialog", HTMLDialogElement);
  lastSave = lastSave.then(() => save({ form, submitter, action, sheet }));
}

openButton.addEventListener("click", () => void whileBusy(openButton, edit));

document.addEventListener("click", (e) => {
  if (!isEditing() || !(e.target instanceof Element)) return;
  if (e.target.closest("#edit-done")) return void leave();
  const sheetId = e.target.closest<HTMLElement>("[data-sheet]")?.dataset.sheet;
  if (sheetId === undefined) return;
  byId(sheetId, HTMLDialogElement).showModal();
  if (sheetId === "cover-sheet") void loadCovers();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && isEditing() && openSheets().length === 0) void leave();
});

const editedFrom = readStored(() => sessionStorage, SAVED_KEY);
if (editedFrom) {
  writeStored(() => sessionStorage, SAVED_KEY, "");
  scrollTo(0, Number(editedFrom));
  showToast("Done. Guests see your changes now.");
}
