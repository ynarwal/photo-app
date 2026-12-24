import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { clientScriptUrl } from "../src/core/client-scripts";
import { notFoundPage } from "../src/pages/not-found";
import { MARKETING_STYLESHEET_URL } from "../src/pages/stylesheet";
import { servedStylesheet } from "../src";

const ORIGIN = "https://example.com";
const STYLESHEET_URL = servedStylesheet().url;
const INSTALL_PATHS = ["/manifest.webmanifest", "/sw.js", "/offline", "/fonts/wrapper-800.woff2", "/fonts/geist-variable.woff2", "/fonts/geist-mono-500.woff2", "/fonts/alumni-sans-variable.woff2", "/fonts/albert-sans-variable.woff2", "/fonts/jetbrains-mono-500.woff2", "/icon.svg", "/icon-180.png", "/icon-512.png", "/preview.png"];
const SCRIPT_URL = clientScriptUrl("offline");

function send(method: string, path: string) {
  return exports.default.fetch(`${ORIGIN}${path}`, { method, redirect: "manual" });
}

async function expectNotFound(method: string, path: string) {
  const res = await send(method, path);
  expect(res.status, `${method} ${path}`).toBe(404);
  expect(res.headers.get("content-type"), `${method} ${path}`).toBe("text/html; charset=utf-8");
  if (method !== "HEAD") expect(await res.text(), `${method} ${path}`).toBe(notFoundPage());
}

describe("asset routes", () => {
  it("serve every install file, script and the stylesheet to GET", async () => {
    for (const path of [...INSTALL_PATHS, SCRIPT_URL, STYLESHEET_URL, MARKETING_STYLESHEET_URL]) {
      const res = await send("GET", path);
      expect(res.status, path).toBe(200);
      await res.arrayBuffer();
    }
  });

  it("answer HEAD, POST and PUT with the not-found page", async () => {
    for (const path of [...INSTALL_PATHS, SCRIPT_URL, STYLESHEET_URL, MARKETING_STYLESHEET_URL]) {
      for (const method of ["HEAD", "POST", "PUT"]) await expectNotFound(method, path);
    }
  });

  it("answer a stale hash or an unknown script with the not-found page", async () => {
    await expectNotFound("GET", "/assets/offline.0.js");
    await expectNotFound("GET", "/assets/nope.0.js");
    await expectNotFound("GET", "/assets/styles.0.css");
    await expectNotFound("GET", "/assets/marketing.0.css");
  });

  it("answer a percent-encoded path with the not-found page", async () => {
    await expectNotFound("GET", "/icon%2Esvg");
    await expectNotFound("GET", "/%69con.svg");
    await expectNotFound("GET", "/%6Fffline");
    await expectNotFound("GET", SCRIPT_URL.replace("/assets/o", "/assets/%6F"));
    await expectNotFound("GET", STYLESHEET_URL.replace("/assets/s", "/assets/%73"));
  });
});

describe("landing page", () => {
  it("answers every method at /", async () => {
    const page = await (await send("GET", "/")).text();
    for (const method of ["POST", "PUT", "DELETE"]) {
      const res = await send(method, "/");
      expect(res.status, method).toBe(200);
      expect(await res.text(), method).toBe(page);
    }
    expect((await send("HEAD", "/")).status).toBe(200);
  });
});
