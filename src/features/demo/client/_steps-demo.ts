import { frameCount } from "./_hero-demo";

const STAGES = ["scan", "name", "page", "pick", "sent"] as const;
export type Stage = (typeof STAGES)[number];

export function parseStage(value: string | undefined): Stage {
  return STAGES.find((stage) => stage === value) ?? "scan";
}

export function sentNews(photoCount: number): string {
  return `Your photo is in. The event has ${frameCount(photoCount).label}.`;
}
