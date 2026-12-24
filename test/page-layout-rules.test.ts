import { Hono } from "hono";
import { inspectRoutes } from "hono/dev";
import { describe, expect, it } from "vitest";
import { GUEST_SCREENS, HOST_SCREENS, newProblems, PUBLIC_SCREENS, ROUTES_WITHOUT_PAGE } from "../e2e/page-layout-rules";
import { app } from "../src/index";

const SCREENS = [...GUEST_SCREENS, ...HOST_SCREENS, ...PUBLIC_SCREENS];
const SKIPPED = ROUTES_WITHOUT_PAGE.flatMap((group) => group.routes);
const PLACE = { token: "a1".repeat(16), id: 7 };

const isOpenedByBrowser = (method: string) => method === "GET" || method === "ALL";
const routes = [...new Set(inspectRoutes(app).filter((route) => !route.isMiddleware && isOpenedByBrowser(route.method)).map((route) => `${route.method} ${route.path}`))];

describe("the layout check", () => {
  // Fails for a new page: add it to a list in e2e/page-layout-rules.ts, or say there why it has no page to look at.
  it("opens every page the Worker serves, or says why not", () => {
    const listed = [...SCREENS.map((screen) => screen.route), ...SKIPPED];
    expect([...new Set(listed)].sort()).toEqual(routes.sort());
  });

  it("skips no route it also opens", () => {
    const opened = new Set(SCREENS.map((screen) => screen.route));
    expect(SKIPPED.filter((route) => opened.has(route))).toEqual([]);
  });

  it("opens an address that its route answers", async () => {
    for (const { name, route, path } of SCREENS) {
      const pattern = route.split(" ")[1]!;
      const answer = await new Hono().get(pattern, (c) => c.text("here")).request(path(PLACE));
      expect(answer.status, name).toBe(200);
    }
  });

  it("names each screen once, so a known problem belongs to one", () => {
    const names = SCREENS.map((screen) => screen.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("newProblems", () => {
  const known = [{ screens: ["Share", "Look"], starts: 'text off screen: h1 "Donau', reason: "a test" }];
  const found = ['text off screen: h1 "Donaudampf" runs from 16 to 636 on a 320px screen'];

  it("reports what it is given", () => {
    expect(newProblems("Share", found, [])).toEqual(found);
  });

  it("leaves out a known problem only on its own screens, whatever its size", () => {
    expect(newProblems("Share", found, known)).toEqual([]);
    expect(newProblems("Look", ['text off screen: h1 "Donaudampf" runs from 16 to 900 on a 844px screen'], known)).toEqual([]);
    expect(newProblems("Stats", found, known)).toEqual(found);
  });

  it("still reports another problem on the same screen", () => {
    const other = 'control covered: button "Save" by #toast';
    expect(newProblems("Share", [...found, other], known)).toEqual([other]);
  });
});
