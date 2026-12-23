import { CHEVRON_ICON, COVER_ICON } from "../../icons";
import { raw } from "../../core/html";
import { SheetHeader } from "../../core/layout";

export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
// No SVG: it can carry script, and the logo is served from our own origin.
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

export const LOGO_CSS = `
#logo-sheet .logo-preview { display: flex; justify-content: center; margin: 0 0 var(--space-md); padding: var(--space-md); border-radius: var(--radius-control); background: var(--surface-2); box-shadow: var(--shadow-recess); }
#logo-sheet .logo-preview img { display: block; max-width: 160px; max-height: 40px; width: auto; height: auto; object-fit: contain; }
#logo-sheet .note { margin: 0 0 var(--space-md); }
#logo-sheet form { margin: 0 0 var(--space-sm); }
#logo-sheet input[type="file"] { display: block; width: 100%; margin: 0 0 var(--space-sm); }
`;

// The guest page's header: before the name on its row. Hidden once the header compacts on scroll.
// Beside a cover it keeps a wider gap from the circle than from the name, so it reads with the name, not as a second avatar.
export const BAND_LOGO_CSS = `
body.event #top .band-logo { flex: none; display: block; max-width: min(160px, 40%); max-height: 28px; width: auto; height: auto; object-fit: contain; border-radius: var(--radius-button); }
body.event #top.has-cover .band-logo { margin-left: var(--space-sm); }
body.event #top.compact .band-logo { display: none; }
`;

export function logoUrl(shareToken: string, logo: string): string {
  return `/e/${shareToken}/logo/${logo}`;
}

export function BandLogo({ shareToken, logo }: { shareToken: string; logo: string }) {
  return <img class="band-logo" src={logoUrl(shareToken, logo)} alt="" />;
}

// The same markup as the host event page's other setting rows.
export function LogoRow({ logo }: { logo: string | null }) {
  return (
    <button type="button" class="secondary setting-row" data-sheet="logo-sheet" id="logo-change">
      {raw(COVER_ICON)}
      <span class="about">
        <span class="title">Logo</span>
        <span class="hint">Shown small at the top of the guest page.</span>
      </span>
      <span class="value">{logo ? "Added" : "None"}</span>
      {raw(CHEVRON_ICON)}
    </button>
  );
}

export function LogoSheet({ eventId, shareToken, logo }: { eventId: number; shareToken: string; logo: string | null }) {
  return (
    <dialog id="logo-sheet" class="sheet" aria-labelledby="logo-title">
      <SheetHeader>
        <h2 id="logo-title">Logo</h2>
      </SheetHeader>
      {logo ? (
        <div class="logo-preview">
          <img src={logoUrl(shareToken, logo)} alt="Your logo" />
        </div>
      ) : null}
      <p class="note">Shown small in the band at the top of the guest page. PNG, JPEG, WebP or GIF, up to {LOGO_MAX_BYTES / 1024 / 1024} MB.</p>
      <form method="post" action={`/host/events/${eventId}/logo`} enctype="multipart/form-data">
        <input type="file" name="logo" accept={LOGO_TYPES.join(",")} required aria-label="Logo image" />
        <button type="submit">{logo ? "Replace logo" : "Add logo"}</button>
      </form>
      {logo ? (
        <form method="post" action={`/host/events/${eventId}/logo/remove`}>
          <button type="submit" class="secondary">Remove logo</button>
        </form>
      ) : null}
    </dialog>
  );
}
