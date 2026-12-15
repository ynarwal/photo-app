import { ownedEvent, sessionEmail, type OwnedEvent } from "./core/host-session";
import { findHostEvents } from "./core/queries";
import { renderPage } from "./core/layout";
import { EXTEND_PATH_PATTERN, extendEvent } from "./expiry";
import { challengeHandler } from "./challenges";
import { INVITES_PATH_PATTERN, INVITE_ONLY_PATH_PATTERN, INVITE_REMOVE_PATH_PATTERN, addInvite, removeInvite, setInviteOnly } from "./invites";
import { REVEAL_PATH_PATTERN, setReveal } from "./reveal";
import { WRAPPER_PATH_PATTERN, setWrapper } from "./wrapper";
import { CARDS_PATH_PATTERN, KIT_LINE_PATH_PATTERN, QR_FILE_PATH_PATTERN, cardsPage, qrFile, setKitLine } from "./print-kit";
import { HostHomePage } from "./host-home";
import { newEventPage } from "./host-new-event";
import { renderHostEventPage } from "./features/host-event-page";
import { UPGRADE_PATH_PATTERN, startCheckout } from "./checkout";
import { HOST_REPORT_PATH_PATTERN, REVIEW_PATH_PATTERN, resolveReport, reviewPhoto } from "./host-review";

export async function hostHome(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  return renderPage(<HostHomePage email={email} events={await findHostEvents(env, email)} />);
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
  if (isGet && UPGRADE_PATH_PATTERN.test(path)) return (event) => renderHostEventPage(request, env, event);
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
  // The limit emails link here, so a signed-out host signs in and comes back. Any id redirects, so nothing is revealed.
  const isUpgradeLink = request.method === "GET" && UPGRADE_PATH_PATTERN.test(path);
  if (isUpgradeLink && !(await sessionEmail(request, env))) return Response.redirect(new URL(`/login?next=${encodeURIComponent(path)}`, request.url).href, 302);
  const event = await ownedEvent(request, env, idMatch[1]!);
  if (event instanceof Response) return event;
  return handler(event);
}
