// A new guest's page has no "Photos I'm in" tab. Once they give their name, this brings the tab, its section and its script.

import { byId, find } from "../../../client/dom/find";

const later = byId("found-later");

async function bringTab(): Promise<void> {
  const response = await fetch(`/e/${later.dataset.token}/faces`).catch(() => null);
  if (!response?.ok) return;
  const parts = new DOMParser().parseFromString(await response.text(), "text/html");
  const sheet = find(parts, "#selfie-sheet", HTMLDialogElement);
  // A script that was parsed never runs once moved, so the page gets a new one.
  const script = document.createElement("script");
  script.type = "module";
  script.src = find(parts, "script[src]", HTMLScriptElement).src;
  document.querySelector('#tabs .tab[data-album="mine"]')?.after(find(parts, "#found-tab"));
  later.replaceWith(find(parts, "#found"), sheet, script);
  sheet.dispatchEvent(new Event("sheet-added", { bubbles: true }));
}

document.addEventListener("guest-named", () => void bringTab(), { once: true });
