import { badRequest, requestCountry } from "../../core/html";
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

export function toCheckout(checkoutUrl: string | null): Response {
  if (!checkoutUrl) return badRequest("We couldn’t open the payment page. Please try again.", 502);
  return new Response(null, { status: 303, headers: { location: checkoutUrl } });
}
