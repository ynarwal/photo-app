export const SITE_THEME_CSS = `
#guest-card .theme-note { margin: 0; padding: 16px; color: var(--muted); font: 400 15px/1.4 var(--font); }
`;

// Takes the place of the colour and logo rows on a company event.
export function ThemeNote({ isPaid }: { isPaid: boolean }) {
  return <p class="theme-note">{isPaid ? "This event uses your company's theme." : "This event will use your company's theme once it's paid."}</p>;
}
