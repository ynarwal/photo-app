import { STYLES } from "./styles";

const LANDING_SUBHEAD = "Make an event for your wedding, trip or party. Guests scan a QR code and add their photos. No app, no sign-up for guests.";
const LANDING_TILES = [
  "color-mix(in srgb, var(--accent) 70%, var(--bg))",
  "color-mix(in srgb, var(--fg) 40%, var(--bg))",
  "color-mix(in srgb, var(--muted) 60%, var(--bg))",
  "var(--accent)",
  "color-mix(in srgb, var(--accent) 35%, var(--bg))",
  "color-mix(in srgb, var(--fg) 65%, var(--bg))",
  "var(--muted)",
  "color-mix(in srgb, var(--accent) 50%, var(--fg))",
  "color-mix(in srgb, var(--fg) 25%, var(--bg))",
  "color-mix(in srgb, var(--accent) 50%, var(--muted))",
  "color-mix(in srgb, var(--muted) 35%, var(--bg))",
  "color-mix(in srgb, var(--accent) 20%, var(--fg))",
];

export function landingPage(isHost: boolean): string {
  const tiles = LANDING_TILES.map((fill) => `<i style="background:${fill}"></i>`).join("");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Photos: one link for everyone's photos</title>
<meta name="description" content="${LANDING_SUBHEAD}">
${STYLES}
</head>
<body class="landing">
<main>
<div>
<h1>One link for everyone's photos.</h1>
<p>${LANDING_SUBHEAD}</p>
<p><a class="cta" href="${isHost ? "/host" : "/login"}">${isHost ? "Your events" : "Create an event"}</a></p>
${isHost ? "" : `<p><small>Already have an event? <a href="/login">Sign in</a></small></p>`}
<h2>How it works</h2>
<ol>
<li>Create an event and print its QR code.</li>
<li>Guests scan it and add photos from their camera roll.</li>
<li>Everyone sees every photo and can download them all.</li>
</ol>
<p><small style="color:var(--muted)">Looking for an event? Open the link or QR code your host shared.</small></p>
</div>
<div class="phone" aria-hidden="true">
<div class="screen">
<header><div><strong>Sam and Alex's wedding</strong><span>12 photos</span></div><b class="pill">Download all</b></header>
<div class="tiles">${tiles}</div>
<b class="add"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></b>
</div>
</div>
</main>
<footer><small>Events and their photos are deleted after 90 days. The host gets a warning email first and can extend once. Only people with the link can see them.</small></footer>
</body>
</html>`;
}
