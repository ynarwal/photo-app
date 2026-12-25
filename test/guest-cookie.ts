import { env } from "cloudflare:test";
import { guestIdSetCookie, rememberGuestIdSecret } from "../src/core/guest-id";
import { readGuestIdSecret } from "../src/core/guest-id/queries";

// The guest id cookie the event page would have given this guest: "guest_id_<token>=<id>.<signature>".
// Each test file has its own database and key, while the worker may still remember the last file's.
export async function signedGuestCookie(token: string, id: string): Promise<string> {
  rememberGuestIdSecret(await readGuestIdSecret(env));
  return (await guestIdSetCookie(env, { share_token: token }, id)).split(";")[0] ?? "";
}
