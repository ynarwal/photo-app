import { openSheet, setUpSheet } from "./_sheets";
import "./_reveal";
import { shiftHours } from "./_hours";

const coverSheet = document.getElementById("cover-sheet") as HTMLDialogElement;
const EVENT_ID = coverSheet.dataset.eventId!;
const SHARE_TOKEN = coverSheet.dataset.shareToken!;
const TOAST_MS = 1500;
const CREATED_TOAST_MS = 4000;
const NEAR_END_PX = 200;

const toast = document.getElementById("toast")!;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

function showToast(text: string, ms = TOAST_MS) {
  toast.textContent = text;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), ms);
}

if (document.cookie.split("; ").includes("event_created=1")) {
  document.cookie = `event_created=; Path=${location.pathname}; Max-Age=0`;
  showToast("Event created. Share the link or print the kit.", CREATED_TOAST_MS);
}

const welcomeForm = () => document.querySelector<HTMLFormElement>(".welcome-form")!;
const coverField = () => welcomeForm().elements.namedItem("cover") as HTMLInputElement;

const coverChange = document.getElementById("cover-change");
if (coverChange) {
  const coverGrid = document.getElementById("cover-grid")!;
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
    const res = await fetch(`/host/events/${EVENT_ID}/cover-photos?offset=${loaded}`);
    loading = false;
    if (!res.ok) return;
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
  document.getElementById("cover-none")!.addEventListener("click", () => chooseCover(""));
  coverGrid.addEventListener("scroll", () => {
    if (coverGrid.scrollTop + coverGrid.clientHeight >= coverGrid.scrollHeight - NEAR_END_PX) void loadCovers();
  });
}

const reviewSheet = document.getElementById("review-sheet") as HTMLDialogElement | null;
if (reviewSheet) {
  const photo = document.getElementById("review-photo") as HTMLImageElement;
  document.addEventListener("click", (e) => {
    const thumb = (e.target as Element).closest<HTMLElement>(".view-pending");
    if (!thumb) return;
    const id = thumb.dataset.id!;
    photo.src = `${reviewSheet.dataset.photoBase}${id}/display`;
    photo.alt = `Photo by ${thumb.dataset.name}`;
    (document.getElementById("review-approve") as HTMLFormElement).action = `${reviewSheet.dataset.reviewBase}${id}/approve`;
    (document.getElementById("review-delete") as HTMLFormElement).action = `${reviewSheet.dataset.reviewBase}${id}/delete`;
    openSheet(reviewSheet);
  });
}

const reviewDeleteSheet = document.getElementById("review-delete-sheet") as HTMLDialogElement | null;
if (reviewDeleteSheet) {
  document.addEventListener("click", (e) => {
    const button = (e.target as Element).closest<HTMLElement>(".delete-pending");
    if (!button) return;
    (document.getElementById("review-delete-form") as HTMLFormElement).action = `${reviewDeleteSheet.dataset.reviewBase}${button.dataset.id}/delete`;
    openSheet(reviewDeleteSheet);
  });
}

async function saveInPlace(form: HTMLFormElement, submitter: HTMLButtonElement | null, refresh: (page: Document) => void) {
  const hasOwnAction = submitter?.hasAttribute("formaction") ?? false;
  const action = hasOwnAction ? submitter!.formAction : form.action;
  const body = new FormData(form, submitter);
  const buttons = form.querySelectorAll("button");
  for (const b of buttons) b.disabled = true;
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
  for (const s of switches) {
    s.disabled = false;
    s.closest(".switch-row")?.classList.remove("saving");
    if (failed && submitter === null) s.checked = !s.checked;
  }
}

const ROW_GROUPS = ["guest-card", "settings-card", "danger-card"];
const settingsSheets = document.getElementById("settings-sheets")!;
document.addEventListener("click", (e) => {
  const row = (e.target as Element).closest<HTMLElement>("[data-sheet]");
  if (row) openSheet(document.getElementById(row.dataset.sheet!) as HTMLDialogElement);
});

// Sheets are rebuilt from the saved page, so one that is open is reopened without its animation.
function refreshSettings(page: Document) {
  const openId = settingsSheets.querySelector("dialog[open]")?.id;
  for (const id of ROW_GROUPS) document.getElementById(id)!.innerHTML = page.getElementById(id)!.innerHTML;
  const checklist = document.getElementById("checklist");
  const savedChecklist = page.getElementById("checklist");
  if (checklist && savedChecklist) checklist.innerHTML = savedChecklist.innerHTML;
  if (checklist && !savedChecklist) checklist.remove();
  document.querySelector(".cover-hero")!.innerHTML = page.querySelector(".cover-hero")!.innerHTML;
  settingsSheets.innerHTML = page.getElementById("settings-sheets")!.innerHTML;
  for (const sheet of settingsSheets.querySelectorAll<HTMLDialogElement>("dialog.sheet")) setUpSheet(sheet);
  const reopened = openId ? (document.getElementById(openId) as HTMLDialogElement | null) : null;
  if (reopened) {
    reopened.style.animation = "none";
    reopened.showModal();
  }
  document.dispatchEvent(new Event("settings-refreshed"));
}

