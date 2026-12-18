import type { SampleKind } from "../../sample-kinds";
import type { LandingSample, LandingSamples } from "../../landing-sample";
import { addressFor, sampleFor } from "../_landing-kind";

const KIND_CHANGED = "landing:kind";

const samples: LandingSamples = JSON.parse(document.querySelector<HTMLTemplateElement>("#landing-samples")?.content.textContent ?? "{}");

export function chosenSample(): LandingSample {
  return sampleFor(samples, document.body.dataset.kind);
}

export function otherSamples(): LandingSample[] {
  const chosen = chosenSample();
  return Object.values(samples).filter((sample) => sample !== chosen);
}

export function onKindChange(show: (sample: LandingSample) => void): void {
  document.addEventListener(KIND_CHANGED, () => show(chosenSample()));
}

export function chooseKind(kind: string): void {
  const chosen: SampleKind = sampleFor(samples, kind).kind;
  if (chosen === document.body.dataset.kind) return;
  document.body.dataset.kind = chosen;
  history.replaceState(history.state, "", addressFor(location.href, chosen));
  document.dispatchEvent(new CustomEvent(KIND_CHANGED));
}
