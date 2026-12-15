import type { Feature } from "../../core/feature";

export { eventStats } from "./queries";
export { StatsCard, type EventStats } from "./views";

export const stats: Feature = {
  name: "stats",
};
