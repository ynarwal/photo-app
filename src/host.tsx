import { sessionEmail } from "./auth";
import { notFound } from "./html";
import { renderPage } from "./layout";
import { EVENT_COLUMNS, EXTEND_PATH_PATTERN, extendEvent, type EventRow } from "./expiry";
import { challengeHandler } from "./challenges";
import { INVITES_PATH_PATTERN, INVITE_ONLY_PATH_PATTERN, INVITE_REMOVE_PATH_PATTERN, addInvite, removeInvite, setInviteOnly } from "./invites";
import { REVEAL_PATH_PATTERN, setReveal } from "./reveal";
import { WRAPPER_PATH_PATTERN, setWrapper } from "./wrapper";
import { CARDS_PATH_PATTERN, KIT_LINE_PATH_PATTERN, QR_FILE_PATH_PATTERN, cardsPage, qrFile, setKitLine } from "./print-kit";
import { HostHomePage, type EventCard } from "./host-home";
import { newEventPage } from "./host-new-event";
import { hostEventPage } from "./host-event-page";
import type { Plan } from "./plans";
import { UPGRADE_PATH_PATTERN, startCheckout } from "./checkout";
import { HOST_REPORT_PATH_PATTERN, REVIEW_PATH_PATTERN, resolveReport, reviewPhoto } from "./host-review";
import {
  APPROVAL_PATH_PATTERN,
  CHECKLIST_PATH_PATTERN,
  COVER_PHOTOS_PATH_PATTERN,
  DETAILS_PATH_PATTERN,
  DOWNLOAD_LINK_PATH_PATTERN,
  FACES_PATH_PATTERN,
  HOST_PASSWORD_PATH_PATTERN,
  JUST_ME_PATH_PATTERN,
  REVOKE_PATH_PATTERN,
  WELCOME_PATH_PATTERN,
  coverPhotos,
  emailDownloadLink,
  revokeLink,
  setApproval,
  setChecklist,
  setDetails,
  setFaces,
  setJustMe,
  setPassword,
  setWelcome,
} from "./host-event-actions";

const HOST_EVENT_PATH_PATTERN = /^\/host\/events\/(\d+)$/;

declare const OWNED: unique symbol;

export type OwnedEvent = EventRow & {
  readonly [OWNED]: true;
  extended: number;
  kit_line: string | null;
  faces_enabled: number;
  protected: number;
  cover_photo_id: string | null;
  welcome_note: string | null;
  welcome_signature: string | null;
  checklist_done: string;
  approval_required: number;
  just_me: number;
  invite_only: number;
  reveal_mode: string;
  reveal_at: number | null;
  plan: Plan;
};

// The only place that builds an OwnedEvent: handlers that take one never check ownership again.
export async function ownedEvent(request: Request, env: Env, id: string): Promise<OwnedEvent | Response> {
  const email = await sessionEmail(request, env);
  const isPage = request.method === "GET";
  const path = new URL(request.url).pathname;
  // The limit emails link here, so a signed-out host signs in and comes back. Any id redirects, so nothing is revealed.
  const isUpgradeLink = isPage && UPGRADE_PATH_PATTERN.test(path);
  if (!email && isUpgradeLink) return Response.redirect(new URL(`/login?next=${encodeURIComponent(path)}`, request.url).href, 302);
  if (!email && isPage) return notFound();
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const event = await env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, extended, kit_line, faces_enabled, password_hash IS NOT NULL AS protected, cover_photo_id, welcome_note, welcome_signature, checklist_done, approval_required, invite_only, just_me, reveal_mode, reveal_at, plan FROM events WHERE id = ? AND host_email = ?`,
  )
    .bind(id, email)
    .first<OwnedEvent>();
  return event ?? notFound();
}

async function hostPage(email: string, env: Env): Promise<Response> {
  const events = await env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, created_at,
      (SELECT COUNT(*) FROM photos WHERE event_id = events.id AND approved = 1) AS photo_count,
      (SELECT COUNT(*) FROM photos WHERE event_id = events.id AND approved = 0) AS waiting_count,
      COALESCE(
        (SELECT id FROM photos WHERE id = events.cover_photo_id AND event_id = events.id AND approved = 1),
        (SELECT id FROM photos WHERE event_id = events.id AND approved = 1 ORDER BY created_at DESC, rowid DESC LIMIT 1)
      ) AS cover_id
    FROM events WHERE host_email = ? ORDER BY created_at DESC, id DESC`,
  )
    .bind(email)
    .all<EventCard>();
  return renderPage(<HostHomePage email={email} events={events.results} />);
}

