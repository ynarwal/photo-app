import { DAY_MS, type EventRow } from "../../core/event";
import { escapeHtml, formatEventDate, safeHtml, type SafeHtml } from "../../core/html";

const EXPIRY_WARNING_DAYS = 14;

export const EXPIRY_CSS = `
.warn { color: var(--fg); font-weight: 700; }
#expiry-sheet a.button { display: flex; align-items: center; justify-content: center; min-height: 52px; margin-top: var(--space-md); border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); text-decoration: none; font: 600 17px/1 var(--font); }
#expiry-sheet a.button:is(:hover, :active) { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); }
`;

// Whole UTC calendar days to expiry, so "today" and "tomorrow" fall on the right days.
export function calendarDaysLeft(expiresAt: number, now: number): number {
  return Math.max(0, Math.floor(expiresAt / DAY_MS) - Math.floor(now / DAY_MS));
}

export function daysLeft(expiresAt: number, now = Date.now()): { text: string; soon: boolean } {
  const days = calendarDaysLeft(expiresAt, now);
  const text = days === 0 ? "Last day" : `${days} ${days === 1 ? "day" : "days"} left`;
  return { text, soon: expiresAt - now <= EXPIRY_WARNING_DAYS * DAY_MS };
}

export function keptDaysLeft(expiresAt: number, now = Date.now()): { text: string; soon: boolean } {
  const days = calendarDaysLeft(expiresAt, now);
  const soon = daysLeft(expiresAt, now).soon;
  if (days <= 0) return { text: "Last day", soon };
  return { text: `Kept ${days} more ${days === 1 ? "day" : "days"}`, soon };
}

// HTML: "Expires in 90 days", wrapped in a warning span under 14 days.
export function formatExpiry(expiresAt: number, now = Date.now()): string {
  const days = calendarDaysLeft(expiresAt, now);
  const text = days === 0 ? "Expires today" : days === 1 ? "Expires tomorrow" : `Expires in ${days} days`;
  return days < EXPIRY_WARNING_DAYS ? `<span class="warn">${text}</span>` : text;
}

export function expiryDate(event: EventRow): string {
  return new Date(event.expires_at).toISOString().slice(0, 10);
}

export function expirySheet(event: EventRow, now = Date.now()): SafeHtml {
  if (event.expires_at - now > EXPIRY_WARNING_DAYS * DAY_MS) return safeHtml``;
  return safeHtml`<dialog id="expiry-sheet" class="sheet" aria-labelledby="expiry-title">
<div class="sheet-header"><h2 id="expiry-title">Photos will be deleted</h2><button type="button" id="expiry-close" class="text">Close</button></div>
<p class="hint">These photos will be deleted on ${escapeHtml(formatEventDate(expiryDate(event), now))}. Download them before then.</p>
<a id="expiry-download" class="button" href="/e/${escapeHtml(event.share_token)}/photos.zip" download>Download all</a>
</dialog>`;
}
