// Runs inside the page, so it can use nothing from outside itself. Returns what is wrong with the page's layout, in words, or nothing.
// Each problem starts with its kind, so a known one can be named without its sizes.
export function layoutProblems(): string[] {
  const SLACK_PX = 2;
  // Two lines that share less of their height than this, or a line that loses less, touch only in the space around the letters.
  const LINE_SHARE = 0.3;
  // Waits off the page until the Tab key reaches it.
  const SKIP_LINK = "#skip-link, .skip-link";
  const problems = new Set<string>();
  const screenWidth = document.documentElement.clientWidth;

  type Box = { left: number; top: number; right: number; bottom: number };
  type Line = { element: Element; seen: Box; measure: () => Box };

  const freeze = document.createElement("style");
  // Without snapping, a strip can be scrolled just far enough to show any one of its buttons.
  freeze.textContent = "*, *::before, *::after { scroll-snap-type: none !important; transition: none !important; animation-duration: 0s !important; animation-delay: 0s !important; scroll-behavior: auto !important; }";
  document.head.append(freeze);
  const scrolled = [...document.querySelectorAll("*")].filter((el) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight).map((el) => ({ el, left: el.scrollLeft, top: el.scrollTop }));
  const putScrollsBack = (moved: typeof scrolled) => {
    for (const { el, left, top } of moved) {
      if (el.scrollLeft !== left) el.scrollLeft = left;
      if (el.scrollTop !== top) el.scrollTop = top;
    }
  };

  const nameOf = (el: Element): string => {
    const words = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
    const place = el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}${[...el.classList].map((name) => `.${name}`).join("")}`;
    return words ? `${place} "${words}"` : place;
  };
  const isShown = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.closest("[inert]") === null;
  const overlap = (a: Box, b: Box): Box => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
  const widthOf = (box: Box) => box.right - box.left;
  const heightOf = (box: Box) => box.bottom - box.top;

  // The boxes that hide what sticks out of them, from the nearest up. An absolute element escapes the ones it isn't placed in.
  type Clipper = { el: Element; hidesX: boolean; hidesY: boolean; scrollsX: boolean; scrollsY: boolean; endsInDots: boolean; dropsLines: boolean };
  const clippersFound = new Map<Element, Clipper[]>();
  const clippersOf = (el: Element): Clipper[] => {
    const found = clippersFound.get(el);
    if (found) return found;
    const clippers: Clipper[] = [];
    clippersFound.set(el, clippers);
    let isEscaping = false;
    for (let parent: Element | null = el; parent && parent !== document.body && parent !== document.documentElement; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      const isPlaced = style.position !== "static" || style.transform !== "none";
      if (isEscaping && !isPlaced) continue;
      isEscaping = style.position === "absolute";
      const hidesX = style.overflowX !== "visible";
      const hidesY = style.overflowY !== "visible";
      const canScroll = (overflow: string, length: number, room: number) => /auto|scroll/.test(overflow) && length > room + 1;
      if (hidesX || hidesY) {
        clippers.push({
          el: parent,
          hidesX,
          hidesY,
          scrollsX: canScroll(style.overflowX, parent.scrollWidth, parent.clientWidth),
          scrollsY: canScroll(style.overflowY, parent.scrollHeight, parent.clientHeight),
          endsInDots: style.textOverflow === "ellipsis",
          dropsLines: style.webkitLineClamp !== "none",
        });
      }
      if (style.position === "fixed") break;
    }
    return clippers;
  };

  const root = [...document.querySelectorAll("dialog[open]")].at(-1) ?? document.body;

  // The chosen tab, before anything below scrolls its bar.
  for (const tab of root.querySelectorAll("[aria-current]:not([aria-current=false]), [aria-pressed=true], [aria-selected=true]")) {
    const bar = clippersOf(tab).find((clipper) => clipper.scrollsX)?.el;
    if (!bar || !isShown(tab)) continue;
    const place = tab.getBoundingClientRect();
    const room = bar.getBoundingClientRect();
    // A tab wider than its bar is in view when it starts where the bar does.
    const isWiderThanBar = place.width > room.width;
    const isInside = place.left >= room.left - SLACK_PX && (isWiderThanBar || place.right <= room.right + SLACK_PX);
    if (!isInside) problems.add(`tab out of view: ${nameOf(tab)} is at ${Math.round(place.left)} to ${Math.round(place.right)} in a bar from ${Math.round(room.left)} to ${Math.round(room.right)}`);
  }

  if (document.documentElement.scrollWidth > screenWidth + 1) {
    const widest = [...root.querySelectorAll("*")].filter((el) => isShown(el) && el.getBoundingClientRect().right > screenWidth + 1).at(-1);
    problems.add(`page scrolls sideways: it is ${document.documentElement.scrollWidth}px wide on a ${screenWidth}px screen${widest ? `, up to ${nameOf(widest)}` : ""}`);
  }

  const lines: Line[] = [];
  const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (nodes.nextNode()) {
    const node = nodes.currentNode;
    const element = node.parentElement;
    if (!element || !node.textContent?.trim() || element.closest(`script, style, svg, option, [aria-hidden=true], ${SKIP_LINK}`) || !isShown(element)) continue;
    const clippers = clippersOf(element);
    const range = document.createRange();
    range.selectNodeContents(node);
    [...range.getClientRects()].forEach((box, index) => {
      let seen: Box = box;
      let cutBy: Element | null = null;
      for (const clipper of clippers) {
        const edge = clipper.el.getBoundingClientRect();
        const isCutSideways = clipper.hidesX && !clipper.scrollsX && !clipper.endsInDots && (seen.left < edge.left - SLACK_PX || seen.right > edge.right + SLACK_PX);
        const hiddenHeight = clipper.hidesY && !clipper.scrollsY && !clipper.dropsLines ? Math.max(edge.top - seen.top, 0) + Math.max(seen.bottom - edge.bottom, 0) : 0;
        const isCutAcross = hiddenHeight > heightOf(box) * LINE_SHARE;
        if (isCutSideways || isCutAcross) cutBy ??= clipper.el;
        const kept = { left: clipper.hidesX ? edge.left : -Infinity, right: clipper.hidesX ? edge.right : Infinity, top: clipper.hidesY ? edge.top : -Infinity, bottom: clipper.hidesY ? edge.bottom : Infinity };
        seen = overlap(seen, kept);
      }
      const isSeen = widthOf(seen) > SLACK_PX && heightOf(seen) > heightOf(box) * LINE_SHARE;
      const isAboveThePage = seen.bottom + scrollY <= 0;
      if (!isSeen || isAboveThePage) return;
      if (cutBy) problems.add(`text cut off: ${nameOf(element)} in ${nameOf(cutBy)}`);
      const isOffScreen = seen.left < -SLACK_PX || seen.right > screenWidth + SLACK_PX;
      if (isOffScreen) problems.add(`text off screen: ${nameOf(element)} runs from ${Math.round(seen.left)} to ${Math.round(seen.right)} on a ${screenWidth}px screen`);
      lines.push({ element, seen, measure: () => range.getClientRects()[index]! });
    });
  }

  const shared = (a: Box, b: Box): Box | null => {
    const both = overlap(a, b);
    const isShared = widthOf(both) > SLACK_PX + 1 && heightOf(both) > Math.min(heightOf(a), heightOf(b)) * LINE_SHARE;
    return isShared ? both : null;
  };
  const isSolid = (el: Element): boolean => {
    const { backgroundColor, backgroundImage, backdropFilter } = getComputedStyle(el);
    // The last number of "rgba(0, 0, 0, 0.5)" or "color(srgb 0 0 0 / 0.5)".
    const seeThrough = /(?:\/|^rgba\(.*,)\s*([\d.]+)\)$/.exec(backgroundColor);
    const alpha = seeThrough ? Number(seeThrough[1]) : 1;
    return alpha > 0.8 || backgroundImage !== "none" || (backdropFilter ?? "none") !== "none" || el.matches("img, video, canvas");
  };
  // Both can be read at a point when nothing solid lies between them there.
  const areBothSeenAt = (a: Element, b: Element, x: number, y: number): boolean => {
    const stack = document.elementsFromPoint(x, y);
    const depths = [a, b].map((el) => stack.findIndex((hit) => el.contains(hit)));
    if (depths.includes(-1)) return false;
    const [upper, lower] = [Math.min(...depths), Math.max(...depths)];
    return !stack.slice(upper, lower).some(isSolid);
  };
  const letEverythingBeHit = document.createElement("style");
  letEverythingBeHit.textContent = "* { pointer-events: auto !important; }";
  document.head.append(letEverythingBeHit);
  lines.forEach((a, index) => {
    for (const b of lines.slice(index + 1)) {
      const atRest = a.element === b.element ? null : shared(a.seen, b.seen);
      if (!atRest) continue;
      const isOnScreen = atRest.top >= 0 && atRest.bottom <= innerHeight;
      if (!isOnScreen) a.element.scrollIntoView({ block: "center", inline: "nearest" });
      const both = isOnScreen ? atRest : shared(a.measure(), b.measure());
      if (both && areBothSeenAt(a.element, b.element, (both.left + both.right) / 2, (both.top + both.bottom) / 2)) {
        problems.add(`text over text: ${nameOf(a.element)} and ${nameOf(b.element)} share ${Math.round(widthOf(both))} by ${Math.round(heightOf(both))}px`);
      }
      if (!isOnScreen) putScrollsBack(scrolled);
    }
  });
  letEverythingBeHit.remove();

  for (const control of root.querySelectorAll<HTMLElement>("button:enabled, a[href], input:enabled:not([type=hidden]), select:enabled, textarea:enabled, summary, [role=button]")) {
    if (!isShown(control) || control.matches(SKIP_LINK)) continue;
    const clippers = clippersOf(control.parentElement ?? control);
    control.scrollIntoView({ block: "center", inline: "nearest" });
    // Only a script can scroll a box that hides its overflow, so a person never sees what is past its edge.
    putScrollsBack(scrolled.filter(({ el }) => clippers.some((clipper) => clipper.el === el && !clipper.scrollsX && !clipper.scrollsY)));
    const [box] = control.getClientRects();
    // Kept for keyboards and screen readers only.
    if (!box || box.width <= 1 || box.height <= 1 || box.bottom + scrollY <= 0) continue;
    const canScrollSideways = clippers.some((clipper) => clipper.scrollsX);
    const isPastTheEdge = box.left < -SLACK_PX || box.right > screenWidth + SLACK_PX;
    if (isPastTheEdge && !canScrollSideways) {
      problems.add(`control off screen: ${nameOf(control)} is at ${Math.round(box.left)} to ${Math.round(box.right)} on a ${screenWidth}px screen`);
      continue;
    }
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    const labels = control instanceof HTMLInputElement ? [...(control.labels ?? [])] : [];
    const takesTheTap = hit !== null && [control, ...labels].some((el) => el.contains(hit));
    if (!takesTheTap) problems.add(hit ? `control covered: ${nameOf(control)} by ${nameOf(hit)}` : `control off screen: ${nameOf(control)} can't be scrolled into view`);
  }

  putScrollsBack(scrolled);
  freeze.remove();
  return [...problems];
}
