import { escapeHtml, formatEventDate, trusted } from "../core/html";
import { sampleEvent, type SamplePhoto } from "../features/demo";

const PAID_TAG = `<span class="paid-tag">Paid</span>`;

type DemoHeading = { name: string; title: string; lede: string; isPaid?: boolean };

export function demoHeading({ name, title, lede, isPaid = false }: DemoHeading): string {
  return `<h2 id="${name}-title">${title}</h2>
<p class="lede">${isPaid ? PAID_TAG : ""}${lede}</p>`;
}

export function planTag(isPaid: boolean): string {
  return isPaid ? PAID_TAG : `<span class="free-tag">Free</span>`;
}

export function photoTile(photo: SamplePhoto, attributes = ""): string {
  return `<figure${attributes}><img src="/e/demo/photos/${photo.id}/thumb" alt="" loading="lazy"></figure>`;
}

type EventScreen = { count: number; photos: string; notice?: string };

export function eventScreen({ count, photos, notice = "" }: EventScreen): string {
  const event = sampleEvent();
  return `<div class="page">
<div class="top"><b>${escapeHtml(event.name)}</b><p class="dateline">${formatEventDate(event.event_date)}</p><span class="live-dot"></span><span class="counter">${String(count).padStart(3, "0")}</span><span class="count-word">photos</span></div>
<div class="track"><span class="tab" aria-pressed="true">All photos</span><span class="tab" aria-pressed="false">Mine</span></div>
${notice}<div class="photos">${photos}</div>
</div>`;
}

// Each demo's script loads when its section comes near the screen. If it can't load, the controls it needs stay hidden.
export const NEARBY_SCRIPTS = `<script>${trusted(`
(() => {
const sections = document.querySelectorAll("[data-nearby-script]");
const setScripted = (section, isScripted) => {
  section.toggleAttribute("data-scripted", isScripted);
  for (const control of section.querySelectorAll("[data-needs-script]")) control.hidden = !isScripted;
};
const load = (section) => import(section.dataset.nearbyScript).catch(() => setScripted(section, false));
const observer = "IntersectionObserver" in window && new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    observer.unobserve(entry.target);
    load(entry.target);
  }
}, { rootMargin: "800px 0px" });
for (const section of sections) {
  setScripted(section, true);
  if (observer) observer.observe(section);
  else load(section);
}
})();
`)}</script>`;
