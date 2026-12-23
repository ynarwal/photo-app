import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { sessionEmail } from "../../core/host-session";
import { requestCountry } from "../../core/html";
import { currencyFor, openGiftCheckout } from "../plans";
import { EMPTY_GIFT, giftPage } from "./views";

const GIFT_PATH = "/gift";

export const routes = new Hono<AppEnv>();

routes.get(GIFT_PATH, async (c) => {
  const isSent = c.req.query("sent") !== undefined;
  return giftPage(isSent ? { kind: "sent" } : EMPTY_GIFT, { currency: currencyFor(requestCountry(c.req.raw)), isHost: await isSignedIn(c.req.raw, c.env) });
});
routes.post(GIFT_PATH, (c) => startGift(c.req.raw, c.env));

async function isSignedIn(request: Request, env: Env): Promise<boolean> {
  return (await sessionEmail(request, env)) !== null;
}

async function startGift(request: Request, env: Env): Promise<Response> {
  const checkout = await openGiftCheckout(request, env);
  if (checkout.kind === "answered") return checkout.response;
  const { values, field, error, currency } = checkout;
  return giftPage({ kind: "form", values, refusal: { field, error } }, { currency, isHost: await isSignedIn(request, env) }, 400);
}
