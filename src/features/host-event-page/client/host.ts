import { byId, find } from "../../../client/dom/find";
import { openSheet, setUpSheet } from "../../../client/dom/sheets";
import "../../../client/dom/reveal";
import { actionFrom, pageAt, pageForOldHash } from "./_host-page";
import { hostPagePath } from "../../../core/host-pages";
import { showToast } from "../../../client/dom/toast";

const coverSheet = byId("cover-sheet", HTMLDialogElement);
const EVENT_ID = coverSheet.dataset.eventId!;
const SHARE_TOKEN = coverSheet.dataset.shareToken!;
const PAGE = pageAt(location.pathname);
const NEAR_END_PX = 200;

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

const coverChange = document.getElementById("cover-change");
if (coverChange) {
  const coverGrid = byId("cover-grid");
  const photoBase = `/e/${SHARE_TOKEN}/photos/`;
  let loaded = 0;
  let more = true;
  let loading = false;

  const chooseCover = (id: string) => {
    coverField().value = id;
    coverSheet.close();
    welcomeForm().requestSubmit();
  };

  const loadCovers = async (): Promise<void> => {
    if (loading || !more) return;
    loading = true;
    const res = await fetch(`/host/events/${EVENT_ID}/cover-photos?offset=${loaded}`).catch(() => null);
    loading = false;
    if (!res?.ok) {
      showToast("Couldn’t load the photos. Close this and try again.");
      return;
    }
    const page = (await res.json()) as { more: boolean; ids: string[] };
    more = page.more;
    loaded += page.ids.length;
    for (const id of page.ids) {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "tile";
      tile.setAttribute("aria-label", "Use this photo");
      if (id === coverField().value) tile.setAttribute("aria-current", "true");
      const img = document.createElement("img");
      img.src = photoBase + id + "/thumb";
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      tile.append(img);
      tile.addEventListener("click", () => chooseCover(id));
      coverGrid.append(tile);
    }
    if (more && coverGrid.scrollHeight <= coverGrid.clientHeight) await loadCovers();
  };

  document.addEventListener("click", (e) => {
    if (!(e.target as Element).closest("#cover-change, #cover-change-hero")) return;
    openSheet(coverSheet);
    void loadCovers();
  });
  byId("cover-none").addEventListener("click", () => chooseCover(""));
  coverGrid.addEventListener("scroll", () => {
    if (coverGrid.scrollTop + coverGrid.clientHeight >= coverGrid.scrollHeight - NEAR_END_PX) void loadCovers();
  });
}

const reviewSheet = document.getElementById("review-sheet") as HTMLDialogElement | null;
if (reviewSheet) {
  const photo = find(reviewSheet, "#review-photo", HTMLImageElement);
  document.addEventListener("click", (e) => {
    const thumb = (e.target as Element).closest<HTMLElement>(".view-pending");
    if (!thumb) return;
    const id = thumb.dataset.id!;
    photo.src = `${reviewSheet.dataset.photoBase}${id}/display`;
    photo.alt = `Photo by ${thumb.dataset.name}`;
    find(reviewSheet, "#review-approve", HTMLFormElement).action = `${reviewSheet.dataset.reviewBase}${id}/approve`;
    find(reviewSheet, "#review-delete", HTMLButtonElement).dataset.action = `${reviewSheet.dataset.reviewBase}${id}/delete`;
    openSheet(reviewSheet);
  });
}

const reviewDeleteSheet = document.getElementById("review-delete-sheet") as HTMLDialogElement | null;
if (reviewDeleteSheet) {
  document.addEventListener("click", (e) => {
    const action = (e.target as Element).closest<HTMLElement>(".delete-pending")?.dataset.action;
    if (!action) return;
    find(reviewDeleteSheet, "#review-delete-form", HTMLFormElement).action = action;
    openSheet(reviewDeleteSheet);
  });
}

async function saveInPlace(form: HTMLFormElement, submitter: HTMLButtonElement | null, refresh: (page: Document) => void) {
  const hasOwnAction = submitter?.hasAttribute("formaction") ?? false;
  const action = hasOwnAction ? submitter!.formAction : form.action;
  const body = new FormData(form, submitter);
  const buttons = form.querySelectorAll("button");
  for (const b of buttons) b.disabled = true;
  if (submitter) {
    submitter.style.minWidth = `${submitter.offsetWidth}px`;
    submitter.setAttribute("aria-busy", "true");
  }
  const switches = [...form.querySelectorAll<HTMLInputElement>('input[role="switch"]')];
  for (const s of switches) {
    s.disabled = true;
    s.closest(".switch-row")?.classList.add("saving");
  }
  let failed = false;
  try {
    const res = await fetch(action, { method: "POST", body, redirect: "follow" });
    if (!res.ok || !res.url.includes("/host/events/")) throw new Error("save failed");
    const page = new DOMParser().parseFromString(await res.text(), "text/html");
    refresh(page);
    showToast("Saved");
  } catch {
    failed = true;
    showToast("Couldn’t save. Try again.");
  }
  for (const b of buttons) b.disabled = false;
  if (submitter) {
    submitter.style.minWidth = "";
    submitter.removeAttribute("aria-busy");
  }
  for (const s of switches) {
    s.disabled = false;
    s.closest(".switch-row")?.classList.remove("saving");
    if (failed && submitter === null) s.checked = !s.checked;
  }
  const savesOnChoice = form.querySelector('input[type="radio"]') !== null && submitter === null;
  if (failed && savesOnChoice) form.reset();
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
  const leavesPage = form.classList.contains("extend") || form.classList.contains("revoke") || form.classList.contains("details");
  if (leavesPage) return;
  e.preventDefault();
  void saveInPlace(form, e.submitter as HTMLButtonElement | null, refreshAfterSave);
});
document.getElementById("checklist")?.addEventListener("submit", (e) => {
  if (!(e.target instanceof HTMLFormElement)) return;
  e.preventDefault();
  void saveInPlace(e.target, e.submitter instanceof HTMLButtonElement ? e.submitter : null, refreshSettings);
});
settingsSheets.addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement;
  const form = input.form!;
  if (input.getAttribute("role") !== "switch") return;
  if (!form.classList.contains("protect")) return form.requestSubmit();
  if (!input.checked) return form.requestSubmit();
  const pw = find(form, ".pw");
  const field = find(pw, "input", HTMLInputElement);
  pw.hidden = false;
  field.disabled = false;
  field.required = true;
  field.focus();
});

function updateNoteCount(note: HTMLTextAreaElement) {
  const count = find(note.form!, ".char-count");
  count.textContent = `${note.value.length} / ${count.dataset.max}`;
  count.classList.toggle("near-limit", note.value.length >= Number(count.dataset.near));
}
settingsSheets.addEventListener("input", (e) => {
  const note = e.target as HTMLTextAreaElement;
  if (!note.matches(".welcome-form textarea")) return;
  updateNoteCount(note);
});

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
  const picked = (e.submitter as HTMLButtonElement).dataset.wrapper!;
  (wrapperForm.elements.namedItem("wrapper") as HTMLInputElement).value = picked;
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
