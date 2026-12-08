import { describe, expect, it } from "vitest";
import worker from "../src/index";

describe("home page", () => {
  it("serves the landing page as HTML", async () => {
    const response = worker.fetch(new Request("https://example.com/"));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("<h1>Photos</h1>");
  });
});

describe("health check", () => {
  it("returns ok JSON at /health", async () => {
    const response = worker.fetch(new Request("https://example.com/health"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("keeps serving the landing page on other paths", async () => {
    const response = worker.fetch(new Request("https://example.com/healthz"));

    expect(response.headers.get("content-type")).toContain("text/html");
  });
});
