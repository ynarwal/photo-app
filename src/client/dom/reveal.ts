import { find } from "./find";
import { friendlyTime, reloadWaitMs } from "../_reveal-time";

function localInputValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function refresh() {
  for (const el of document.querySelectorAll<HTMLTimeElement>("time[data-reveal-time]")) el.textContent = friendlyTime(new Date(el.dateTime), new Date());
  for (const input of document.querySelectorAll<HTMLInputElement>("input[name=reveal_local][data-reveal-at]")) {
    if (!input.defaultValue) input.defaultValue = localInputValue(Number(input.dataset.revealAt));
  }
}

function afterReveal(at: number, then: () => void) {
  const wait = reloadWaitMs(at, Date.now());
  if (wait === 0) return then();
  setTimeout(() => afterReveal(at, then), wait);
}

function showTimeField(form: HTMLFormElement, isTimed: boolean) {
  find(form, ".reveal-time").hidden = !isTimed;
  find(form, "input[name=reveal_local]", HTMLInputElement).required = isTimed;
}

document.addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement;
  const form = input.closest<HTMLFormElement>("form.reveal");
  if (!form || input.name !== "reveal") return;
  const isTimed = input.value === "at";
  showTimeField(form, isTimed);
  if (isTimed) return find(form, "input[name=reveal_local]", HTMLInputElement).focus();
  form.requestSubmit();
});

// A failed save resets the form to the saved choice. The event fires before the fields change, so wait a tick.
document.addEventListener("reset", (e) => {
  const form = e.target;
  if (!(form instanceof HTMLFormElement) || !form.matches("form.reveal")) return;
  setTimeout(() => {
    showTimeField(form, find(form, "input[name=reveal]:checked", HTMLInputElement).value === "at");
    refresh();
  });
});

// Captured, so it runs before the settings card's in-place save reads the form.
document.addEventListener(
  "submit",
  (e) => {
    const form = e.target as HTMLFormElement;
    if (!form.matches("form.reveal")) return;
    const ms = new Date(find(form, "input[name=reveal_local]", HTMLInputElement).value).getTime();
    find(form, "input[name=reveal_at]", HTMLInputElement).value = Number.isNaN(ms) ? "" : String(ms);
  },
  true,
);

document.addEventListener("settings-refreshed", () => {
  refresh();
  for (const form of document.querySelectorAll<HTMLFormElement>("form.reveal")) showTimeField(form, find(form, "input[name=reveal]:checked", HTMLInputElement).value === "at");
});

const slideshowRevealAt = document.documentElement.dataset.revealAt;
if (slideshowRevealAt) afterReveal(Number(slideshowRevealAt), () => location.reload());

// The waiting card reloads when the host changes the setting, so the slideshow comes back or the new time shows.
const feedUrl = document.documentElement.dataset.feed;
if (feedUrl) {
  const shownMode = document.documentElement.dataset.revealMode;
  const shownAt = slideshowRevealAt ?? "";
  setInterval(async () => {
    try {
      const res = await fetch(feedUrl, { cache: "no-store" });
      if (!res.ok) return;
      const { reveal, revealed } = (await res.json()) as { reveal: { mode: string; at?: number }; revealed: boolean };
      const isChanged = revealed || reveal.mode !== shownMode || String(reveal.at ?? "") !== shownAt;
      if (isChanged) location.reload();
    } catch {}
  }, 20000);
}

const band = document.getElementById("reveal");
const bandRevealAt = band?.querySelector<HTMLTimeElement>("time[data-reveal-time]");
if (band && bandRevealAt) afterReveal(new Date(bandRevealAt.dateTime).getTime(), () => { band.hidden = true; });

refresh();
setInterval(refresh, 30000);

export {};
