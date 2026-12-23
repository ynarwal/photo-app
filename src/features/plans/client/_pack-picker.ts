export type Discount = { from: number; percent: number };

export function movedBy(place: number, by: number, last: number): number {
  return Math.max(0, Math.min(last, place + by));
}

// The biggest discount this many events reaches.
export function reachedDiscount<T extends Discount>(events: number, discounts: T[]): T | undefined {
  return discounts.filter(({ from }) => events >= from).at(-1);
}

export function sliderText(events: number, percent: number): string {
  return `${events} events, ${percent}% off`;
}
