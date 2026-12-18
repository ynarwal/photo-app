import type { LandingSample, LandingSamples } from "../landing-sample";
import type { SampleKind } from "../sample-kinds";

export function sampleFor(samples: LandingSamples, kind: string | undefined): LandingSample {
  return Object.values(samples).find((sample) => sample.kind === kind) ?? samples.wedding;
}

export function addressFor(address: string, kind: SampleKind): string {
  const url = new URL(address);
  if (kind === "wedding") url.searchParams.delete("for");
  else url.searchParams.set("for", kind);
  return url.href;
}
