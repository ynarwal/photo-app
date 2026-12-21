import { APP_NAME, escapeHtml } from "./html";
import { WRAPPERS, parseWrapper } from "./layout";

const THUMB_SIZE = 130;
const MAX_THUMBS = 4;
const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const INK = "#1b1b1b";
const MUTED = "#585858";

export type EmailContent = {
  // The event's name, shown in the band. Sign-in has no event and shows the app name.
  eventName?: string;
  // The event's wrapper colour name; unknown or missing means cobalt.
  wrapper?: string | null;
  // Hidden line that inboxes show as the preview.
  preheader: string;
  paragraphs: string[];
  thumbUrls?: string[];
  button: { label: string; url: string };
  // A quieter link under the button, such as "Download every photo".
  secondary?: { intro: string; label: string; url: string };
  unsubscribeUrl?: string;
  // A short code shown under the button, for typing into the page that asked.
  code?: { intro: string; digits: string };
};

function paragraph(text: string): string {
  return `<tr><td style="padding:0 24px 16px 24px;font-family:${FONT};font-size:16px;line-height:24px;color:${INK};">${escapeHtml(text)}</td></tr>`;
}

const CELL_PERCENT = 100 / MAX_THUMBS;
const ROW_WIDTH = MAX_THUMBS * THUMB_SIZE + (MAX_THUMBS - 1) * 2;

function thumbRow(urls: string[], eventName: string): string {
  const alt = escapeHtml(`Photo from ${eventName}`);
  const cells = urls
    .slice(0, MAX_THUMBS)
    .map((url, i) => {
      const gap = i === 0 ? "" : "padding-left:2px;";
      return `<td width="${CELL_PERCENT}%" style="${gap}width:${CELL_PERCENT}%;font-size:0;line-height:0;"><img src="${escapeHtml(url)}" width="${THUMB_SIZE}" height="${THUMB_SIZE}" alt="${alt}" style="display:block;width:100%;max-width:${THUMB_SIZE}px;height:auto;aspect-ratio:1;object-fit:cover;border:0;"></td>`;
    })
    .join("");
  return `<tr><td style="padding:0 24px 24px 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:${ROW_WIDTH}px;table-layout:fixed;"><tr>${cells}</tr></table></td></tr>`;
}

function buttonRow(label: string, url: string): string {
  const link = `<a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 28px;border-radius:3px;background:${INK};color:#ffffff;font-family:${FONT};font-size:16px;font-weight:600;line-height:20px;text-decoration:none;">${escapeHtml(label)}</a>`;
  return `<tr><td style="padding:0 24px 24px 24px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${INK}" style="border-radius:3px;">${link}</td></tr></table></td></tr>`;
}

export function emailHtml(content: EmailContent): string {
  const wrapper = WRAPPERS[parseWrapper(content.wrapper)];
  const name = escapeHtml(content.eventName ?? APP_NAME);
  const band = `<tr><td bgcolor="${wrapper.fill}" style="background:${wrapper.fill};padding:24px;border-bottom:4px solid ${wrapper.deep};font-family:${FONT};font-size:22px;line-height:28px;font-weight:600;color:#ffffff;">${name}</td></tr>`;
  const preheader = `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${escapeHtml(content.preheader)}</div>`;
  const rows = content.paragraphs.map(paragraph).join("");
  const thumbs = content.thumbUrls && content.thumbUrls.length > 0 ? thumbRow(content.thumbUrls, content.eventName ?? APP_NAME) : "";
  const secondary = content.secondary
    ? `<tr><td style="padding:0 24px 24px 24px;font-family:${FONT};font-size:16px;line-height:24px;color:${INK};">${escapeHtml(content.secondary.intro)} <a href="${escapeHtml(content.secondary.url)}" style="color:${INK};text-decoration:underline;">${escapeHtml(content.secondary.label)}</a></td></tr>`
    : "";
  const code = content.code
    ? `<tr><td style="padding:0 24px 24px 24px;font-family:${FONT};font-size:16px;line-height:24px;color:${INK};">${escapeHtml(content.code.intro)}<br><span style="font-size:28px;line-height:40px;font-weight:700;letter-spacing:4px;">${escapeHtml(content.code.digits)}</span></td></tr>`
    : "";
  const unsubscribe = content.unsubscribeUrl
    ? ` <a href="${escapeHtml(content.unsubscribeUrl)}" style="color:${MUTED};">Unsubscribe</a>`
    : "";
  const footer = `<tr><td style="padding:16px 24px 24px 24px;font-family:${FONT};font-size:13px;line-height:20px;color:${MUTED};">Sent by ${APP_NAME}.${unsubscribe}</td></tr>`;
  const card = `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;"><tr><td style="padding-top:24px;"></td></tr>${rows}${thumbs}${buttonRow(content.button.label, content.button.url)}${code}${secondary}${footer}</table>`;
  const bandTable = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${band}</table>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${name}</title></head><body style="margin:0;padding:0;background:#f8f8f8;">${preheader}${bandTable}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center">${card}</td></tr></table></body></html>`;
}

export function emailText(content: EmailContent): string {
  const parts = [...content.paragraphs, `${content.button.label}:\n${content.button.url}`];
  if (content.code) parts.push(`${content.code.intro} ${content.code.digits}`);
  if (content.secondary) parts.push(`${content.secondary.intro}\n${content.secondary.url}`);
  if (content.unsubscribeUrl) parts.push(`Unsubscribe:\n${content.unsubscribeUrl}`);
  return parts.join("\n\n");
}

export function emailBody(content: EmailContent): { text: string; html: string } {
  return { text: emailText(content), html: emailHtml(content) };
}

export const FROM_ADDRESS = EMAIL_FROM;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Too short drops real sends; Resend usually answers in well under a second.
export const EMAIL_TIMEOUT_MS = 10_000;

export type EmailKind =
  | "sign-in"
  | "invite"
  | "download-link"
  | "expiry-warning"
  | "digest"
  | "recap"
  | "host-summary"
  | "guest-limit"
  | "flagged-photo"
  | "gift";

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
};

// Returns false when Resend says no or doesn't answer in time. Any other error is logged and thrown,
// so each caller keeps its own policy. The log has the kind and status only, never the address.
export async function sendEmail(env: Env, kind: EmailKind, message: EmailMessage, timeoutMs = EMAIL_TIMEOUT_MS): Promise<boolean> {
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: FROM_ADDRESS, ...message }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok) return true;
    console.error(`email ${kind} failed: status ${response.status}`);
    return false;
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "TimeoutError";
    if (isTimeout) {
      console.error(`email ${kind} failed: timed out after ${timeoutMs} ms`);
      return false;
    }
    console.error(`email ${kind} failed: ${error instanceof Error ? error.message : "unknown error"}`);
    throw error;
  }
}
