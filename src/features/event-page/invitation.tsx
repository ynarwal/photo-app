import { FREE_LIMIT } from "../plans";

// Drawn photos from the sample event, never this event's own.
const SAMPLE_PHOTOS = ["08", "01", "15"].map((number) => `/e/demo/photos/00000000-0000-4000-8000-0000000000${number}/thumb`);

// Both links open a new tab, so photos still uploading here carry on.
export function CreateEventInvitation({ isShown }: { isShown: boolean }) {
  return (
    <section id="create-event" class="needs-photos" hidden={!isShown} aria-labelledby="create-event-title">
      <div class="fan" aria-hidden="true">
        {SAMPLE_PHOTOS.map((src) => (
          <img src={src} alt="" width="72" height="72" loading="lazy" />
        ))}
      </div>
      <h2 id="create-event-title">Planning something too?</h2>
      <p>Make a page like this for your own event. It’s free for up to {FREE_LIMIT} guests.</p>
      <a class="start" href="/host/new" target="_blank" rel="noopener">
        Create an event
      </a>
      <a class="how" href="/" target="_blank" rel="noopener">
        See how it works
      </a>
    </section>
  );
}

export const INVITATION_CSS = `
#create-event { max-width: 24rem; margin: 0 auto; padding: 28px 20px var(--space-md); text-align: center; }
#create-event .fan { display: flex; justify-content: center; height: 88px; }
#create-event .fan img { box-sizing: border-box; width: 72px; height: 72px; margin: 0 -8px; object-fit: cover; border: 4px solid var(--print-white); box-shadow: 0 4px 12px rgba(0, 0, 0, 0.22); transform: translateY(6px) rotate(-9deg); }
#create-event .fan img:nth-child(2) { z-index: 1; transform: none; }
#create-event .fan img:nth-child(3) { transform: translateY(6px) rotate(9deg); }
#create-event h2 { margin: 8px 0 4px; color: var(--fg); font: 300 32px/1.1 var(--font-display); letter-spacing: normal; text-transform: none; }
#create-event p { margin: 0 0 14px; color: var(--muted); font: 400 15px/1.45 var(--font); text-wrap: balance; }
#create-event .start { display: grid; place-items: center; min-height: 48px; border: 1px solid var(--hairline-strong); border-radius: var(--radius-button); background: var(--raised); color: var(--fg); font: 600 16px/1 var(--font); text-decoration: none; }
#create-event .start:is(:hover, :active) { background: color-mix(in srgb, var(--fg) 6%, var(--raised)); }
#create-event .how { display: inline-flex; align-items: center; min-height: 44px; margin-top: 4px; color: var(--fg); font: 600 14px/1.3 var(--font); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-underline-offset: 3px; }
#create-event a:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
`;
