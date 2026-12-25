import { refocusAfterBusy, whileBusy } from "../../../client/dom/busy";
import { byId, closest, find } from "../../../client/dom/find";
import { fromServer } from "../../../client/dom/server-html";
import { hideToast, showError as showErrorToast, showNotice, showToast } from "../../../client/dom/toast";
import { readStored, writeStored } from "../../../client/_stored";
import { hasReachedServer, type Field } from "./_drafts";
import { afterDone, afterSave, failuresLast, isSeenAtOnce, leavesEvent, staysOpen } from "./_edit-event";
import { actionFrom } from "./_host-page";
import { saveQueue } from "./_save-queue";
import { setUpCoverPicker } from "./dom/cover-picker";
import { askBeforeDiscarding, fieldsOf, hasDrafts, mayDiscard } from "./dom/drafts";
import { removeControls, showControls } from "./dom/edit-controls";
import { clearError, focusAgain, focusOpener, formLike, keepOpenerFocused, openSheets, sameControl, servedFields, showError, showSheets } from "./dom/edit-sheets";
import { redrawn } from "./dom/keep-place";
import { showSavedPage } from "./dom/saved-page";
import { giveUpAfter, holdForm, type HeldForm, type SentForm } from "./dom/send-form";
import { setUpSettingForms } from "./dom/setting-forms";
import { askForEventName } from "./dom/delete-confirm";

const openButton = byId("edit-open", HTMLButtonElement);
const EVENT_PAGE = `/e/${openButton.dataset.token}`;
const EDIT_PARTS = `/host/events/${openButton.dataset.eventId}/edit`;
const STEP_BACK_WAIT_MS = 1000;
const SAVE_TIMEOUT_MS = 30_000;
const PAGE_TIMEOUT_MS = 10_000;
const LIST = "edit-more-sheet";
const CANT_OPEN = "Couldn’t open Edit event. Try again.";
const SAVED_KEY = `event-edited-${openButton.dataset.token}`;

let container: HTMLElement | null = null;
let scrollBefore = 0;
let hasSaved = false;
let isLeaving = false;
let failedSaves = 0;
let pageRefreshes = 0;
let finished: { save: Save; answer: SentForm }[] = [];
let savedParts: ParentNode | null = null;
let shownParts: ParentNode | null = null;
let loadCovers = async (): Promise<void> => {};

const saves = saveQueue(onBroken);

const isEditing = () => document.body.classList.contains("editing");

async function fetchText(url: string): Promise<string | null> {
  const res = await fetch(url, { cache: "no-store", signal: giveUpAfter(PAGE_TIMEOUT_MS) }).catch(() => null);
  if (!res?.ok || new URL(res.url).pathname !== url) return null;
  return res.text().catch(() => null);
}

function setUpNewSheet(sheet: HTMLDialogElement): void {
  if (sheet.id !== "cover-sheet") return;
  const form = () => find(sheet, ".cover-form", HTMLFormElement);
  loadCovers = setUpCoverPicker(sheet, {
    coverField: () => find(form(), 'input[name="cover"]', HTMLInputElement),
    save: () => form().requestSubmit(),
  });
}

function makeContainer(served: ParentNode): HTMLElement {
  const made = document.createElement("div");
  made.id = "edit-event";
  made.append(...served.querySelectorAll("#edit-event > style"));
  document.body.append(made);
  setUpSettingForms(made);
  made.addEventListener("submit", onSubmit);
  askBeforeDiscarding(made);
  askForEventName(made);
  // After the page's own handler, which gives focus to the hidden + button.
  made.addEventListener("close", (e) => { if (e.target instanceof HTMLDialogElement) setTimeout(focusOpener, 0, e.target.id); }, { capture: true });
  return made;
}

function showParts(served: ParentNode, justSaved = new Set<string>()): void {
  // Parsed without scripts running, the buttons for a browser without them would become real ones.
  for (const fallback of served.querySelectorAll("noscript")) fallback.remove();
  container ??= makeContainer(served);
  shownParts = served;
  keepOpenerFocused(() => showControls(served));
  showSheets(container, served, justSaved, setUpNewSheet);
}

