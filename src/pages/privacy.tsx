import type { CompanySite } from "../core/queries";
import { EXTENSION_DAYS, FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../core/kept-days";
import { infoPage } from "./info-page";

export const PRIVACY_UPDATED = "31 Dec 2026";
export const PRIVACY_CONTACT = EMAIL_FROM;

export function privacyPage(company: CompanySite | null = null, isHost = false): Promise<Response> {
  return infoPage({
    company,
    isHost,
    title: "Privacy",
    updated: PRIVACY_UPDATED,
    lead: "Hosts trust this app with their guests’ photos. Here is what happens to them.",
    children: (
      <>
        <h2>What we store</h2>
        <ul>
          <li>
            For each event: its name, its dates (including the last day, if the host set one) and the host’s time zone. We use the time zone only to send the host’s emails at the right local time,
            and it is deleted with the event.
          </li>
          <li>For each host: their email address.</li>
          <li>For each guest: the name they type in, which is shown next to what they add.</li>
          <li>A guest’s email address, if the host invites them by email or they ask to be emailed about new photos.</li>
          <li>The photos guests upload, and the thumbnails we make from them.</li>
          <li>Where each photo was taken, if the host turns that on and the guest’s phone shares it.</li>
          <li>Likes, comments, and guestbook notes (written or voice).</li>
          <li>For each payment: the amount, what it was for and Stripe’s reference for it. Never a card number.</li>
          <li>
            For each pack of events a host buys: their email address, and which events they used it on. We keep this after those events are deleted, so we know how many are left. If they saved a logo and
            colour while the app offered that, we still have them but no longer use them.
          </li>
          <li>
            For each event given as a gift: the email address of the person it’s for, the giver’s name and note, and which event it was used on. We keep this after that event is deleted. Stripe holds
            the giver’s email address and card details, not us.
          </li>
          <li>Feedback you send us from the feedback page, and your email address if you leave it for a reply. We also keep the internet address it came from, apart from the note and for about a day at most, to stop floods of messages.</li>
        </ul>

        <h2>Who can see your photos</h2>
        <p>
          Only people who have the event link. Without it, nobody can see an event, its photos or its thumbnails. If the host adds a password, guests need the link and the password. If the host makes
          the event invite-only, only invited guests get in.
        </p>

        <h2>Details inside a photo</h2>
        <p>
          Phones can save details inside a photo, such as when and where it was taken. We keep most photos exactly as they were uploaded, so anyone who can download the original may be able to see
          those details. To keep a place private, remove the location from the photo before you add it.
        </p>

        <h2>Photo locations</h2>
        <p>
          The host of a paid event can save where new photos were taken, so they can go on a map. It is off unless the host turns it on. When it is on, guests are told on the event page before they
          upload. A photo’s location is saved only if the guest’s phone stored it in the photo. It is deleted with the event.
        </p>

        <h2>AI photo check</h2>
        <p>
          A host can have new photos checked for anything inappropriate. It is off unless the host turns it on. Then an AI model run by Cloudflare checks a small copy of each new photo guests add.
          Cloudflare doesn’t keep it or train on it.
        </p>

        <h2>AI assistant for hosts</h2>
        <p>
          When a host asks the AI assistant to set up or change an event, an AI model run by Cloudflare reads what the host typed, the event’s settings and how many photos and guests it has. It
          doesn’t see photos, guests’ names or anything guests write.
        </p>

        <h2>Finding photos you’re in</h2>
        <p>
          A host can let guests find the photos they’re in. It is off unless the host turns it on, and a guest uses it only by taking a selfie. Their own phone then looks at every face in the event’s
          photos they can already open, keeps the ones that look like them and forgets the rest. The selfie and the face data stay on that phone: we never receive them. So a long check can carry on
          later, the phone keeps the numbers that describe the guest’s own face and which photos it has checked and found, for that event only. It never keeps the selfie or anyone else’s face. We only
          store that the guest turned it on. Turning it off deletes that and everything the phone kept, and if the host turns it off, the phone deletes it on the next visit.
        </p>

        <h2>Analytics and ads</h2>
        <p>Nothing goes to analytics or ad services. We don’t track you across sites and we don’t sell your data.</p>

        <h2>Payments</h2>
        <p>
          When a host pays for a bigger event, they pay on Stripe’s own page. We send Stripe the host’s email address, the size of the event and the price. Stripe collects the card details and handles
          them under its own privacy policy. Someone giving an event as a gift pays on Stripe’s page too, and types their own email address there. We send Stripe the size of the event, the price, the
          email address of the person it’s for, and the giver’s name and note. Guests never pay, so nothing about them goes to Stripe.
        </p>

        <h2>Email</h2>
        <p>We send sign-in links and event emails through Resend. Resend sees the address it is sending to and the message. Feedback you send us reaches our inbox the same way.</p>

        <h2>Notifications</h2>
        <p>
          Hosts and guests can turn on notifications about new photos for each phone or computer they use. We then keep the address their browser gives us for that device until they turn it off or the
          event is deleted. The message goes through the browser maker’s own service (Google, Apple, Mozilla or Microsoft), encrypted so only that device can read it. It gives the event’s name and how
          many photos arrived, never a photo or a guest’s name.
        </p>

        <h2>How long we keep things</h2>
        <p>
          A free event and its photos are deleted for good {FREE_KEPT_DAYS} days after its last day, and a paid event {PAID_KEPT_DAYS} days after. The days count from when the event was created if that is
          later, or if its date is more than two years ahead. A host can extend a paid event once, by {EXTENSION_DAYS} days. Events made or paid for before we shortened these times keep the later date they were given. If the host changes an event’s date, the day it is deleted moves with it, earlier or later. Our record of a payment is deleted with its event. Records of packs and gifts are kept, so a used one stays used. Feedback is kept until you ask us to delete it. Stripe keeps its own. Hosts get warning emails first, so
          they can download everything.
        </p>

        <h2>Deleting sooner</h2>
        <p>
          Hosts can delete any photo from the event page at any time, or the whole event and its photos from the event’s settings. If you can’t sign in, email{" "}
          <a href={`mailto:${PRIVACY_CONTACT}`}>{PRIVACY_CONTACT}</a> from the host’s address and name the event.
        </p>
      </>
    ),
  });
}
