import { describe, expect, it } from "vitest";
import worker from "../src/index";

describe("home page", () => {
  it("serves the landing page as HTML", async () => {
    const response = worker.fetch();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("<h1>Photos</h1>");
  });
});
