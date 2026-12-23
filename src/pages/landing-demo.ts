import { SHARE_ORIGIN, escapeHtml, formatEventDate, trusted } from "../core/html";
import { HERO_LEAD, KIND_PAGES } from "./landing-copy";
import { SAMPLES, demoPath, isInSample, photoAt, sampleEvent, type LandingSample, type LandingSamples, type SampleKind } from "../features/demo";

const PAID_TAG = `<span class="paid-tag">Paid</span>`;
const GRID_PHOTO_COUNT = 12;
const PHOTOS_TO_SEND = 4;

function andList([first, second, third]: [string, string, string]): string {
  return `${first}, ${second} and ${third}`;
}

function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function landingSample(kind: SampleKind): LandingSample {
  const { gap, photos, firstTen, lookers, guestbook } = SAMPLES[kind];
  const event = sampleEvent(kind);
  const base = `/e/${event.share_token}`;
  const date = formatEventDate(event.event_date);
  const demo = demoPath(kind);
  const sender = photos[0].guest;
  const { ledes, questions } = KIND_PAGES[kind];
  return {
    kind,
    name: event.name,
    date,
    gap: `${gap} Drop yours in.`,
    lead: kind === "wedding" ? HERO_LEAD : KIND_PAGES[kind].lead,
    photos: photos.map(({ id, guest }) => ({ src: `${base}/photos/${id}`, guest })),
    wide: photos.flatMap((photo, index) => (photo.shape === "wide" ? [index] : [])).slice(0, PHOTOS_TO_SEND),
    words: {
      name: event.name,
      date,
      link: `${SHARE_ORIGIN.replace(/^https?:\/\//, "")}${demo}`,
      sender,
      "sender-phone": `${sender}’s phone`,
      "grid-count": String(Math.min(photos.length, GRID_PHOTO_COUNT)).padStart(3, "0"),
      lookers: `${capitalised(andList(lookers))} are just looking. They don’t count.`,
      ...Object.fromEntries(lookers.map((looker, i) => [`looker-${i}`, looker.replace("the ", "").charAt(0).toUpperCase()])),
      ...Object.fromEntries(firstTen.map((guest, i) => [`guest-${i}`, guest])),
      voice: guestbook.voice,
      ...Object.fromEntries(guestbook.notes.flatMap(({ guest, body }, i) => [[`note-${i}-guest`, guest], [`note-${i}`, body]])),
      ...Object.fromEntries(Object.entries(ledes).map(([section, lede]) => [`lede-${section}`, lede])),
      ...Object.fromEntries(questions.flatMap(([question, answer], i) => [[`question-${i}`, question], [`answer-${i}`, answer]])),
    },
    demo,
    qr: `${base}/qr.svg`,
  };
}

export function samplesData(): string {
  const samples: LandingSamples = { wedding: landingSample("wedding"), birthday: landingSample("birthday"), race: landingSample("race"), conference: landingSample("conference"), trip: landingSample("trip"), work: landingSample("work"), street: landingSample("street") };
  return `<template id="landing-samples">${escapeHtml(JSON.stringify(samples))}</template>`;
}

// Anything marked this way changes with the kind of event, in src/features/demo/client/dom/landing-kind.ts.
export function say(sample: LandingSample, words: string, tag = "span", className = ""): string {
  const text = sample.words[words];
  if (text === undefined) throw new Error(`The landing sample has no words called ${words}`);
  return `<${tag}${className && ` class="${className}"`} data-say="${words}">${escapeHtml(text)}</${tag}>`;
}

export function samplePhoto(sample: LandingSample, spot: string): string {
  return `<img data-photo="${spot}" src="${photoAt(sample, spot)}" alt="" loading="lazy">`;
}

type DemoHeading = { name: string; title: string; lede: string; isPaid?: boolean };

export function demoHeading({ name, title, lede, isPaid = false }: DemoHeading): string {
  return `<h2 id="${name}-title">${title}</h2>
<p class="lede">${isPaid ? PAID_TAG : ""}${lede}</p>`;
}

export function planTag(isPaid: boolean): string {
  return isPaid ? PAID_TAG : `<span class="free-tag">Free</span>`;
}

function photoTile(sample: LandingSample, place: number, attributes: string): string {
  return `<figure data-place="${place}"${attributes}${isInSample(sample, place) ? "" : " hidden"}>${samplePhoto(sample, `${place}/thumb`)}</figure>`;
}

type EventScreen = { count: string; notice?: string; tileAttributes?: (place: number) => string };

export function eventScreen(sample: LandingSample, { count, notice = "", tileAttributes = () => "" }: EventScreen): string {
  const photos = Array.from({ length: GRID_PHOTO_COUNT }, (_, place) => photoTile(sample, place, tileAttributes(place)));
  return `<div class="page">
<div class="top">${say(sample, "name", "b")}${say(sample, "date", "p", "dateline")}<span class="live-dot"></span>${count}<span class="count-word">photos</span></div>
<div class="track"><span class="tab" aria-pressed="true">All photos</span><span class="tab" aria-pressed="false">Mine</span></div>
${notice}<div class="photos">${photos.join("")}</div>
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
