import { byId, find } from "../../../../client/dom/find";
import { currentSection } from "../_section-nav";

const LINE_BELOW_NAV_PX = 24;

export function setUpSectionNav() {
  const nav = byId("section-nav");
  const track = find(nav, ".tabs");
  const links = [...track.querySelectorAll("a")];
  const sections = links.map((link) => byId(link.hash.slice(1)));
  let shown = -1;

  const update = () => {
    const line = nav.getBoundingClientRect().height + LINE_BELOW_NAV_PX;
    const isAtEnd = scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
    const current = currentSection({
      tops: sections.map((section) => section.getBoundingClientRect().top),
      line,
      isAtEnd,
      followed: links.findIndex((link) => link.hash === location.hash),
    });
    if (current === shown) return;
    shown = current;
    links.forEach((link, i) => {
      if (i === current) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
    const link = links[current];
    if (link) track.scrollTo({ left: link.offsetLeft - (track.clientWidth - link.offsetWidth) / 2 });
  };

  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", update);
  addEventListener("hashchange", update);
  update();
}
