import { photoCount, raw, type SafeHtml } from "./html";
import { Layout, renderPage } from "./layout";

// What only a guest who is already allowed in may see on the join screen.
export type JoinDetails = { date: string; photos: number; cover: string | null; note: string | null };

const JOIN_CSS = `
body.event.join > .event-cover { aspect-ratio: 16 / 9; }
body.join .join-note { margin: var(--space-sm) max(var(--space-md), calc((100% - var(--photos)) / 2)) 0; font-size: 0.8125rem; line-height: 1.3; overflow-wrap: anywhere; }
body.join main { max-width: 24rem; margin: 0 auto; padding: var(--space-sm) var(--space-md); }
body.join main > p { margin: var(--space-sm) 0 0; }
body.join .join-privacy { margin: 0.25rem 0 0; font-size: 0.8125rem; line-height: 1.3; opacity: 0.7; }
body.join main form { border: 0; padding: 0; margin: var(--space-sm) 0 0; text-align: left; }
`;

// One layout for the three screens before a guest is in. Without `details` it shows only a title.
export function joinScreen(look: { title: string; head: SafeHtml }, lead: string, form: SafeHtml,details: JoinDetails | null, status = 200): Promise<Response> {
  const lines = (details?.note ?? "").split(/\r?\n/);
  return renderPage(
    <Layout title={look.title} bodyClass="event join" css={JOIN_CSS} head={raw(look.head)}>
      <header id="top">
        <h1>{look.title}</h1>
        {details ? (
          <>
            <span id="counter" role="img" aria-label={photoCount(details.photos)}>
              {String(details.photos).padStart(3, "0")}
            </span>
            <p id="dateline">{details.date}</p>
          </>
        ) : null}
      </header>
      {details?.cover ? <img class="event-cover" src={details.cover} alt="" /> : null}
      {details?.note ? (
        <p class="join-note">
          {lines.map((line, i) => (
            <>
              {i > 0 ? <br /> : null}
              {line}
            </>
          ))}
        </p>
      ) : null}
      <main>
        <p>{lead}</p>
        {raw(form)}
      </main>
    </Layout>,
    status,
  );
}
