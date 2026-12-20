export function isAgentOn(env: Env): boolean {
  return env.FEATURE_FLAG_AI === "on";
}
