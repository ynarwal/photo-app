import { createHmac } from "node:crypto";
import { BASE_URL, STRIPE_WEBHOOK_SECRET } from "./worker";

// Sends a webhook signed the way Stripe signs it, and says how the app answered.
export async function sendStripeEvent(event: object): Promise<number> {
  const body = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", STRIPE_WEBHOOK_SECRET).update(`${timestamp}.${body}`).digest("hex");
  return (await fetch(`${BASE_URL}/stripe/webhook`, { method: "POST", headers: { "stripe-signature": `t=${timestamp},v1=${signature}` }, body })).status;
}
