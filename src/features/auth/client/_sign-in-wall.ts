const EMAIL_MOSTLY_TYPED = 0.8;
const USUAL_EMAIL_LENGTH = 25;
const CODE_LENGTH = 6;

// The last photos wait for an address that could work, so a long unfinished one doesn't look done.
export function emailProgress(typed: string, isValid: boolean): number {
  const isComplete = isValid && typed.includes(".");
  if (isComplete) return 1;
  return Math.min(EMAIL_MOSTLY_TYPED, typed.length / USUAL_EMAIL_LENGTH);
}

export function codeProgress(typed: string): number {
  return Math.min(1, typed.replace(/\D/g, "").length / CODE_LENGTH);
}

export function photosDeveloped(from: number, to: number, progress: number): number {
  return from + Math.round((to - from) * progress);
}
