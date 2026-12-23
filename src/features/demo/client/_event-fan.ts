const MOST_CARDS = 10;
const SMALLEST_TAP_PX = 44;
// The cards' centres are spread over this much of the fan, as in FAN_CSS.
const SPREAD = 0.72;

// As many cards as leave each one enough showing to tap, so a phone gets fewer.
export function cardsShown(bought: number, fanWidth: number): number {
  const fitting = Math.floor((fanWidth * SPREAD) / SMALLEST_TAP_PX) + 1;
  return Math.min(bought, MOST_CARDS, Math.max(fitting, 3));
}

export function useOf(isUsed: boolean): string {
  return isUsed ? "Used" : "Ready";
}

// The words follow the number of events left, which is set apart in its own type.
export function wordsAfterLeft(bought: number, used: number): string {
  return used === 0 ? " events, ready to use" : ` of ${bought} left to use`;
}
