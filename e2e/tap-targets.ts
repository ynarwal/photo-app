import type { MeasuredControl } from "./tap-target-rules";

// Runs inside the page, so it may use nothing from outside its own body.
export function measureControls(rootSelector: string): MeasuredControl[] {
  const FURTHEST_PX = 44;
  const describe = (el: Element | null): string => {
    if (!el) return "nothing";
    if (el.id) return `#${el.id}`;
    const classes = [...el.classList].map((name) => `.${name}`).join("");
    const words = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 30);
    return `${el.tagName.toLowerCase()}${classes}${words ? ` "${words}"` : ""}`;
  };
  const nameOf = (el: Element): string => {
    const labelledBy = (el.getAttribute("aria-labelledby") ?? "").split(" ").filter(Boolean);
    const label = labelledBy.map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
    const pictures = [...el.querySelectorAll("img[alt], [aria-label]")].map((part) => part.getAttribute("alt") ?? part.getAttribute("aria-label") ?? "");
    const words = [...el.childNodes].map((node) => (node instanceof Element && node.closest("[aria-hidden=true]") ? "" : (node.textContent ?? ""))).join("");
    return [label, el.getAttribute("aria-label"), words, ...pictures, el.getAttribute("title")].find((text) => text?.trim()) ?? "";
  };
  const root = document.querySelector(rootSelector);
  if (!root) throw new Error(`${rootSelector} is not on the page`);
  const measured: MeasuredControl[] = [];
  // The skip link waits above the page until the Tab key reaches it.
  for (const el of root.querySelectorAll<HTMLElement>("button, a[href]:not(#skip-link, .skip-link), [role=button]")) {
    const isEnabled = !(el instanceof HTMLButtonElement && el.disabled) && el.closest("[inert]") === null;
    const isShown = el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    if (!isEnabled || !isShown) continue;
    el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    const box = el.getBoundingClientRect();
    // Kept for keyboards and screen readers only.
    const isHiddenFromEye = box.width <= 1 || box.height <= 1;
    if (isHiddenFromEye) continue;
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const takesTapAt = (left: number, top: number) => el.contains(document.elementFromPoint(left, top));
    const reach = (stepX: number, stepY: number): number => {
      let distance = 0;
      while (distance < FURTHEST_PX && takesTapAt(x + stepX * (distance + 1), y + stepY * (distance + 1))) distance++;
      return distance;
    };
    const isCovered = !takesTapAt(x, y);
    measured.push({
      control: describe(el),
      name: nameOf(el),
      tapWidth: isCovered ? 0 : reach(-1, 0) + reach(1, 0) + 1,
      tapHeight: isCovered ? 0 : reach(0, -1) + reach(0, 1) + 1,
      coveredBy: isCovered ? describe(document.elementFromPoint(x, y)) : null,
    });
  }
  return measured;
}
