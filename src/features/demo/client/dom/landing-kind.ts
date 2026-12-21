import type { SampleKind } from "../../sample-kinds";
import { isInSample, photoAt, type LandingSample, type LandingSamples } from "../../landing-sample";
import { addressFor, sampleFor } from "../_landing-kind";

const KIND_CHANGED = "landing:kind";

const samples: LandingSamples = JSON.parse(document.querySelector<HTMLTemplateElement>("#landing-samples")?.content.textContent ?? "{}");

export function chosenSample(): LandingSample {
  return sampleFor(samples, document.body.dataset.kind);
}

export function allSamples(): LandingSample[] {
  return Object.values(samples);
}

export function onKindChange(show: (sample: LandingSample) => void): void {
  document.addEventListener(KIND_CHANGED, () => show(chosenSample()));
}

function all<T extends HTMLElement>(selector: string): NodeListOf<T> {
  return document.querySelectorAll<T>(selector);
}

function dressPage(sample: LandingSample): void {
  for (const lead of all(".hero .lead")) lead.textContent = sample.lead;
  for (const words of all("[data-say]")) words.textContent = sample.words[words.dataset.say ?? ""] ?? "";
  for (const photo of all<HTMLImageElement>("img[data-photo]")) photo.src = photoAt(sample, photo.dataset.photo ?? "");
  for (const tile of all("[data-place]")) tile.hidden = !isInSample(sample, Number(tile.dataset.place));
  for (const link of all<HTMLAnchorElement>('a[href^="/demo"]')) link.href = sample.demo;
  for (const place of all("[data-code]")) {
    const code = new Image();
    code.src = sample.qr;
    code.alt = "";
    place.replaceChildren(code);
  }
}

export function chooseKind(kind: string): void {
  const chosen: SampleKind = sampleFor(samples, kind).kind;
  if (chosen === document.body.dataset.kind) return;
  document.body.dataset.kind = chosen;
  history.replaceState(history.state, "", addressFor(location.href, chosen));
  dressPage(chosenSample());
  document.dispatchEvent(new CustomEvent(KIND_CHANGED));
}
