import { NOTE_ICON } from "../../icons";
import { formatEventDates, raw } from "../../core/html";
import { originFor } from "../../core/site";
import { SheetHeader } from "../../core/layout";
import type { OwnedEvent } from "../../core/host-session";

export type MessageEvent = {
  name: string;
  eventDate: string;
  endDate: string | null;
  link: string;
  justMe: boolean;
  passwordNeeded: boolean;
  inviteOnly: boolean;
};

export type ReadyMessage = { key: "invite" | "reminder" | "last-call" | "thank-you"; label: string; noun: string; text: string };

const LONG_DATE = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const PASSWORD_LINE = "Ask me for the password too.";
const SPOKEN_PASSWORD_LINE = "Ask us for the password.";

function longDate(isoDate: string): string {
  return LONG_DATE.format(new Date(`${isoDate}T00:00:00Z`)).replace(",", "");
}

function withPassword(text: string, event: MessageEvent, line = PASSWORD_LINE): string {
  return event.passwordNeeded ? `${text} ${line}` : text;
}

function nameAndDate({ name, eventDate, endDate }: MessageEvent): string {
  if (endDate === null) return `${name} on ${longDate(eventDate)}`;
  return `${name}, ${formatEventDates({ event_date: eventDate, end_date: endDate })}`;
}

function inviteText(event: MessageEvent): string {
  const when = nameAndDate(event);
  if (event.inviteOnly) return withPassword(`You’re invited to share photos from ${when}! You’ll get your personal link by email, so keep an eye on your inbox.`, event);
  if (event.justMe) return withPassword(`I’ll be sharing photos from ${when}. See them here, no app needed: ${event.link}`, event);
  return withPassword(`You’re invited to share photos from ${when}! Add yours here, no app needed: ${event.link}`, event);
}

function reminderText(event: MessageEvent): string {
  if (event.inviteOnly) return withPassword(`Today’s the day! Add your photos from ${event.name} with the personal link in your invite email.`, event);
  if (event.justMe) return withPassword(`Today’s the day! Follow the photos from ${event.name} here: ${event.link}`, event);
  return withPassword(`Today’s the day! Snap away at ${event.name} and add your photos here: ${event.link}`, event);
}

function lastCallText(event: MessageEvent): string {
  if (event.inviteOnly) return withPassword("Last call for photos! Open the link in your invite email and add your favourite shots from today before you go.", event, SPOKEN_PASSWORD_LINE);
  if (event.justMe) return withPassword(`Before you go, scan the QR code on your table to see all of today’s photos. ${event.link}`, event, SPOKEN_PASSWORD_LINE);
  return withPassword(`Last call for photos! Scan the QR code on your table and add your favourite shots from today, no app needed. ${event.link}`, event, SPOKEN_PASSWORD_LINE);
}

function thankYouText(event: MessageEvent): string {
  if (event.inviteOnly) return withPassword(`Thank you for celebrating with us! See and download every photo from ${event.name} with the personal link in your invite email.`, event);
  return withPassword(`Thank you for celebrating with us! See and download every photo from ${event.name} here: ${event.link}`, event);
}

export function readyMessages(event: MessageEvent): ReadyMessage[] {
  return [
    { key: "invite", label: "Before the event", noun: "invite", text: inviteText(event) },
    { key: "reminder", label: "On the day", noun: "reminder", text: reminderText(event) },
    { key: "last-call", label: "Last call, for the MC", noun: "last call", text: lastCallText(event) },
    { key: "thank-you", label: "After the event", noun: "thank-you", text: thankYouText(event) },
  ];
}

export const MESSAGES_CSS = `
#messages-sheet .sheet-header h3 { margin: 0; font: 600 20px/1.25 var(--font); }
#messages-sheet .msg { margin: var(--space-md) 0 0; padding: var(--space-md) 0 0; border-top: 1px solid var(--hairline); }
#messages-sheet .msg:first-of-type { border-top: 0; padding-top: 0; }
#messages-sheet .msg h3 { margin: 0 0 var(--space-xs); color: var(--muted); font: 600 13px/1.25 var(--font); letter-spacing: normal; }
#messages-sheet .msg p { margin: 0; font: 400 15px/1.6 var(--font); overflow-wrap: anywhere; }
#messages-sheet .msg .buttons { display: flex; gap: var(--space-sm); }
#messages-sheet .msg .buttons button { flex: 1; width: auto; min-height: 44px; margin-top: 12px; font-size: 15px; }
#messages-sheet .msg button[hidden] { display: none; }
#messages-sheet .msg-scroll { max-height: 70vh; overflow-y: auto; }
.vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

export function MessagesSheet({ event }: { event: MessageEvent }) {
  const messages = readyMessages(event);
  return (
    <dialog id="messages-sheet" class="sheet" aria-labelledby="messages-title">
      <SheetHeader>
        <h3 id="messages-title">Ready-made messages</h3>
      </SheetHeader>
      <div class="msg-scroll">
        {messages.map((m) => (
          <section class="msg" aria-labelledby={`msg-${m.key}-label`}>
            <h3 id={`msg-${m.key}-label`}>{m.label}</h3>
            <p id={`msg-${m.key}`}>{m.text}</p>
            <div class="buttons">
              <button type="button" class="secondary msg-copy" data-for={`msg-${m.key}`}>
                Copy<span class="vh"> {m.noun}</span>
              </button>
              <button type="button" class="secondary msg-share" data-for={`msg-${m.key}`} hidden>
                Share<span class="vh"> {m.noun}</span>
              </button>
            </div>
          </section>
        ))}
      </div>
    </dialog>
  );
}

export function MessagesButton() {
  return (
    <button type="button" class="secondary action" id="messages">
      {raw(NOTE_ICON)}
      Messages
    </button>
  );
}

export function messageEvent(event: OwnedEvent): MessageEvent {
  return {
    name: event.name,
    eventDate: event.event_date,
    endDate: event.end_date,
    link: `${originFor(event)}/e/${event.share_token}`,
    justMe: event.just_me === 1,
    passwordNeeded: event.protected === 1,
    inviteOnly: event.invite_only === 1,
  };
}
