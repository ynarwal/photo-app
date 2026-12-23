import type { CompanySite } from "../core/queries";
import { APP_NAME } from "../core/html";
import { infoPage } from "./info-page";
import { FREE_LIMIT } from "../features/plans";
import { PRIVACY_CONTACT } from "./privacy";

const REFUND_DAYS = 14;
export const TERMS_UPDATED = "22 Dec 2026";

export function termsPage(company: CompanySite | null = null, isHost = false): Promise<Response> {
  return infoPage({
    company,
    isHost,
    title: "Terms",
    updated: TERMS_UPDATED,
    lead: "By hosting an event or adding to one, you agree to these few rules.",
    children: (
      <>
        <h2>The service</h2>
        <p>{APP_NAME} is offered as is. We do our best to keep it running, but we can’t promise it will always work. Download your photos before the event expires.</p>

        <h2>Prices and payment</h2>
        <p>
          An event is free while up to {FREE_LIMIT} guests add photos or notes. For more guests, the host pays once for that event, at the price shown before paying. There is no subscription, and
          guests never pay. Payments go through Stripe, so we never see a card number.
        </p>

        <h2>Refunds</h2>
        <p>
          Changed your mind? Email us within {REFUND_DAYS} days of paying and we’ll refund you in full, as long as no more than {FREE_LIMIT} guests have added photos or notes to the event. If
          something we did stopped your event from working, email us at any time. A pack of events can be refunded in full within {REFUND_DAYS} days of paying, as long as none of its events have been
          used. A gift never expires. Until it is used, the person who paid for it can email us at any time for a full refund. None of this limits the rights you have by law.
        </p>

        <h2>Hosts and their link</h2>
        <p>Anyone with the event link can view and add photos, unless the host limits who can get in or who can add. Hosts are responsible for who they share the link with.</p>

        <h2>What may be uploaded</h2>
        <ul>
          <li>No illegal content.</li>
          <li>No content that shows people against their will.</li>
        </ul>

        <h2>Deleting</h2>
        <p>
          The host can delete anything in their event. Events and their photos are deleted for good after the event expires. See <a href="/privacy">Privacy</a> for the details.
        </p>

        <h2>Contact</h2>
        <p>
          For help, a refund or anything else, email <a href={`mailto:${PRIVACY_CONTACT}`}>{PRIVACY_CONTACT}</a>.
        </p>
      </>
    ),
  });
}
