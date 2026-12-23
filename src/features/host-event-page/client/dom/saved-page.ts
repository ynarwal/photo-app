import { byId, find } from "../../../../client/dom/find";

function swap(selector: string, header: HTMLElement, saved: HTMLElement): void {
  const now = header.querySelector(selector);
  const next = saved.querySelector(selector);
  if (now && next) now.replaceWith(next);
}

function showHeader(page: Document): void {
  const header = byId("top");
  const saved = find(page, "#top");
  for (const name of ["has-cover", "has-logo"]) header.classList.toggle(name, saved.classList.contains(name));
  for (const old of header.querySelectorAll("#cover-open, .band-logo")) old.remove();
  header.prepend(...saved.querySelectorAll("#cover-open, .band-logo"));
  swap("h1", header, saved);
  swap("#dateline", header, saved);
}

function showColour(page: Document): void {
  document.getElementById("wrapper-colour")?.remove();
  const colour = page.getElementById("wrapper-colour");
  if (colour) document.head.append(colour);
}

function showStrips(page: Document): void {
  const toolbar = byId("toolbar");
  while (toolbar.previousElementSibling) toolbar.previousElementSibling.remove();
  const strips: Element[] = [];
  for (let strip = find(page, "#toolbar").previousElementSibling; strip; strip = strip.previousElementSibling) strips.unshift(strip);
  toolbar.before(...strips);
}

function showNote(page: Document): void {
  document.getElementById("welcome")?.remove();
  const note = page.getElementById("welcome");
  if (note) byId("roll").prepend(note);
}

function showLikes(page: Document): void {
  const saved = find(page, "#grid");
  const hasLikes = saved.querySelector(".like") !== null;
  const grid = byId("grid");
  if (!hasLikes) return grid.querySelectorAll(".like").forEach((like) => like.remove());
  for (const like of saved.querySelectorAll(".like")) {
    const id = like.closest("figure")?.querySelector<HTMLElement>("button.open")?.dataset.id;
    const figure = grid.querySelector(`button.open[data-id="${id}"]`)?.closest("figure");
    if (figure && !figure.querySelector(".like")) figure.append(like);
  }
}

// Shows what was saved on the page behind the sheets. The photos, counter and tabs stay, since the page's own script keeps those current.
export function showSavedPage(page: Document): void {
  document.title = page.title;
  showHeader(page);
  showColour(page);
  showStrips(page);
  showNote(page);
  showLikes(page);
}
