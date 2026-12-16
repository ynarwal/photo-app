import { APP_NAME, escapeHtml } from "./html";
import { WRAPPERS, parseWrapper } from "./layout";

const THUMB_SIZE = 130;
const MAX_THUMBS = 4;
const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const BAND_FONT = "'Avenir Next Condensed', 'Roboto Condensed', 'Arial Narrow', Arial, sans-serif";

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
  return `<tr><td style="padding:0 24px 16px 24px;font-family:${FONT};font-size:16px;line-height:24px;color:#0f1115;">${escapeHtml(text)}</td></tr>`;
}

function thumbRow(urls: string[]): string {
  const cells = urls
    .slice(0, MAX_THUMBS)
    .map((url, i) => {
      const gap = i === 0 ? "" : "padding-left:2px;";
      return `<td style="${gap}font-size:0;line-height:0;"><img src="${escapeHtml(url)}" width="${THUMB_SIZE}" height="${THUMB_SIZE}" alt="" style="display:block;width:${THUMB_SIZE}px;height:${THUMB_SIZE}px;object-fit:cover;border:0;"></td>`;
    })
    .join("");
  return `<tr><td style="padding:0 24px 24px 24px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${cells}</tr></table></td></tr>`;
}

function buttonRow(label: string, url: string, fill: string): string {
  const link = `<a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 28px;border-radius:8px;background:${fill};color:#ffffff;font-family:${FONT};font-size:16px;font-weight:700;line-height:20px;text-decoration:none;">${escapeHtml(label)}</a>`;
  return `<tr><td style="padding:0 24px 24px 24px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${fill}" style="border-radius:8px;">${link}</td></tr></table></td></tr>`;
}

export function emailHtml(content: EmailContent): string {
  const wrapper = WRAPPERS[parseWrapper(content.wrapper)];
  const name = escapeHtml(content.eventName ?? APP_NAME);
  const band = `<tr><td bgcolor="${wrapper.fill}" style="background:${wrapper.fill};padding:24px;border-bottom:4px solid ${wrapper.deep};font-family:${BAND_FONT};font-size:22px;line-height:28px;font-weight:800;text-transform:uppercase;color:#ffffff;">${name}</td></tr>`;
  const preheader = `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${escapeHtml(content.preheader)}</div>`;
  const rows = content.paragraphs.map(paragraph).join("");
  const thumbs = content.thumbUrls && content.thumbUrls.length > 0 ? thumbRow(content.thumbUrls) : "";
  const secondary = content.secondary
    ? `<tr><td style="padding:0 24px 24px 24px;font-family:${FONT};font-size:16px;line-height:24px;color:#0f1115;">${escapeHtml(content.secondary.intro)} <a href="${escapeHtml(content.secondary.url)}" style="color:${wrapper.fill};">${escapeHtml(content.secondary.label)}</a></td></tr>`
    : "";
  const code = content.code
    ? `<tr><td style="padding:0 24px 24px 24px;font-family:${FONT};font-size:16px;line-height:24px;color:#0f1115;">${escapeHtml(content.code.intro)}<br><span style="font-size:28px;line-height:40px;font-weight:700;letter-spacing:4px;">${escapeHtml(content.code.digits)}</span></td></tr>`
    : "";
  const unsubscribe = content.unsubscribeUrl
    ? ` <a href="${escapeHtml(content.unsubscribeUrl)}" style="color:#5b606b;">Unsubscribe</a>`
    : "";
  const footer = `<tr><td style="padding:16px 24px 24px 24px;font-family:${FONT};font-size:13px;line-height:20px;color:#5b606b;">Sent by ${APP_NAME}.${unsubscribe}</td></tr>`;
  const card = `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;"><tr><td style="padding-top:24px;"></td></tr>${rows}${thumbs}${buttonRow(content.button.label, content.button.url, wrapper.fill)}${code}${secondary}${footer}</table>`;
  const bandTable = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${band}</table>`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${name}</title></head><body style="margin:0;padding:0;background:#f4f5f7;">${preheader}${bandTable}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center">${card}</td></tr></table></body></html>`;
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

export const FROM_ADDRESS = "photos@ynarwal.com";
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
  | "guest-limit";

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
