export type ThumbFailure = { tries: number; isOnline: boolean; hasPhoneCopy: boolean };
export type ThumbNextStep = "retry-soon" | "retry-when-online" | "retry-later" | "give-up";

// What to do after a grid thumbnail fails to load. A guest's own upload still shows the phone's copy, so it never gives up.
export function afterThumbFailed({ tries, isOnline, hasPhoneCopy }: ThumbFailure): ThumbNextStep {
  if (tries === 0) return "retry-soon";
  if (hasPhoneCopy) return isOnline ? "retry-later" : "retry-when-online";
  const isGivingUp = tries > 1 || isOnline;
  return isGivingUp ? "give-up" : "retry-when-online";
}