export async function hostHome(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  return hostPage(email, env);
}

export async function newEventForm(request: Request, env: Env): Promise<Response> {
  if (!(await sessionEmail(request, env))) return Response.redirect(new URL("/login", request.url).href, 302);
  return newEventPage();
}

const HOST_EVENT_ID = /^\/host\/events\/(\d+)/;

type OwnedEventHandler = (event: OwnedEvent) => Promise<Response>;

function ownedEventHandler(request: Request, env: Env, path: string): OwnedEventHandler | null {
  const isGet = request.method === "GET";
  const isPost = request.method === "POST";
  if (isGet && HOST_EVENT_PATH_PATTERN.test(path)) return (event) => hostEventPage(request, env, event);
  if (isGet && UPGRADE_PATH_PATTERN.test(path)) return (event) => hostEventPage(request, env, event);
  if (isGet && COVER_PHOTOS_PATH_PATTERN.test(path)) return (event) => coverPhotos(request, env, event);
  if (isGet && CARDS_PATH_PATTERN.test(path)) return (event) => cardsPage(request, event);
  if (isGet && QR_FILE_PATH_PATTERN.test(path)) return async (event) => qrFile(event);
  if (!isPost) return null;
  if (KIT_LINE_PATH_PATTERN.test(path)) return (event) => setKitLine(request, env, event);
  if (WRAPPER_PATH_PATTERN.test(path)) return (event) => setWrapper(request, env, event);
  if (INVITE_ONLY_PATH_PATTERN.test(path)) return (event) => setInviteOnly(request, env, event);
  if (INVITES_PATH_PATTERN.test(path)) return (event) => addInvite(request, env, event);
  if (INVITE_REMOVE_PATH_PATTERN.test(path)) return (event) => removeInvite(request, env, event);
  if (REVEAL_PATH_PATTERN.test(path)) return (event) => setReveal(request, env, event);
  if (EXTEND_PATH_PATTERN.test(path)) return (event) => extendEvent(env, event);
  if (REVOKE_PATH_PATTERN.test(path)) return (event) => revokeLink(env, event);
  if (FACES_PATH_PATTERN.test(path)) return (event) => setFaces(request, env, event);
  if (JUST_ME_PATH_PATTERN.test(path)) return (event) => setJustMe(request, env, event);
  if (APPROVAL_PATH_PATTERN.test(path)) return (event) => setApproval(request, env, event);
  if (DETAILS_PATH_PATTERN.test(path)) return (event) => setDetails(request, env, event);
  if (CHECKLIST_PATH_PATTERN.test(path)) return (event) => setChecklist(request, env, event);
  if (WELCOME_PATH_PATTERN.test(path)) return (event) => setWelcome(request, env, event);
  if (DOWNLOAD_LINK_PATH_PATTERN.test(path)) return (event) => emailDownloadLink(env, event);
  if (HOST_PASSWORD_PATH_PATTERN.test(path)) return (event) => setPassword(request, env, event);
  if (UPGRADE_PATH_PATTERN.test(path)) return (event) => startCheckout(request, env, event);
  const reviewMatch = REVIEW_PATH_PATTERN.exec(path);
  if (reviewMatch) return (event) => reviewPhoto(env, event, reviewMatch[2]!, reviewMatch[3]!);
  const reportMatch = HOST_REPORT_PATH_PATTERN.exec(path);
  if (reportMatch) return (event) => resolveReport(env, event, reportMatch[2]!, reportMatch[3]!);
  return challengeHandler(request, env, path);
}

export async function hostRoute(request: Request, env: Env): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  const handler = ownedEventHandler(request, env, path);
  const idMatch = HOST_EVENT_ID.exec(path);
  if (!handler || !idMatch) return null;
  const event = await ownedEvent(request, env, idMatch[1]!);
  if (event instanceof Response) return event;
  return handler(event);
}
