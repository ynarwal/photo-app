import type { Visit } from "../_history-visit";

export function historyVisit(): Visit | undefined {
  return performance.getEntriesByType("navigation").find((entry) => entry instanceof PerformanceNavigationTiming);
}
