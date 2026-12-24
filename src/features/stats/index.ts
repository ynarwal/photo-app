import type { Feature } from "../../core/feature";

export { eventCounts, eventCountsStatement, eventStats } from "./queries";
export { StatsCard, type EventCounts, type EventStats } from "./views";

export const stats: Feature = {
  name: "stats",
};
