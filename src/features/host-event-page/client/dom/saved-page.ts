import { byId, find } from "../../../../client/dom/find";

function swap(selector: string, header: HTMLElement, saved: HTMLElement): void {
  const now = header.querySelector(selector);
  const next = saved.querySelector(selector);
  if (now && next) now.replaceWith(next);
}

function showHeader(page: Document): void {
  const header = byId("top");
  const saved = find(page, "#top");
  header.classList.toggle("has-cover", saved.classList.contains("has-cover"));
  header.querySelector("#cover-open")?.remove();
  header.prepend(...saved.querySelectorAll("#cover-open"));
  swap("h1", header, saved);
  swap("#dateline", header, saved);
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

export function showSavedPage(page: Document): void {
  document.title = page.title;
  showHeader(page);
  showStrips(page);
  showNote(page);
  showLikes(page);
}
