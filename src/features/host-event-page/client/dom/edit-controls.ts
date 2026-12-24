import { byId, find } from "../../../../client/dom/find";
import { outlineBox, spotOnPage, type Box, type OutlineGaps } from "../_edit-event";

// Every outline on the page stands 12px outside the photos' edge, and at least 8px from the screen's.
const NAME_GAPS: OutlineGaps = { above: 4, left: 12, right: 12, edge: 8 };
const NAME_BESIDE_COVER_GAPS: OutlineGaps = { ...NAME_GAPS, left: 4 };
const COVER_GAPS: OutlineGaps = { above: 4, left: 4, right: 4, edge: 0 };
const ON_PAGE = "body > .edit-only, main .edit-only, #top .edit-only";

const switchedOff = new Set<HTMLElement>();
const headerSize = new ResizeObserver(outlineHeader);

function showAsRow(control: HTMLElement): void {
  control.classList.replace("edit-part", "edit-gap");
  delete control.dataset.outlines;
  delete control.dataset.round;
  const words = document.createElement("span");
  words.className = "edit-words";
  const title = document.createElement("b");
  title.textContent = control.getAttribute("aria-label");
  words.append(title);
  control.replaceChildren(find(control, "svg", SVGElement), words);
}

function place(control: HTMLElement): void {
  const { place: wanted = "", covers, outlines } = control.dataset;
  const covered = covers ? document.querySelector(covers) : null;
  const isCoveredPartHere = covered !== null && (outlines === undefined || covered.querySelector(outlines) !== null);
  const spot = spotOnPage(wanted, isCoveredPartHere);
  if (spot === "part") return covered?.append(control);
  if (spot === "bar") return byId("admin-bar").append(control);
  if (spot === "under-header") return find(document, "main").prepend(control);
  if (spot !== "gap") return document.body.append(control);
  if (wanted === "part") showAsRow(control);
  byId("grid").before(control);
}

function fitOutline(control: HTMLElement): void {
  const header = byId("top");
  const pieces = [...header.querySelectorAll(control.dataset.outlines ?? "")].map((piece): Box => piece.getBoundingClientRect());
  const isRound = control.dataset.round !== undefined;
  const nameGaps = header.classList.contains("has-cover") ? NAME_BESIDE_COVER_GAPS : NAME_GAPS;
  const box = outlineBox(pieces, header.getBoundingClientRect(), { gaps: isRound ? COVER_GAPS : nameGaps, rowEnd: isRound ? null : byId("edit-done").getBoundingClientRect().right });
  control.hidden = box === null;
  if (!box) return;
  control.style.inset = `${box.top - header.clientTop}px auto auto ${box.left}px`;
  control.style.width = `${box.right - box.left}px`;
  control.style.height = `${box.bottom - box.top}px`;
}

function outlineHeader(): void {
  for (const control of document.querySelectorAll<HTMLElement>("#top [data-outlines]")) fitOutline(control);
}

function switchOn(): void {
  for (const element of switchedOff) element.inert = false;
  switchedOff.clear();
}

function switchOffTheRest(): void {
  const main = find(document, "main");
  const covered = [...document.querySelectorAll(".edit-part")].flatMap((control) => control.parentElement ?? []);
  const holders = new Set<Element>([main, byId("roll"), byId("top"), ...covered]);
  for (const holder of holders) {
    for (const child of holder.children) {
      const isEditing = child.classList.contains("edit-only") || holders.has(child);
      if (isEditing || !(child instanceof HTMLElement) || child.inert) continue;
      child.inert = true;
      switchedOff.add(child);
    }
  }
}

// Placed as copies, so the same ones can go back on the page after it changes. Those in the bar stay, because Done may be busy.
export function showControls(served: ParentNode): void {
  const isBarSet = document.querySelector("#admin-bar .edit-only") !== null;
  for (const old of document.querySelectorAll(ON_PAGE)) old.remove();
  for (const control of served.querySelectorAll<HTMLElement>(".edit-only")) {
    if (!isBarSet || control.dataset.place !== "bar") place(document.importNode(control, true));
  }
  switchOn();
  switchOffTheRest();
  outlineHeader();
  headerSize.observe(byId("top"));
}

export function removeControls(): void {
  headerSize.disconnect();
  for (const control of document.querySelectorAll(`${ON_PAGE}, #admin-bar .edit-only`)) control.remove();
  switchOn();
}
