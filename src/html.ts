import { NOT_FOUND_PAGE } from "./pages/not-found";

export function html(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export const SHARE_ORIGIN = "https://photos.ynarwal.com";

export function notFound(): Response {
  return new Response(NOT_FOUND_PAGE, { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
}

export function badRequest(message: string, status = 400): Response {
  return new Response(message, { status, headers: { "content-type": "text/plain" } });
}

export function photoCount(n: number): string {
  return `${n} ${n === 1 ? "photo" : "photos"}`;
}

const DAY_FORMAT = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const DAY_YEAR_FORMAT = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// "Wed 9 Dec", or "Sat 14 Feb 2027" when the year is not the current one.
export function formatEventDate(isoDate: string, now = Date.now()): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const format = date.getUTCFullYear() === new Date(now).getUTCFullYear() ? DAY_FORMAT : DAY_YEAR_FORMAT;
  return format.format(date).replace(",", "");
}
