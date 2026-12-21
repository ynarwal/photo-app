export function isSmallCopiesFirstOn(env: Env): boolean {
  return env.FEATURE_FLAG_SMALL_COPIES_FIRST === "on";
}
