// What counts as a control a finger can use. The measuring happens in the page; deciding happens here, so a unit test covers it.

export type MeasuredControl = {
  // How a person would find it in the code: its id, or its tag, class and words.
  control: string;
  name: string;
  tapWidth: number;
  tapHeight: number;
  // The element that gets a tap at its centre, or null when that is the control itself.
  coveredBy: string | null;
};

export type KnownException = { control: string; reason: string };

export const MIN_TARGET_PX = 44;
// Probing whole pixels misses part of one at each edge of a box that starts between two.
const PROBE_SLACK_PX = 1;

export function tapProblems(controls: MeasuredControl[], { isTouch, known = [] }: { isTouch: boolean; known?: KnownException[] }): string[] {
  const problems: string[] = [];
  for (const { control, name, tapWidth, tapHeight, coveredBy } of controls) {
    if (name.trim() === "") problems.push(`${control} has no accessible name`);
    if (coveredBy !== null) {
      problems.push(`${control} is covered by ${coveredBy} at its centre`);
      continue;
    }
    const isSmall = Math.min(tapWidth, tapHeight) < MIN_TARGET_PX - PROBE_SLACK_PX;
    const isKnown = known.some((exception) => exception.control === control);
    if (isTouch && isSmall && !isKnown) problems.push(`${control} takes taps on only ${tapWidth} by ${tapHeight}px, less than ${MIN_TARGET_PX} by ${MIN_TARGET_PX}px`);
  }
  return problems;
}
