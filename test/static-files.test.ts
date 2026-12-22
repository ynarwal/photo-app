import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { clientScriptUrl } from "../src/core/client-scripts";
import { CLIENT_SCRIPTS } from "../src/core/client-scripts.generated";
import * as fonts from "../src/fonts";
import headers from "../public/_headers?raw";

const PUBLIC_SCRIPTS = import.meta.glob<string>("../public/assets/*.js", { query: "?raw", import: "default", eager: true });
const PUBLIC_FONTS = Object.keys(import.meta.glob("../public/fonts/*.woff2"));
const FONT_PATHS = Object.entries(fonts).flatMap(([name, value]) => (name.endsWith("_FONT_PATH") ? [value] : []));

describe("files Cloudflare serves without running the Worker", () => {
  it("include every browser script at the address pages ask for, and no old ones", () => {
    const expected = Object.entries(CLIENT_SCRIPTS).map(([name, script]) => [`../public${clientScriptUrl(name)}`, script.code]);
    expect(PUBLIC_SCRIPTS).toEqual(Object.fromEntries(expected));
  });

  it("include every font", () => {
    expect(PUBLIC_FONTS.sort()).toEqual(FONT_PATHS.map((path) => `../public${path}`).sort());
  });

  it("are cached for as long as the Worker's own copies", async () => {
    for (const [folder, path] of [["/fonts/*", FONT_PATHS[0]!], ["/assets/*", clientScriptUrl("guest")]]) {
      const res = await exports.default.fetch(`https://example.com${path}`);
      expect(headers).toContain(`${folder}\n  Cache-Control: ${res.headers.get("cache-control")}\n`);
      await res.arrayBuffer();
    }
  });
});
