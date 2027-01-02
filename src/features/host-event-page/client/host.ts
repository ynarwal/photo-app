import { byId, find } from "../../../client/dom/find";
import { openSheet, setUpSheet } from "../../../client/dom/sheets";
import { reloadWhenKept } from "../../../client/dom/kept-page";
import "../../../client/dom/reveal";
import { actionFrom, addressSaying, leavesPage, pageAt, pageForOldHash, reloadsAfterSave, saveBeforeReload, savedMessage } from "./_host-page";
import { hostPagePath, SAID_PARAM, SAVED_COOKIE } from "../../../core/host-pages";
import { showError as showErrorToast, showNotice, showToast } from "../../../client/dom/toast";
import { setUpCoverPicker } from "./dom/cover-picker";
import { askBeforeDiscarding, hasDrafts, keepDrafts, keepDraftsForBack } from "./dom/drafts";
import { setUpReviewList } from "./dom/review-list";
import { setUpReviewDeleteSheet, setUpReviewSheet } from "./dom/review-sheet";
import { clearError, onlyTextField, showError } from "./dom/edit-sheets";
import { redrawn } from "./dom/keep-place";
import { holdForm, sendForm, type SentForm } from "./dom/send-form";
import { setUpSettingForms } from "./dom/setting-forms";
import { askForEventName } from "./dom/delete-confirm";
import { TRY_AGAIN } from "./_save-answer";
import { limitEndDates } from "../../../client/dom/end-date-range";

const coverSheet = byId("cover-sheet", HTMLDialogElement);
const EVENT_ID = coverSheet.dataset.eventId!;
const PAGE = pageAt(location.pathname);

const movedPage = PAGE === "share" ? pageForOldHash(location.hash) : null;
if (movedPage) location.replace(hostPagePath(EVENT_ID, movedPage));
limitEndDates();

const pageTabs = find(document, "#section-nav .tabs");
const openTab = find(pageTabs, "a[aria-current]");
const centreOpenTab = () => pageTabs.scrollTo({ left: openTab.offsetLeft - (pageTabs.clientWidth - openTab.offsetWidth) / 2 });
// The tabs grow when the web font arrives, which can be after this script runs.
const tabSizes = new ResizeObserver(centreOpenTab);
for (const sized of [pageTabs, ...pageTabs.children]) tabSizes.observe(sized);

document.addEventListener(
  "submit",
  (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    const submitter = e.submitter;
    const hasOwnAction = submitter instanceof HTMLButtonElement && submitter.hasAttribute("formaction");
    if (hasOwnAction) submitter.formAction = actionFrom(submitter.formAction, PAGE);
    else form.action = actionFrom(form.action, PAGE);
  },
  { capture: true },
);

if (document.cookie.split("; ").includes("event_created=1")) {
  document.cookie = `event_created=; Path=${location.pathname}; Max-Age=0`;
  showToast("Event created. Share the link or print the kit.");
}

const forgetSave = () => { document.cookie = `${SAVED_COOKIE}=; Path=${hostPagePath(EVENT_ID, "share")}; Max-Age=0`; };
const justSaved = saveBeforeReload(document.cookie);
if (justSaved) {
  forgetSave();
  showToast(savedMessage(justSaved, location.search));
  if (new URLSearchParams(location.search).has(SAID_PARAM)) history.replaceState(null, "", location.pathname + location.hash);
  // An event is extended only once, so that row is gone.
  const row = document.querySelector<HTMLElement>(`[data-sheet="${justSaved}-sheet"]`) ?? document.querySelector<HTMLElement>('[data-sheet="details-sheet"]');
  (row ?? byId("main")).focus();
}

const upgradeOnLoad = document.querySelector<HTMLDialogElement>("dialog[data-open-on-load]");
if (upgradeOnLoad) {
  history.replaceState(null, "", `/host/events/${EVENT_ID}`);
  openSheet(upgradeOnLoad);
}

const welcomeForm = () => find(document, ".welcome-form", HTMLFormElement);
const coverField = () => welcomeForm().elements.namedItem("cover") as HTMLInputElement;

const loadCovers = setUpCoverPicker(coverSheet, {
  coverField,
  save: () => {
    coverSheet.close();
    welcomeForm().requestSubmit();
  },
});
document.addEventListener("click", (e) => {
  if (!(e.target as Element).closest("#cover-change, #cover-change-hero")) return;
  openSheet(coverSheet);
  void loadCovers();
});

setUpReviewSheet(openSheet);
setUpReviewDeleteSheet(openSheet);
setUpReviewList();

function showNotSaved(form: HTMLFormElement, sent: SentForm & { isSaved: false }) {
  const isReason = sent.hasAnswer && sent.message !== TRY_AGAIN;
  const isAboutField = isReason && form.isConnected && onlyTextField(form) !== null;
  if (isAboutField) showError(form, sent.message);
  else showErrorToast(sent.message);
}

async function saveInPlace(form: HTMLFormElement, submitter: HTMLButtonElement | null, refresh: (page: Document) => void) {
  const pressed = submitter ?? document.activeElement;
  clearError(form);
  const sent = await sendForm(form, submitter);
  // Sending turns the pressed control off, which drops its focus, unless the host has already moved on.
  const isPlaceLost = document.activeElement === document.body;
  const place = isPlaceLost ? pressed : document.activeElement;
  if (sent.isSaved) refresh(sent.page);
  if (place instanceof HTMLElement) redrawn(place)?.focus({ preventScroll: true });
  if (!sent.isSaved) return showNotSaved(form, sent);
  if (sent.said) showNotice(sent.said);
  else showToast("Saved");
}

