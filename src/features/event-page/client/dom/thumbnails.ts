import { byId } from "../../../../client/dom/find";
import { afterThumbFailed } from "../_thumb-retry";

const LATER_MS = 20_000;

// The picture the phone showed while uploading stays behind a guest's own new tile until the server's thumbnail loads.
export function keepPhoneCopy(figure: HTMLElement, preview: string): void {
  const button = figure.querySelector<HTMLElement>("button.open");
  const hasThumb = button?.querySelector("img.thumb") != null;
  if (!button || !hasThumb || !preview) {
    if (preview) URL.revokeObjectURL(preview);
    return;
  }
  button.dataset.phoneCopy = preview;
  button.style.background = `center / cover no-repeat url("${preview}")`;
}

function phoneCopyOf(img: HTMLImageElement): HTMLElement | null {
  return img.closest<HTMLElement>("button[data-phone-copy]");
}

function dropPhoneCopy(button: HTMLElement): void {
  URL.revokeObjectURL(button.dataset.phoneCopy ?? "");
  delete button.dataset.phoneCopy;
  button.style.background = "";
}

// Fade in only thumbnails that took a while to arrive; cached ones show at once.
function thumbLoaded(img: HTMLImageElement): void {
  const entry = performance.getEntriesByName(img.currentSrc)[0];
  if (entry && entry.duration > 50) img.classList.add("fade");
  img.classList.add("loaded");
  const button = phoneCopyOf(img);
  if (button) dropPhoneCopy(button);
}

function thumbFailed(img: HTMLImageElement): void {
  const tries = Number(img.dataset.r || 0);
  const step = afterThumbFailed({ tries, isOnline: navigator.onLine, hasPhoneCopy: phoneCopyOf(img) !== null });
  if (step === "give-up") {
    img.classList.add("loaded");
    return;
  }
  const retry = () => {
    img.dataset.r = String(tries + 1);
    img.src = `${img.getAttribute("src")!.split("?")[0]}?r=${tries + 1}`;
  };
  if (step === "retry-when-online") addEventListener("online", retry, { once: true });
  else setTimeout(retry, step === "retry-soon" ? 3000 : LATER_MS);
}

// Load and error don't bubble, so listen while they travel down to the thumbnail.
function onThumbEvent(e: Event): void {
  const img = e.target;
  const isThumb = img instanceof HTMLImageElement && img.classList.contains("thumb");
  if (!isThumb) return;
  if (e.type === "load") thumbLoaded(img);
  else thumbFailed(img);
}

// Left alone, browsers load a lazy thumbnail about one screen ahead, and a quick scroll outruns that.
const LOAD_AHEAD_SCREENS = 3;
const aheadWatcher = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      aheadWatcher.unobserve(target);
      const thumb = target.querySelector<HTMLImageElement>("img.thumb");
      if (thumb) thumb.loading = "eager";
    }
  },
  { rootMargin: `${LOAD_AHEAD_SCREENS * 100}% 0px` },
);

function loadAhead(nodes: Iterable<Node>): void {
  for (const node of nodes) if (node instanceof HTMLElement && node.tagName === "FIGURE") aheadWatcher.observe(node);
}

function loadGridAhead(grid: HTMLElement): void {
  loadAhead(grid.children);
  const newTiles = new MutationObserver((changes) => {
    for (const change of changes) loadAhead(change.addedNodes);
  });
  newTiles.observe(grid, { childList: true });
}

export function watchThumbnails(): void {
  const start = () => loadGridAhead(byId("grid"));
  const areOthersHeldBack = document.documentElement.hasAttribute("data-photos");
  if (areOthersHeldBack) addEventListener("rest-of-photos", start, { once: true });
  else start();
  document.addEventListener("load", onThumbEvent, true);
  document.addEventListener("error", onThumbEvent, true);
  // Thumbnails that finished before this script ran have already fired their events.
  for (const img of document.querySelectorAll<HTMLImageElement>("#grid img.thumb")) {
    if (!img.complete) continue;
    if (img.naturalWidth > 0) img.classList.add("loaded");
    else thumbFailed(img);
  }
}
