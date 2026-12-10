import { STYLES } from "./styles";

const LANDING_SUBHEAD = "Make an event for your wedding, trip or party. Guests scan a QR code and add their photos. No app, no sign-up for guests.";
const MOCK_TILE_COUNT = 12;

export function landingPage(isHost: boolean): string {
  const tiles = "<i></i>".repeat(MOCK_TILE_COUNT);
  const bandLabel = isHost ? "Your events" : "Sign in";
  const ctaHref = isHost ? "/host" : "/login";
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
<header class="appbar"><strong>Photos</strong><a href="${ctaHref}">${bandLabel}</a></header>
<main>
<div class="hero">
<h1>One link for everyone's photos.</h1>
<p>${LANDING_SUBHEAD}</p>
<p><a class="cta" href="${ctaHref}">${isHost ? "Your events" : "Create an event"}</a></p>
</div>
<div class="phone" aria-hidden="true">
<div class="screen">
<div class="mockband"><span>Sam and Alex's wedding</span><span class="mockcount">012</span></div>
<div class="mocktiles">${tiles}</div>
<b class="shutter"></b>
</div>
</div>
<div class="how">
<h2>How it works</h2>
<ol>
<li>Create an event and print its QR code.</li>
<li>Guests scan it and add photos from their camera roll.</li>
<li>Everyone sees every photo and can download them all.</li>
</ol>
<p><small style="color:var(--muted)">Looking for an event? Open the link or QR code your host shared.</small></p>
</div>
</main>
<footer><small>Events and their photos are deleted after 90 days. The host gets a warning email first and can extend once. Only people with the link can see them.</small></footer>
</body>
</html>`;
}
