// The app with a stand-in for R2's own address beside it, for testing photos sent straight to storage.
// The app answers on localhost and the storage on 127.0.0.1, so the browser treats them as two sites, as on the live one.
import app from "../../src/index";
import { directStorage, signLink, type DirectStorage } from "../../src/features/photo-files/presign";

// The same rules as cors.json in docs/presigned-urls.md.
const CORS = {
  "access-control-allow-origin": SITE_ORIGIN,
  "access-control-allow-methods": "GET, PUT",
  "access-control-allow-headers": "content-type, if-none-match",
};

function answer(status: number, text: string): Response {
  return new Response(text, { status, headers: CORS });
}

function signedAt(timestamp: string): Date {
  return new Date(timestamp.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, "$1-$2-$3T$4:$5:$6Z"));
}

// Signs the request as it really arrived, so a link used for another file, size or type is refused.
async function isSigned(request: Request, method: "GET" | "PUT", url: URL, bucket: DirectStorage): Promise<boolean> {
  const now = signedAt(url.searchParams.get("X-Amz-Date") ?? "");
  const expiresInS = Number(url.searchParams.get("X-Amz-Expires"));
  const isCurrent = Date.now() < now.getTime() + expiresInS * 1000;
  if (!isCurrent) return false;
  const names = (url.searchParams.get("X-Amz-SignedHeaders") ?? "").split(";").filter((name) => name !== "host");
  const headers = Object.fromEntries(names.map((name) => [name, request.headers.get(name) ?? ""]));
  const expected = await signLink({ method, url: url.origin + url.pathname, headers, region: "auto", expiresInS, now }, bucket);
  return new URL(expected).searchParams.get("X-Amz-Signature") === url.searchParams.get("X-Amz-Signature");
}

async function storage(request: Request, env: Env, url: URL): Promise<Response> {
  const { method } = request;
  if (method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (method !== "GET" && method !== "PUT") return answer(405, "Method not allowed");
  const bucket = directStorage(env);
  if (!bucket) return answer(500, "The stand-in storage has no settings");
  const bucketPath = `${new URL(bucket.bucketUrl).pathname}/`;
  if (!url.pathname.startsWith(bucketPath)) return answer(404, "No such bucket");
  if (!(await isSigned(request, method, url, bucket))) return answer(403, "SignatureDoesNotMatch");
  const key = url.pathname.slice(bucketPath.length);

  if (method === "PUT") {
    const httpMetadata = { contentType: request.headers.get("content-type") ?? "" };
    const stored = await env.PHOTOS.put(key, await request.arrayBuffer(), { httpMetadata, onlyIf: new Headers({ "if-none-match": "*" }) });
    return stored ? answer(200, "") : answer(412, "PreconditionFailed");
  }
  const file = await env.PHOTOS.get(key);
  if (!file) return answer(404, "NoSuchKey");
  return new Response(file.body, { headers: { ...CORS, "content-type": file.httpMetadata?.contentType ?? "", "content-length": String(file.size) } });
}

export default {
  ...app,
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    const isForStorage = url.hostname === "127.0.0.1";
    return isForStorage ? storage(request, env, url) : app.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