async function edit(): Promise<void> {
  const html = await fetchText(EDIT_PARTS);
  if (html === null) return showErrorToast(CANT_OPEN);
  hideToast(CANT_OPEN);
  const served = fromServer(html);
  const scripts = [...served.querySelectorAll("script")].map((script) => script.getAttribute("src") ?? "");
  scrollBefore = scrollY;
  scrollTo(0, 0);
  document.body.classList.add("editing");
  showParts(served);
  byId("edit-done").focus();
  // Imported by address, so one the page already runs doesn't run twice.
  await Promise.all(scripts.map((src) => import(src))).catch(() => showErrorToast("Some settings didn’t load. Reload the page and try again."));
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

function closeEditor(): void {
  removeControls();
  document.body.classList.remove("editing");
  scrollTo(0, scrollBefore);
  openButton.focus({ preventScroll: true });
  if (hasSaved) showToast("Saved. Reload the page once your photos are added, to see every change.");
}

// The page's own script set up the header, note and likes as they were, so after a change the page starts again.
async function leave(): Promise<void> {
  if (isLeaving) return;
  isLeaving = true;
  const done = byId("edit-done", HTMLButtonElement);
  const failedBefore = failedSaves;
  await whileBusy(done, saves.whenEmpty);
  const next = afterDone({ hasFailed: failedSaves > failedBefore, hasOpenSheet: openSheets().length > 0, hasSaved, isUploading: isUploading() });
  const canLeave = next !== "stay" && mayDiscard(byId("edit-event"));
  if (canLeave && next === "reload") {
    await sheetStepBack();
    writeStored(() => sessionStorage, SAVED_KEY, String(scrollBefore));
    return location.reload();
  }
  isLeaving = false;
  if (canLeave) return closeEditor();
  if (openSheets().length === 0) refocusAfterBusy(done);
}

// The header, strips and note are drawn by the event page, so they follow once it has loaded again.
async function refreshPage(): Promise<void> {
  pageRefreshes += 1;
  const refresh = pageRefreshes;
  const html = await fetchText(EVENT_PAGE);
  if (html === null || refresh !== pageRefreshes) return;
  keepOpenerFocused(() => {
    showSavedPage(new DOMParser().parseFromString(html, "text/html"));
    if (isEditing() && shownParts) showControls(shownParts);
  });
}

type Save = { form: HTMLFormElement; submitter: HTMLButtonElement | null; action: string; sheet: HTMLDialogElement; control: string | null; fields: Field[]; held: HeldForm };

function isInServer({ form, sheet, fields }: Save, fresh: ParentNode): boolean {
  const freshSheet = fresh.querySelector(`#${sheet.id}`);
  const now = freshSheet && formLike(form, freshSheet);
  return hasReachedServer({ sent: fields, before: servedFields(sheet.id, form), now: now && fieldsOf(now) });
}

function onSaved({ form, submitter, action, sheet, control }: Save, said: string | undefined): void {
  const next = afterSave({ isSaved: true, isSheetOpen: sheet.open, isInList: sheet.id === LIST, staysOpen: staysOpen(action), hasDrafts: hasDrafts(sheet) });
  if (next === "close-sheet") sheet.close();
  else if (sheet.open) focusAgain(sheet, control, form.dataset.item && submitter ? redrawn(submitter) : null);
  // Extending an event takes its sheet away, and no close event reaches here from a sheet that is gone.
  if (!sheet.isConnected) focusOpener(sheet.id);
  if (said) showNotice(said);
  else showToast(isSeenAtOnce(action) ? "Saved. Guests see it now." : "Saved");
}

function onFailed({ form, submitter, action, sheet, control }: Save, message: string): void {
  failedSaves += 1;
  const next = afterSave({ isSaved: false, isSheetOpen: sheet.open, isInList: sheet.id === LIST, staysOpen: staysOpen(action), hasDrafts: true });
  const shown = form.isConnected ? form : formLike(form, sheet);
  if (next === "say-in-sheet" && shown) showError(shown, message);
  else showErrorToast(message);
  if (sheet.open) focusAgain(sheet, control, submitter?.isConnected ? submitter : null);
}

function showResults(fresh: ParentNode | null): void {
  const results = finished.map(({ save, answer }) => ({
    save,
    message: answer.isSaved || (fresh && !answer.hasAnswer && isInServer(save, fresh)) ? null : answer.message,
    said: answer.isSaved ? answer.said : undefined,
  }));
  const parts = fresh ?? savedParts;
  finished = [];
  savedParts = null;
  for (const { save, message } of results) save.held.release(message === null);
  const saved = results.filter(({ message }) => message === null);
  if (saved.length > 0) hasSaved = true;
  if (parts) showParts(parts, new Set(saved.map(({ save }) => save.sheet.id)));
  for (const { save, message, said } of failuresLast(results)) {
    if (message === null) onSaved(save, said);
    else onFailed(save, message);
  }
  if (saved.length > 0) void refreshPage();
}

async function send(save: Save): Promise<void> {
  const answer = await save.held.send();
  if (answer.isSaved) savedParts = answer.page;
  finished.push({ save, answer });
  // Each answer is the event as it was at that save, so only the last one of several is shown.
  if (saves.waiting() > 0) return;
  const mayHaveSaved = finished.some((one) => !one.answer.isSaved && !one.answer.hasAnswer);
  const html = mayHaveSaved ? await fetchText(EDIT_PARTS) : null;
  if (saves.waiting() === 0) showResults(html === null ? null : fromServer(html));
}

function onBroken(error: unknown): void {
  for (const { save } of finished) save.held.release(false);
  finished = [];
  failedSaves += 1;
  reportError(error);
  showErrorToast("Couldn’t show the change. Reload the page.");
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
  clearError(form);
  const control = sameControl(document.activeElement);
  const save = { form, submitter, action, sheet: closest(form, "dialog", HTMLDialogElement), control, fields: fieldsOf(form), held: holdForm(form, submitter, giveUpAfter(SAVE_TIMEOUT_MS)) };
  saves.add(() => send(save));
}

openButton.addEventListener("click", () => void whileBusy(openButton, edit));

document.addEventListener("click", (e) => {
  if (!isEditing() || !(e.target instanceof Element)) return;
  if (e.target.closest("#edit-done")) return void leave();
  const sheetId = e.target.closest<HTMLElement>("[data-sheet]")?.dataset.sheet;
  if (sheetId === undefined) return;
  const sheet = byId(sheetId, HTMLDialogElement);
  for (const form of sheet.querySelectorAll("form")) clearError(form);
  sheet.showModal();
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
