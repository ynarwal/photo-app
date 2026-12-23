import { byId, find } from "../../../../client/dom/find";
import { outlineBox, type Box } from "../_edit-event";

const GAP_PX = 4;

const switchedOff = new Set<HTMLElement>();
const headerSize = new ResizeObserver(outlineHeader);

function place(control: HTMLElement): void {
  const main = find(document, "main");
  const { place: spot, covers } = control.dataset;
  if (spot === "bar") return byId("admin-bar").append(control);
  if (spot === "under-header") return main.prepend(control);
  if (spot === "gap") return byId("grid").before(control);
  if (spot === "part") return document.querySelector(covers ?? "")?.append(control);
  document.body.append(control);
}

function fitOutline(control: HTMLElement): void {
  const header = byId("top");
  const pieces = [...header.querySelectorAll(control.dataset.outlines ?? "")].map((piece): Box => piece.getBoundingClientRect());
  const isRound = control.dataset.round !== undefined;
  const box = outlineBox(pieces, header.getBoundingClientRect(), { gap: GAP_PX, rowEnd: isRound ? null : byId("edit-done").getBoundingClientRect().right });
  control.hidden = box === null;
  if (!box) return;
  control.style.inset = `${box.top - header.clientTop}px auto auto ${box.left}px`;
  control.style.width = `${box.right - box.left}px`;
  control.style.height = `${box.bottom - box.top}px`;
}

function outlineHeader(): void {
  for (const control of document.querySelectorAll<HTMLElement>("#top [data-outlines]")) fitOutline(control);
}

// The photos, tabs and everything else that isn't being edited can't be tapped or reached with the keyboard.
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

export function showControls(served: ParentNode): void {
  for (const control of served.querySelectorAll<HTMLElement>(".edit-only")) place(control);
  switchOffTheRest();
  outlineHeader();
  headerSize.observe(byId("top"));
}

export function removeControls(): void {
  headerSize.disconnect();
  for (const control of document.querySelectorAll("body > .edit-only, #admin-bar .edit-only, main .edit-only, #top .edit-only")) control.remove();
  for (const element of switchedOff) element.inert = false;
  switchedOff.clear();
}
