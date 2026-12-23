import { escapeHtml, homeLink, safeHtml, trusted, type SafeHtml } from "../core/html";

const PAGES = [
  { href: "/pricing", label: "Pricing", about: "What each size costs" },
  { href: "/gift", label: "Gift an event", about: "For someone’s wedding or party" },
  { href: "/organisers", label: "For organisers", about: "Planners, venues and companies" },
] as const;

export type SitePage = (typeof PAGES)[number]["href"];
type SiteBar = { isHost: boolean; current?: SitePage };

// The button opens the menu by itself, as a popover. With this script it opens as a modal sheet, which keeps the focus inside.
const MENU_CODE = safeHtml`
(() => {
const menu = document.getElementById("site-menu");
const isOutside = ({ clientX, clientY }) => {
  const box = menu.getBoundingClientRect();
  return clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom;
};
document.querySelector(".menu-open").addEventListener("click", (e) => {
  e.preventDefault();
  menu.showModal();
});
menu.addEventListener("click", (e) => {
  const isClose = e.target.closest("button") !== null;
  if (!isClose && !(e.target === menu && isOutside(e))) return;
  e.preventDefault();
  menu.close();
});
matchMedia("(min-width: 900px)").addEventListener("change", () => menu.close());
addEventListener("pagehide", () => menu.close());
})();
`;
trusted(MENU_CODE);

function joined(parts: SafeHtml[]): SafeHtml {
  return parts.reduce((all, part) => safeHtml`${all}${part}`);
}

// The top row of every marketing page: the name, the links and, on narrow screens, the Menu button with its sheet.
export function siteBar({ isHost, current }: SiteBar): SafeHtml {
  const account = isHost ? safeHtml`<a href="/host">Your events</a>` : safeHtml`<a href="/login">Sign in</a>`;
  const mark = (href: SitePage) => (href === current ? safeHtml` aria-current="page"` : safeHtml``);
  const links = joined(PAGES.map(({ href, label }) => safeHtml`<a href="${escapeHtml(href)}"${mark(href)}>${escapeHtml(label)}</a>`));
  const rows = joined(PAGES.map(({ href, label, about }) => safeHtml`<a href="${escapeHtml(href)}"${mark(href)}><span>${escapeHtml(label)}</span> <small>${escapeHtml(about)}</small></a>`));
  return safeHtml`<div class="brand">${homeLink()}<nav aria-label="Site">${links}${account}</nav><button type="button" class="menu-open" popovertarget="site-menu" aria-haspopup="dialog">Menu</button></div>
<dialog id="site-menu" class="sheet" popover aria-label="Menu"><nav aria-label="Site">${rows}${account}</nav><button type="button" class="secondary" popovertarget="site-menu" popovertargetaction="hide">Close</button></dialog>
<script>${MENU_CODE}</script>`;
}
