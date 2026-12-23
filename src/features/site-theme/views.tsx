export const SITE_THEME_CSS = `
#guest-card .theme-note { margin: 0; padding: 16px; color: var(--muted); font: 400 15px/1.4 var(--font); }
`;

// The event page's header: before the name on its row. Hidden once the header compacts on scroll.
// Beside a cover it keeps a wider gap from the circle than from the name, so it reads with the name, not as a second avatar.
export const COMPANY_LOGO_CSS = `
body.event #top .band-logo { flex: none; display: block; max-width: min(160px, 40%); max-height: 28px; width: auto; height: auto; object-fit: contain; border-radius: var(--radius-button); }
body.event #top.has-cover .band-logo { margin-left: var(--space-sm); }
body.event #top.compact .band-logo { display: none; }
`;

export function ThemeNote({ isPaid }: { isPaid: boolean }) {
  return <p class="theme-note">{isPaid ? "This event uses your company's theme." : "This event will use your company's theme once it's paid."}</p>;
}
