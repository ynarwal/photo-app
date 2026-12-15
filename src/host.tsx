import { ownedEvent, type OwnedEvent } from "./core/host-session";
import { EXTEND_PATH_PATTERN, extendEvent } from "./expiry";

const HOST_EVENT_ID = /^\/host\/events\/(\d+)/;

type OwnedEventHandler = (event: OwnedEvent) => Promise<Response>;

function ownedEventHandler(request: Request, env: Env, path: string): OwnedEventHandler | null {
  const isPost = request.method === "POST";
  if (!isPost) return null;
  if (EXTEND_PATH_PATTERN.test(path)) return (event) => extendEvent(env, event);
  return null;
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
