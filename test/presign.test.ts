import { env } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import { directStorage, signLink, writeLink } from "../src/features/photo-files/presign";

const SECRETS = { R2_BUCKET_URL: "https://account.r2.example/bucket/", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };

describe("signLink", () => {
  it("makes the signature in Amazon's own worked example", async () => {
    const link = await signLink(
      { method: "GET", url: "https://examplebucket.s3.amazonaws.com/test.txt", headers: {}, region: "us-east-1", expiresInS: 86400, now: new Date("2013-05-24T00:00:00Z") },
      { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" },
    );
    expect(link).toBe(
      "https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
    );
  });
});

describe("writeLink", () => {
  it("lasts five minutes and fixes the file's type and size, without replacing a file", async () => {
    const storage = directStorage({ ...env, ...SECRETS, FEATURE_FLAG_PRESIGNED_URLS: "on" })!;
    const link = await writeLink(storage, "events/1/a/original", "image/png", 1234);
    const url = new URL(link.url);
    expect(url.origin + url.pathname).toBe("https://account.r2.example/bucket/events/1/a/original");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host;if-none-match");
    expect(link.headers).toEqual({ "content-type": "image/png", "if-none-match": "*" });
    const other = await writeLink(storage, "events/1/a/original", "image/png", 9999);
    expect(new URL(other.url).searchParams.get("X-Amz-Signature")).not.toBe(url.searchParams.get("X-Amz-Signature"));
  });
});

describe("the FEATURE_FLAG_PRESIGNED_URLS flag", () => {
  it("is off unless it says on", () => {
    expect(directStorage({ ...env, ...SECRETS })).toBeNull();
    expect(directStorage({ ...env, ...SECRETS, FEATURE_FLAG_PRESIGNED_URLS: "off" })).toBeNull();
    expect(directStorage({ ...env, ...SECRETS, FEATURE_FLAG_PRESIGNED_URLS: "on" })).toMatchObject({ origin: "https://account.r2.example" });
  });

  it("stays off and logs why when a secret is missing or the address isn't one", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(directStorage({ ...env, FEATURE_FLAG_PRESIGNED_URLS: "on" })).toBeNull();
    expect(directStorage({ ...env, ...SECRETS, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "photos" })).toBeNull();
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });
});
