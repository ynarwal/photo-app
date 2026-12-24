import { refocusAfterBusy } from "../../../../client/dom/busy";
import { find } from "../../../../client/dom/find";
import { showError, showToast } from "../../../../client/dom/toast";
import { doneMessage, nearestFirst, reviewAt, settleTime, withCount, type Review } from "../_review-list";
import { giveUpAfter, holdForm } from "./send-form";
import { ignoreKeysOn, letSettle, setUpSettling } from "./settling";

const SAVE_TIMEOUT_MS = 30_000;
const PAGE_TIMEOUT_MS = 10_000;
const CARD_IDS = ["to-review", "reported-photos"];
const SHEET_FORMS = ["review-delete-form", "review-approve"];

const handled = new Set<string>();
let sentCount = 0;
let newestShown = 0;

const keyOf = (row: HTMLElement) => row.dataset.review ?? "";
const rowsIn = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>("[data-review]")];
const approvable = (root: ParentNode) => root.querySelector<HTMLInputElement>('#to-review > form input[name="photos"]');
const reviewOf = (form: HTMLFormElement) => reviewAt(new URL(form.action).pathname);

function showPart(card: HTMLElement, saved: HTMLElement, selector: string): void {
  const now = card.querySelector(selector);
  const next = saved.querySelector(selector);
  if (now && !next) now.remove();
  if (!now && next) card.querySelector("[data-review]")?.before(next);
}

function showSavedCard(card: HTMLElement, saved: HTMLElement | null): void {
  const waiting = new Map(saved ? rowsIn(saved).map((row) => [keyOf(row), row]) : []);
  const shown = new Set(rowsIn(card).map(keyOf));
  for (const row of rowsIn(card)) {
    const savedRow = waiting.get(keyOf(row));
    // The photo check may have said something about it since.
    if (savedRow) find(row, "span").replaceWith(find(savedRow, "span"));
    else row.remove();
  }
  if (!saved) return;
  const listed = approvable(card);
  if (listed) listed.value = approvable(saved)?.value ?? "";
  card.append(...rowsIn(saved).filter((row) => !shown.has(keyOf(row))));
  showPart(card, saved, ":scope > form");
  showPart(card, saved, ":scope > .note");
}

function showCountAtTop(left: number): void {
  const link = document.getElementById("review-link");
  if (!link) return;
  if (left === 0) link.remove();
  else find(link, "b").textContent = left.toLocaleString("en");
}

// Answers can arrive in another order than they were sent, so one may still list a photo that is done.
function dropHandled(card: HTMLElement): void {
  for (const row of rowsIn(card)) if (handled.has(keyOf(row))) row.remove();
  const left = rowsIn(card).map(keyOf);
  if (card.id === "to-review") showCountAtTop(left.length);
  if (left.length === 0) return card.remove();
  const heading = find(card, "h2");
  heading.textContent = withCount(heading.textContent, left.length);
  const listed = approvable(card);
  if (!listed) return;
  const ids = listed.value.split(",").filter((id) => left.includes(`review/${id}`));
  listed.value = ids.join(",");
  if (ids.length === 0) card.querySelectorAll(":scope > form, :scope > .note").forEach((part) => part.remove());
}

function showCounts(page: Document): void {
  // The cover is saved with the welcome note, whose sheet had no place for one before the first photo.
  const isFirstPhoto = !document.getElementById("cover-change") && page.getElementById("cover-change") !== null;
  if (isFirstPhoto) document.dispatchEvent(new CustomEvent("page-saved", { detail: page }));
  for (const part of [".appbar .counter", ".appbar .last-photo", ".event-header .guest-count"]) {
    const now = document.querySelector(part);
    const next = page.querySelector(part);
    if (now && next) now.replaceWith(next);
    else now?.remove();
  }
  const lastPhoto = page.querySelector(".appbar .last-photo");
  if (lastPhoto) document.querySelector(".appbar .dateline")?.after(lastPhoto);
  for (const id of ["cover-slot", "checklist"]) {
    const now = document.getElementById(id);
    const next = page.getElementById(id);
    if (now && next && now.innerHTML !== next.innerHTML) now.replaceChildren(...next.childNodes);
  }
}

function showSaved(page: Document, turn: number): void {
  const isNewest = turn > newestShown;
  for (const id of CARD_IDS) {
    const card = document.getElementById(id);
    if (!card) continue;
    if (isNewest) showSavedCard(card, page.getElementById(id));
    dropHandled(card);
  }
  if (!isNewest) return;
  newestShown = turn;
  showCounts(page);
}

