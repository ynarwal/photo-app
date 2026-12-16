import { friendlyTime, reloadWaitMs } from "../_reveal-time";

function localInputValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function refresh() {
  for (const el of document.querySelectorAll<HTMLTimeElement>("time[data-reveal-time]")) el.textContent = friendlyTime(new Date(el.dateTime), new Date());
  for (const input of document.querySelectorAll<HTMLInputElement>("input[name=reveal_local][data-reveal-at]")) {
    if (!input.value) input.value = localInputValue(Number(input.dataset.revealAt));
  }
}

function afterReveal(at: number, then: () => void) {
  const wait = reloadWaitMs(at, Date.now());
  if (wait === 0) return then();
  setTimeout(() => afterReveal(at, then), wait);
}

document.addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement;
  const form = input.closest<HTMLFormElement>("form.reveal");
  if (!form || input.name !== "reveal") return;
  const local = form.querySelector<HTMLInputElement>("input[name=reveal_local]")!;
  const isTimed = input.value === "at";
  form.querySelector<HTMLElement>(".reveal-time")!.hidden = !isTimed;
  local.required = isTimed;
  if (isTimed) return local.focus();
  form.requestSubmit();
});

// Captured, so it runs before the settings card's in-place save reads the form.
document.addEventListener(
  "submit",
  (e) => {
    const form = e.target as HTMLFormElement;
    if (!form.matches("form.reveal")) return;
    const ms = new Date(form.querySelector<HTMLInputElement>("input[name=reveal_local]")!.value).getTime();
    form.querySelector<HTMLInputElement>("input[name=reveal_at]")!.value = Number.isNaN(ms) ? "" : String(ms);
  },
  true,
);

document.addEventListener("settings-refreshed", refresh);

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
