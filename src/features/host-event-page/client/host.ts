import { byId, find } from "../../../client/dom/find";
import { openSheet, setUpSheet } from "../../../client/dom/sheets";
import "../../../client/dom/reveal";
import { actionFrom, leavesPage, pageAt, pageForOldHash } from "./_host-page";
import { hostPagePath } from "../../../core/host-pages";
import { showToast } from "../../../client/dom/toast";
import { setUpCoverPicker } from "./dom/cover-picker";
import { setUpReviewDeleteSheet, setUpReviewSheet } from "./dom/review-sheet";
import { sendForm } from "./dom/send-form";
import { fillPickedColour, setUpSettingForms, updateNoteCount } from "./dom/setting-forms";
import { TRY_AGAIN } from "./_save-answer";

const coverSheet = byId("cover-sheet", HTMLDialogElement);
const EVENT_ID = coverSheet.dataset.eventId!;
const PAGE = pageAt(location.pathname);

const movedPage = PAGE === "share" ? pageForOldHash(location.hash) : null;
if (movedPage) location.replace(hostPagePath(EVENT_ID, movedPage));

const pageTabs = find(document, "#section-nav .tabs");
const openTab = find(pageTabs, "a[aria-current]");
pageTabs.scrollTo({ left: openTab.offsetLeft - (pageTabs.clientWidth - openTab.offsetWidth) / 2 });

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

const upgradeOnLoad = document.querySelector<HTMLDialogElement>("dialog[data-open-on-load]");
if (upgradeOnLoad) {
  history.replaceState(null, "", `/host/events/${EVENT_ID}`);
  openSheet(upgradeOnLoad);
}

const welcomeForm = () => find(document, ".welcome-form", HTMLFormElement);
const coverField = () => welcomeForm().elements.namedItem("cover") as HTMLInputElement;

if (document.getElementById("cover-change")) {
  const loadCovers = setUpCoverPicker(coverSheet, {
    currentCover: () => coverField().value,
    choose: (id) => {
      coverField().value = id;
      coverSheet.close();
      welcomeForm().requestSubmit();
    },
  });
  document.addEventListener("click", (e) => {
    if (!(e.target as Element).closest("#cover-change, #cover-change-hero")) return;
    openSheet(coverSheet);
    void loadCovers();
  });
}

setUpReviewSheet(openSheet);
setUpReviewDeleteSheet(openSheet);

async function saveInPlace(form: HTMLFormElement, submitter: HTMLButtonElement | null, refresh: (page: Document) => void) {
  const sent = await sendForm(form, submitter);
  if (!sent.isSaved) return showToast(TRY_AGAIN);
  refresh(sent.page);
  showToast("Saved");
}

const ROW_GROUPS = ["guest-card", "settings-card", "danger-card"];
const settingsSheets = byId("settings-sheets");
document.addEventListener("click", (e) => {
  const row = (e.target as Element).closest<HTMLElement>("[data-sheet]");
  if (row) openSheet(document.getElementById(row.dataset.sheet!) as HTMLDialogElement);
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
  const coverHero = document.querySelector(".cover-hero");
  if (coverHero) coverHero.innerHTML = find(page, ".cover-hero").innerHTML;
  settingsSheets.innerHTML = find(page, "#settings-sheets").innerHTML;
  for (const sheet of settingsSheets.querySelectorAll<HTMLDialogElement>("dialog.sheet")) setUpSheet(sheet);
  const reopened = openId ? (document.getElementById(openId) as HTMLDialogElement | null) : null;
  if (reopened) {
    reopened.style.animation = "none";
    reopened.showModal();
  }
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
  const pwNote = document.getElementById("pw-note");
  if (pwNote) pwNote.innerHTML = find(page, "#pw-note").innerHTML;
  for (const message of document.querySelectorAll("#messages-sheet .msg p")) message.textContent = find(page, "#" + message.id).textContent;
}

settingsSheets.addEventListener("submit", (e) => {
  const form = e.target as HTMLFormElement;
  if (leavesPage(form.classList)) return;
  e.preventDefault();
  void saveInPlace(form, e.submitter as HTMLButtonElement | null, refreshAfterSave);
});
document.getElementById("checklist")?.addEventListener("submit", (e) => {
  if (!(e.target instanceof HTMLFormElement)) return;
  e.preventDefault();
  void saveInPlace(e.target, e.submitter instanceof HTMLButtonElement ? e.submitter : null, refreshSettings);
});
setUpSettingForms(settingsSheets);

settingsSheets.addEventListener("beforeclose", (e) => {
  const note = (e.target as HTMLElement).querySelector<HTMLTextAreaElement>(".welcome-form textarea");
  const hasUnsavedNote = note !== null && note.value !== note.defaultValue;
  if (!hasUnsavedNote) return;
  if (!confirm("Discard changes?")) return e.preventDefault();
  note.value = note.defaultValue;
  updateNoteCount(note);
});

const wrapperSheet = document.getElementById("wrapper-sheet") as HTMLDialogElement | null;
const wrapperForm = wrapperSheet?.querySelector("form");
function refreshWrapper(page: Document) {
  if (wrapperForm) wrapperForm.innerHTML = find(page, "#wrapper-sheet form").innerHTML;
}
wrapperForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  fillPickedColour(wrapperForm, e.submitter);
  void saveInPlace(wrapperForm, null, (page) => {
    refreshSettings(page);
    refreshWrapper(page);
    wrapperSheet!.close();
  });
});

// The assistant can change anything on the page, so its saves refresh every part a save can change.
document.addEventListener("page-saved", (e) => {
  if (!(e instanceof CustomEvent)) return;
  const page: Document = e.detail;
  refreshAfterSave(page);
  refreshWrapper(page);
  for (const part of [".appbar h1", ".appbar .dateline"]) find(document, part).textContent = find(page, part).textContent;
  const shareButton = document.querySelector<HTMLElement>(".share");
  if (shareButton) shareButton.dataset.name = find(page, ".share").dataset.name;
  document.title = page.title;
});