settingsSheets.addEventListener("submit", (e) => {
  const form = e.target as HTMLFormElement;
  const leavesPage = form.classList.contains("extend") || form.classList.contains("revoke") || form.classList.contains("details");
  if (leavesPage) return;
  e.preventDefault();
  void saveInPlace(form, e.submitter as HTMLButtonElement | null, (page) => {
    refreshSettings(page);
    document.getElementById("pw-note")!.innerHTML = page.getElementById("pw-note")!.innerHTML;
    for (const message of document.querySelectorAll("#messages-sheet .msg p")) message.textContent = page.getElementById(message.id)!.textContent;
  });
});
settingsSheets.addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement;
  const form = input.form!;
  if (input.getAttribute("role") !== "switch") return;
  if (!form.classList.contains("protect")) return form.requestSubmit();
  if (!input.checked) return form.requestSubmit();
  const pw = form.querySelector<HTMLElement>(".pw")!;
  const field = pw.querySelector("input")!;
  pw.hidden = false;
  field.disabled = false;
  field.required = true;
  field.focus();
});

function updateNoteCount(note: HTMLTextAreaElement) {
  const count = note.form!.querySelector<HTMLElement>(".char-count")!;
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

const wrapperSheet =document.getElementById("wrapper-sheet") as HTMLDialogElement;
const wrapperForm = wrapperSheet.querySelector("form")!;
wrapperForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const picked = (e.submitter as HTMLButtonElement).dataset.wrapper!;
  (wrapperForm.elements.namedItem("wrapper") as HTMLInputElement).value = picked;
  void saveInPlace(wrapperForm, null, (page) => {
    refreshSettings(page);
    wrapperForm.innerHTML = page.querySelector("#wrapper-sheet form")!.innerHTML;
    wrapperSheet.close();
  });
});

const readout = document.getElementById("hour-readout")!;
const bars = [...document.querySelectorAll<SVGElement>(".hours .bar")];
const fills = [...document.querySelectorAll<SVGElement>(".hours .fill")];
const localHours = shiftHours(bars.map((bar) => Number(bar.dataset.utcCount)), -new Date().getTimezoneOffset());
const maxCount = Math.max(1, ...localHours);
localHours.forEach((n, hour) => {
  const height = Math.round((n / maxCount) * 40);
  fills[hour]!.setAttribute("y", String(40 - height));
  fills[hour]!.setAttribute("height", String(height));
  const label = `${String(hour).padStart(2, "0")}:00: ${n === 1 ? "1 photo" : `${n} photos`}`;
  bars[hour]!.dataset.label = label;
  bars[hour]!.querySelector("title")!.textContent = label;
});
for (const bar of bars) {
  const show = () => { readout.textContent = bar.dataset.label ?? ""; };
  bar.addEventListener("mouseenter", show);
  bar.addEventListener("focus", show);
}
const chartSvg = document.querySelector<SVGElement>("svg.hours")!;
chartSvg.addEventListener("click", (e) => {
  const box = chartSvg.getBoundingClientRect();
  const share = (e.clientX - box.left) / box.width;
  const hour = Math.min(bars.length - 1, Math.max(0, Math.floor(share * bars.length)));
  readout.textContent = bars[hour]!.dataset.label ?? "";
});

const qrSheet = document.getElementById("qr-sheet") as HTMLDialogElement;
document.getElementById("show-qr")!.addEventListener("click", () => openSheet(qrSheet));
document.querySelector(".print")!.addEventListener("click", () => print());
const PNG_SIZE = 1200;
const pngButton = document.getElementById("download-qr-png")!;
pngButton.addEventListener("click", async () => {
  const svg = await (await fetch(pngButton.dataset.src!)).blob();
  const url = URL.createObjectURL(svg);
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = PNG_SIZE;
  canvas.height = PNG_SIZE;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "white";
  context.fillRect(0, 0, PNG_SIZE, PNG_SIZE);
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 0, 0, PNG_SIZE, PNG_SIZE);
  URL.revokeObjectURL(url);
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!png) return;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(png);
  link.download = pngButton.dataset.filename!;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
});
const linkText = document.querySelector<HTMLElement>(".linkrow .link")!;
function toggleLink() {
  const isOpen = linkText.classList.toggle("open");
  linkText.textContent = isOpen ? linkText.dataset.link! : linkText.dataset.short!;
  linkText.setAttribute("aria-expanded", String(isOpen));
}
linkText.addEventListener("click", toggleLink);
linkText.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    toggleLink();
  }
});
document.querySelector<HTMLElement>(".copy")!.addEventListener("click", async (e) => {
  await navigator.clipboard.writeText((e.currentTarget as HTMLElement).dataset.link!);
  showToast("Copied");
});

if (navigator.share) {
  const button = document.querySelector<HTMLElement>(".share")!;
  button.hidden = false;
  button.addEventListener("click", () => {
    navigator.share({ title: button.dataset.name, text: button.dataset.name, url: button.dataset.link }).catch(() => {});
  });
}

const messagesSheet = document.getElementById("messages-sheet") as HTMLDialogElement;
document.getElementById("messages")!.addEventListener("click", () => openSheet(messagesSheet));
const messageText = (button: HTMLElement) => document.getElementById(button.dataset.for!)!.textContent!;
for (const button of messagesSheet.querySelectorAll<HTMLElement>(".msg-copy")) {
  const label = button.firstChild!;
  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(messageText(button));
    label.textContent = "Copied";
    setTimeout(() => { label.textContent = "Copy"; }, TOAST_MS);
  });
}
if (navigator.share) {
  for (const button of messagesSheet.querySelectorAll<HTMLElement>(".msg-share")) {
    button.hidden = false;
    button.addEventListener("click", () => {
      navigator.share({ text: messageText(button) }).catch(() => {});
    });
  }
}
