// Signed links that let a browser read or write one file in R2 without going through the Worker (AWS Signature Version 4).
const LINK_LIFETIME_S = 5 * 60;
const R2_REGION = "auto";

type Credentials = { accessKeyId: string; secretAccessKey: string };
export type DirectStorage = Credentials & { bucketUrl: string; origin: string };

type LinkRequest = {
  method: "GET" | "PUT";
  url: string;
  headers: Record<string, string>;
  region: string;
  expiresInS: number;
  now: Date;
};

// Null unless the FEATURE_FLAG_PRESIGNED_URLS flag is on, so every caller falls back to sending files through the Worker.
export function directStorage(env: Env): DirectStorage | null {
  if (env.FEATURE_FLAG_PRESIGNED_URLS !== "on") return null;
  const { R2_BUCKET_URL, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = env;
  const isConfigured = R2_BUCKET_URL && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY;
  if (!isConfigured || !URL.canParse(R2_BUCKET_URL)) {
    console.error("FEATURE_FLAG_PRESIGNED_URLS is on, but R2_BUCKET_URL, R2_ACCESS_KEY_ID or R2_SECRET_ACCESS_KEY is missing or not valid");
    return null;
  }
  return {
    bucketUrl: R2_BUCKET_URL.replace(/\/+$/, ""),
    origin: new URL(R2_BUCKET_URL).origin,
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  };
}

export function readLink(storage: DirectStorage, key: string): Promise<string> {
  return signLink({ method: "GET", url: `${storage.bucketUrl}/${key}`, headers: {}, region: R2_REGION, expiresInS: LINK_LIFETIME_S, now: new Date() }, storage);
}

export type WriteLink = { url: string; headers: Record<string, string> };

// The browser sends content-length itself. If-None-Match stops the link replacing a file that is already there.
export async function writeLink(storage: DirectStorage, key: string, contentType: string, bytes: number): Promise<WriteLink> {
  const headers = { "content-type": contentType, "if-none-match": "*" };
  const signed = { ...headers, "content-length": String(bytes) };
  const url = await signLink({ method: "PUT", url: `${storage.bucketUrl}/${key}`, headers: signed, region: R2_REGION, expiresInS: LINK_LIFETIME_S, now: new Date() }, storage);
  return { url, headers };
}

export async function signLink({ method, url, headers, region, expiresInS, now }: LinkRequest, { accessKeyId, secretAccessKey }: Credentials): Promise<string> {
  const { origin, host, pathname } = new URL(url);
  const timestamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = timestamp.slice(0, 8);
  const scope = `${day}/${region}/s3/aws4_request`;
  const signedHeaders = Object.entries({ ...headers, host }).sort(([a], [b]) => (a < b ? -1 : 1));
  const headerNames = signedHeaders.map(([name]) => name).join(";");
  const query = Object.entries({
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${accessKeyId}/${scope}`,
    "X-Amz-Date": timestamp,
    "X-Amz-Expires": String(expiresInS),
    "X-Amz-SignedHeaders": headerNames,
  })
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("&");
  const canonicalHeaders = signedHeaders.map(([name, value]) => `${name}:${value}\n`).join("");
  const canonicalRequest = [method, pathname, query, canonicalHeaders, headerNames, "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", timestamp, scope, hex(await crypto.subtle.digest("SHA-256", encode(canonicalRequest)))].join("\n");

  let key: ArrayBuffer | Uint8Array = encode(`AWS4${secretAccessKey}`);
  for (const part of [day, region, "s3", "aws4_request"]) key = await hmac(key, part);
  const signature = hex(await hmac(key, toSign));
  return `${origin}${pathname}?${query}&X-Amz-Signature=${signature}`;
}

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmac(key: ArrayBuffer | Uint8Array, text: string): Promise<ArrayBuffer> {
  const imported = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", imported, encode(text));
}
