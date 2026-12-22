import { exports } from "cloudflare:workers";

function fieldValue(page: string, name: string): string | undefined {
  return page.match(new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`))?.[1];
}

// Opens an emailed sign-in link and presses its button, as a host does. Answers the link's own page when it has no button.
export async function openSignInLink(link: string): Promise<Response> {
  const opened = await exports.default.fetch(link, { redirect: "manual" });
  if (opened.status !== 200) return opened;
  const page = await opened.text();
  const form = new URLSearchParams();
  for (const name of ["token", "next"]) {
    const value = fieldValue(page, name);
    if (value !== undefined) form.set(name, value);
  }
  return exports.default.fetch(new URL("/login/verify", link).href, { method: "POST", body: form, redirect: "manual" });
}
