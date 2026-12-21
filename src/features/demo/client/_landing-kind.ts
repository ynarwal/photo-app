import { KIND_PATHS, type LandingSample, type LandingSamples } from "../landing-sample";
import type { SampleKind } from "../sample-kinds";

export function sampleFor(samples: LandingSamples, kind: string | undefined): LandingSample {
  return Object.values(samples).find((sample) => sample.kind === kind) ?? samples.wedding;
}

export function addressFor(address: string, kind: SampleKind): string {
  const url = new URL(address);
  url.searchParams.delete("for");
  url.pathname = kind === "wedding" ? "/" : KIND_PATHS[kind];
  return url.href;
}

export function isKindPage(path: string): boolean {
  return Object.values(KIND_PATHS).includes(path);
}
