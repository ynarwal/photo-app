import { CLIENT_SCRIPTS } from "./client-scripts.generated";
import { notFound } from "./html";
import { STYLESHEET_CSS, STYLESHEET_URL } from "../pages/styles";

export const CLIENT_SCRIPT_PATH_PATTERN = /^\/assets\/([a-z-]+)\.([0-9a-f]+)\.js$/;

export function clientScriptUrl(name: string): string {
  return `/assets/${name}.${CLIENT_SCRIPTS[name]!.hash}.js`;
}

export function stylesheetRoute(request: Request, match: RegExpExecArray): Response {
  if (request.method !== "GET") return notFound();
  if (`/assets/styles.${match[1]}.css` !== STYLESHEET_URL) return notFound();
  return new Response(STYLESHEET_CSS, {
    headers: { "content-type": "text/css; charset=utf-8", "cache-control": "public, max-age=31536000, immutable" },
  });
}

export function clientScriptRoute(request: Request, match: RegExpExecArray): Response {
  if (request.method !== "GET") return notFound();
  const script = CLIENT_SCRIPTS[match[1]!];
  if (!script || script.hash !== match[2]) return notFound();
  return new Response(script.code, {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=31536000, immutable" },
  });
}