// The reloaded page says what was saved, so a refusal is the only answer shown here.
async function saveThenReload(form: HTMLFormElement, submitter: HTMLButtonElement | null) {
  clearError(form);
  const held = holdForm(form, submitter);
  const sent = await held.send();
  if (sent.isSaved && sent.said) return location.replace(addressSaying(location.pathname, sent.said));
  if (sent.isSaved) return location.reload();
  held.release(false);
  showNotSaved(form, sent);
}

const ROW_GROUPS = ["guest-card", "settings-card", "danger-card"];
const settingsSheets = byId("settings-sheets");
document.addEventListener("click", (e) => {
  const row = (e.target as Element).closest<HTMLElement>("[data-sheet]");
  if (!row) return;
  const sheet = document.getElementById(row.dataset.sheet!) as HTMLDialogElement;
  for (const form of sheet.querySelectorAll("form")) clearError(form);
  openSheet(sheet);
});

// Sheets are rebuilt from the saved page, so one that is open is reopened without its animation.
function refreshSettings(page: Document) {
  const openId = settingsSheets.querySelector("dialog[open]")?.id;
  for (const id of ROW_GROUPS) {
    const group = document.getElementById(id);
    if (group) group.innerHTML = find(page, "#" + id).innerHTML;
  }
  const checklist = document.getElementById("checklist");
  const savedChecklist = page.getElementById("checklist");
  if (checklist && savedChecklist) checklist.innerHTML = savedChecklist.innerHTML;
  if (checklist && !savedChecklist) showChecklistDone(checklist);
  const coverSlot = document.getElementById("cover-slot");
  const savedCoverSlot = page.getElementById("cover-slot");
  if (coverSlot && savedCoverSlot) {
    const hadFocus = coverSlot.contains(document.activeElement);
    coverSlot.innerHTML = savedCoverSlot.innerHTML;
    if (hadFocus) coverSlot.querySelector("button")?.focus();
  }
  keepDrafts(settingsSheets, () => {
    settingsSheets.innerHTML = find(page, "#settings-sheets").innerHTML;
    for (const sheet of settingsSheets.querySelectorAll<HTMLDialogElement>("dialog.sheet")) setUpSheet(sheet);
    const reopened = openId ? (document.getElementById(openId) as HTMLDialogElement | null) : null;
    if (!reopened) return;
    reopened.style.animation = "none";
    reopened.showModal();
  });
  document.dispatchEvent(new Event("settings-refreshed"));
}

function showChecklistDone(checklist: HTMLElement) {
  const line = document.createElement("p");
  line.className = "all-done";
  line.setAttribute("role", "status");
  line.textContent = "All done. You’re ready for the day.";
  find(checklist, ".group").replaceChildren(line);
}

function refreshAfterSave(page: Document) {
  refreshSettings(page);
  for (const id of ["pw-note", "slideshow-note"]) {
    const note = document.getElementById(id);
    if (note) note.innerHTML = page.getElementById(id)?.innerHTML ?? "";
  }
  for (const message of document.querySelectorAll("#messages-sheet .msg p")) message.textContent = find(page, "#" + message.id).textContent;
}

settingsSheets.addEventListener("submit", (e) => {
  const form = e.target as HTMLFormElement;
  const submitter = e.submitter as HTMLButtonElement | null;
  if (reloadsAfterSave(form.classList)) {
    e.preventDefault();
    return void saveThenReload(form, submitter);
  }
  if (leavesPage(form.classList)) return;
  e.preventDefault();
  void saveInPlace(form, submitter, refreshAfterSave);
});
document.getElementById("checklist")?.addEventListener("submit", (e) => {
  if (!(e.target instanceof HTMLFormElement)) return;
  e.preventDefault();
  void saveInPlace(e.target, e.submitter instanceof HTMLButtonElement ? e.submitter : null, refreshSettings);
});
setUpSettingForms(settingsSheets);

askBeforeDiscarding(settingsSheets);
askForEventName(settingsSheets);
keepDraftsForBack(settingsSheets);
reloadWhenKept({ token: coverSheet.dataset.shareToken ?? "", isAny: () => hasDrafts(settingsSheets) });

// The assistant can change anything on the page, so its saves refresh every part a save can change. It says itself what it saved.
document.addEventListener("page-saved", (e) => {
  if (!(e instanceof CustomEvent)) return;
  forgetSave();
  const page: Document = e.detail;
  refreshAfterSave(page);
  for (const part of [".appbar h1", ".appbar .dateline"]) find(document, part).textContent = find(page, part).textContent;
  const keptUntil = document.querySelector(".upgrade-card .kept");
  const savedKeptUntil = page.querySelector(".upgrade-card .kept");
  if (keptUntil && savedKeptUntil) keptUntil.textContent = savedKeptUntil.textContent;
  const shareButton = document.querySelector<HTMLElement>(".share");
  if (shareButton) shareButton.dataset.name = find(page, ".share").dataset.name;
  document.title = page.title;
});