function focusHeading(near: Element | null): void {
  const heading = near?.querySelector("h2") ?? document.querySelector<HTMLElement>("#share h2");
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

// The next photo moves to where the finished one was. The browser's own anchoring would move it again, and Safari has none.
function keepPlace(row: HTMLElement | undefined, update: () => void): void {
  const card = row?.parentElement ?? document.getElementById("to-review");
  const rows = card ? rowsIn(card) : [];
  const at = row ? rows.indexOf(row) : -1;
  const near = nearestFirst(rows, at);
  const after = card?.nextElementSibling ?? null;
  const place = row?.getBoundingClientRect();
  const isInView = place !== undefined && place.bottom > 0 && place.top < innerHeight;
  const tops = new Map(near.map((one) => [one, one.getBoundingClientRect().top]));

  const root = document.documentElement;
  root.style.overflowAnchor = "none";
  update();
  const stays = near.find((one) => one.isConnected);
  if (row && stays) {
    const takesPlace = isInView && rows.indexOf(stays) > at;
    const wanted = takesPlace ? place.top : (tops.get(stays) ?? 0);
    const moved = stays.getBoundingClientRect().top - wanted;
    if (Math.abs(moved) >= 1) scrollBy({ top: moved, behavior: "instant" });
  }
  requestAnimationFrame(() => root.style.removeProperty("overflow-anchor"));

  if (document.activeElement !== document.body) return;
  const next = near.filter((one) => one.isConnected).map((one) => find(one, "form button", HTMLButtonElement)).find((button) => !button.disabled);
  if (!next) return focusHeading(after);
  next.focus({ preventScroll: true });
  if (isInView) next.scrollIntoView({ block: "nearest", behavior: "instant" });
}

// The host may have opened another photo in the same sheet by now.
function closeSheetsFor(review: Review): boolean {
  let hasClosed = false;
  for (const id of SHEET_FORMS) {
    const form = document.getElementById(id);
    const isSamePhoto = form instanceof HTMLFormElement && reviewOf(form)?.row === review.row;
    const sheet = isSamePhoto ? form.closest("dialog") : null;
    if (!sheet?.open) continue;
    sheet.close();
    hasClosed = true;
  }
  return hasClosed;
}

const tapTargets = () => [...rowsIn(document), ...document.querySelectorAll<HTMLElement>("#to-review > form")];
const topOf = (one: HTMLElement) => one.getBoundingClientRect().top;

// What moved, or came out from under a sheet, isn't what the finger was over a moment ago.
function settleAfter(update: () => void, wasUnderSheet: boolean, pressedAt: number): void {
  const tops = new Map(tapTargets().map((one) => [one, topOf(one)]));
  const focused = document.activeElement;
  update();
  const hasMoved = (one: HTMLElement) => Math.abs(topOf(one) - (tops.get(one) ?? Infinity)) >= 1;
  const isListLonger = rowsIn(document).some((row) => !tops.has(row));
  const isChanged = (one: HTMLElement) => hasMoved(one) || (one instanceof HTMLFormElement && isListLonger);
  const ms = settleTime(performance.now() - pressedAt);
  letSettle(tapTargets().filter((one) => wasUnderSheet || isChanged(one)), ms);
  const next = document.activeElement === focused ? null : document.activeElement?.closest<HTMLElement>("[data-review]");
  if (next) ignoreKeysOn(next, ms);
}

async function sharePage(): Promise<Document | null> {
  const res = await fetch(location.pathname, { cache: "no-store", signal: giveUpAfter(PAGE_TIMEOUT_MS) }).catch(() => null);
  if (!res?.ok || new URL(res.url).pathname !== location.pathname) return null;
  const html = await res.text().catch(() => null);
  return html === null ? null : new DOMParser().parseFromString(html, "text/html");
}

async function send(form: HTMLFormElement, submitter: HTMLButtonElement | null, review: Review): Promise<void> {
  const isAll = review.row === "review/all";
  const keys = isAll ? (approvable(document)?.value ?? "").split(",").map((id) => `review/${id}`) : [review.row];
  const pressedAt = performance.now();
  sentCount += 1;
  const turn = sentCount;
  const held = holdForm(form, submitter, giveUpAfter(SAVE_TIMEOUT_MS));
  const sent = await held.send();
  const page = sent.isSaved ? sent.page : sent.hasAnswer ? await sharePage() : null;
  held.release(sent.isSaved);
  const waiting = page ? rowsIn(page).map(keyOf) : keys;
  const done = keys.filter((key) => !waiting.includes(key));
  if (!sent.isSaved && done.length < keys.length) {
    refocusAfterBusy(submitter);
    return showError(sent.message);
  }
  if (page === null) return;
  // Approve all leaves out a photo that was flagged after the page was opened.
  for (const key of done) handled.add(key);
  const left = waiting.filter((key) => !handled.has(key)).length;
  const wasUnderSheet = closeSheetsFor(review);
  const row = rowsIn(document).find((one) => keyOf(one) === review.row);
  settleAfter(() => keepPlace(row, () => showSaved(page, turn)), wasUnderSheet, pressedAt);
  showToast(sent.isSaved ? doneMessage(review.verb, left) : "Already reviewed or deleted.");
}

export function setUpReviewList(): void {
  setUpSettling();
  document.addEventListener("submit", (e) => {
    if (!(e.target instanceof HTMLFormElement)) return;
    const review = reviewOf(e.target);
    if (!review) return;
    e.preventDefault();
    void send(e.target, e.submitter instanceof HTMLButtonElement ? e.submitter : null, review);
  });
  // Focus moves to the next photo, so an Enter key held down would approve that one too.
  document.addEventListener("keydown", (e) => {
    const isHeldDown = e.repeat && e.key === "Enter";
    if (isHeldDown && e.target instanceof Element && e.target.closest("[data-review]")) e.preventDefault();
  });
}
