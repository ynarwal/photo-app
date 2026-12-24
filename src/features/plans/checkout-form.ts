import { badRequest, requestCountry } from "../../core/html";
import { messagePage } from "../../pages/not-found";
import { currencyFor, parseCurrency, type Currency } from "./tiers";

export function readForm(request: Request): Promise<FormData | null> {
  return request.formData().catch(() => null);
}

// A page from before local prices posts no currency, so it gets the one for the visitor's country.
export function checkoutCurrency(form: FormData | null, request: Request): Currency | null {
  const posted = form?.get("currency") ?? null;
  if (posted === null) return currencyFor(requestCountry(request));
  return parseCurrency(posted);
}

export function unknownCurrency(): Response {
  return badRequest("We can’t take payment in that currency. Please reload the page and try again.");
}

type WayBack = { path: string; label: string };

function paymentFailed(heading: string, explanation: string, back: WayBack): Response {
  const action = `<a class="home" href="${back.path}">${back.label}</a>`;
  return new Response(messagePage(heading, heading, explanation, action), { status: 502, headers: { "content-type": "text/html; charset=utf-8" } });
}

export function refundFailed(back: WayBack): Response {
  return paymentFailed("We couldn’t refund your pack", "Your events are still here. Try again in a moment.", back);
}

export function toCheckout(checkoutUrl: string | null, back: WayBack): Response {
  if (!checkoutUrl) return paymentFailed("We couldn’t open the payment page", "You haven’t been charged. Try again in a moment.", back);
  return new Response(null, { status: 303, headers: { location: checkoutUrl } });
}
