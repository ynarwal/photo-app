import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { servedStylesheet } from "../src";
import { MARKETING_CSS, MARKETING_STYLESHEET_URL } from "../src/pages/stylesheet";
import { largeEvent } from "./large-event";

async function stylesheetsOf(path: string, cookie = ""): Promise<string[]> {
  const response = await exports.default.fetch(`http://localhost:8787${path}`, { headers: { cookie } });
  const page = await response.text();
  return Array.from(page.matchAll(/<link rel="stylesheet" href="([^"]+)"/g), (link) => link[1]!);
}

it.each(["/", "/weddings", "/pricing", "/gift", "/organisers", "/feedback", "/privacy", "/terms"])("adds the marketing rules after the shared ones on %s", async (path) => {
  expect(await stylesheetsOf(path)).toEqual([servedStylesheet().url, MARKETING_STYLESHEET_URL]);
});

it("doesn't make guests or hosts wait for the marketing rules", async () => {
  const { id, token, guestCookie, hostCookie } = await largeEvent();
  expect(await stylesheetsOf(`/e/${token}`, guestCookie)).toEqual([servedStylesheet().url]);
  expect(await stylesheetsOf(`/host/events/${id}`, hostCookie)).toEqual([servedStylesheet().url]);
  expect(await stylesheetsOf("/login")).toEqual([servedStylesheet().url]);
  expect(servedStylesheet().css).not.toContain(".landing");
  expect(servedStylesheet().css.length).toBeLessThan(MARKETING_CSS.length * 1.5);
});
