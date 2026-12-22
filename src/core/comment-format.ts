import { spokenClipLength } from "./clip-words";

export function commentInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.slice(0, 2).map((word) => Array.from(word)[0]);
  return letters.join("").toUpperCase() || "?";
}

export function keyboardOffset(layoutHeight: number, viewport: { height: number; offsetTop: number }): number {
  return Math.max(0, Math.round(layoutHeight - viewport.height - viewport.offsetTop));
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function madeBy(kind: string, name: string, createdAt: number): string {
  if (!createdAt) return `${kind} by ${name}`;
  const time = new Date(createdAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${kind} by ${name}, ${time.toLowerCase()}`;
}

export function photoAlt(name: string, createdAt: number): string {
  return madeBy("Photo", name, createdAt);
}

export function clipAlt(name: string, createdAt: number, durationMs: number): string {
  return `${madeBy("Video", name, createdAt)}, ${spokenClipLength(durationMs)}`;
}

const DAY_FORMAT = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });

// "SAT 14 JUN", in the viewer's time zone.
export function dayLabel(createdAt: number): string {
  const parts = DAY_FORMAT.formatToParts(new Date(createdAt));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("weekday")} ${part("day")} ${part("month")}`.toUpperCase();
}

// Just now, "12 min ago", "9:41 pm", "Yesterday", a weekday within a week, then the short date.
export function recentTime(createdAt: number, now: number): string {
  const minutes = Math.floor((now - createdAt) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes + " min ago";

  const created = new Date(createdAt);
  const daysAgo = Math.round((startOfDay(new Date(now)) - startOfDay(created)) / 86400000);
  if (daysAgo <= 0) return created.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }).toLowerCase();
  if (daysAgo === 1) return "Yesterday";
  if (daysAgo < 7) return created.toLocaleDateString(undefined, { weekday: "long" });
  const isThisYear = created.getFullYear() === new Date(now).getFullYear();
  return created.toLocaleDateString(undefined, { day: "numeric", month: "short", year: isThisYear ? undefined : "numeric" });
}
