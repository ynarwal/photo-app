import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { badRequest, qrSvg } from "../../core/html";
import { originFor } from "../../core/site";
import { renderPage } from "../../core/layout";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import { attachmentHeader, slug } from "../../core/photos";
import { CARD_LAYOUTS, CardsPage, KIT_LINE_MAX, PAPERS, type CardLayout, type Paper } from "./views";
import { saveKitLine } from "./queries";

export const routes = new Hono<AppEnv>();

routes.get("/cards", ownedEventGate(), (c) => cardsPage(c.req.raw, c.var.event));
routes.get("/qr.svg", ownedEventGate(), (c) => qrFile(c.var.event));
routes.post("/kit-line", ownedEventGate(), (c) => setKitLine(c.req.raw, c.env, c.var.event));

function isCardLayout(value: string | null): value is CardLayout {
  return value !== null && Object.hasOwn(CARD_LAYOUTS, value);
}

function isPaper(value: string | null): value is Paper {
  return value !== null && Object.hasOwn(PAPERS, value);
}

function cardsPage(request: Request, event: OwnedEvent): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const askedLayout = params.get("layout");
  const askedPaper = params.get("paper");
  const layout: CardLayout = isCardLayout(askedLayout) ? askedLayout : "a6";
  const paper: Paper = isPaper(askedPaper) ? askedPaper : "a4";
  return renderPage(CardsPage({ event, layout, paper }));
}

function qrFile(event: OwnedEvent): Response {
  return new Response(qrSvg(`${originFor(event)}/e/${event.share_token}`), {
    headers: {
      "content-type": "image/svg+xml",
      "content-disposition": attachmentHeader(`${slug(event.name, "event")}-qr.svg`),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

async function setKitLine(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const line = String(form.get("line") ?? "").trim();
  if ([...line].length > KIT_LINE_MAX) return badRequest(`The line must be ${KIT_LINE_MAX} characters or fewer.`);
  const layout = String(form.get("layout") ?? "");
  const paper = String(form.get("paper") ?? "");
  await saveKitLine(env, event.id, line || null);
  const backLayout = isCardLayout(layout) ? layout : "a6";
  const backPaper = paper === "letter" ? "&paper=letter" : "";
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}/cards?layout=${backLayout}${backPaper}` } });
}
