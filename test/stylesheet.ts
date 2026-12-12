import { exports } from "cloudflare:workers";

// Reads a page's HTML with its linked shared stylesheet inlined, so tests can assert on the page's CSS.
export async function textWithCss(response: Response): Promise<string> {
  const html = await response.text();
  const link = /<link rel="stylesheet" href="(\/assets\/styles\.[0-9a-f]+\.css)">/.exec(html);
  if (!link) return html;
  const css = await (await exports.default.fetch(`https://example.com${link[1]}`)).text();
  return html.replace(link[0], `<style>${css}</style>`);
}
