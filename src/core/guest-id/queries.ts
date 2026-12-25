// The key that signs guest ids, made by its migration. The event's own query usually brings it along instead.
export async function readGuestIdSecret(env: Env): Promise<string> {
  const secret = await env.DB.prepare("SELECT secret FROM signing_keys WHERE name = 'guest_id'").first("secret");
  if (typeof secret !== "string") throw new Error("The key that signs guest ids is missing");
  return secret;
}
