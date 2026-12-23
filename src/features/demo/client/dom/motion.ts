type Box = { left: number; top: number; width: number; height: number };
type Stop = { to: Box; ms: number; turn?: number; rest?: number; isGone?: boolean };

const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const CHEER_MS = 1900;
const cheering = new Map<HTMLElement, number>();

export function isStill(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function boxOf(element: Element): Box {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { left, top, width, height };
}

export function isOnScreen(element: Element): boolean {
  const { top, bottom, height } = element.getBoundingClientRect();
  return height > 0 && bottom > 0 && top < innerHeight;
}

// Flies a copy of the picture from stop to stop and takes it away. With reduced motion nothing flies.
export async function fly(picture: Element, stops: Stop[], className = ""): Promise<void> {
  if (isStill() || !isOnScreen(picture)) return;
  const from = boxOf(picture);
  const flyer = document.createElement("div");
  flyer.className = `landing-flyer ${className}`.trim();
  flyer.style.width = `${from.width}px`;
  flyer.style.height = `${from.height}px`;
  flyer.append(picture.cloneNode(true));
  document.body.append(flyer);
  let transform = `translate(${from.left}px, ${from.top}px)`;
  for (const { to, ms, turn = 0, rest = 0, isGone = false } of stops) {
    const scale = Math.max(to.width / from.width, 0.05);
    const left = to.left + (to.width - from.width * scale) / 2;
    const top = to.top + (to.height - from.height * scale) / 2;
    const next = `translate(${left}px, ${top}px) rotate(${turn}deg) scale(${scale})`;
    const flight = flyer.animate([{ transform, opacity: 1 }, { transform: next, opacity: isGone ? 0 : 1 }], { duration: ms, easing: EASE, fill: "forwards" });
    await flight.finished;
    transform = next;
    if (rest) await new Promise((done) => setTimeout(done, rest));
  }
  flyer.remove();
}

export function cheer(section: HTMLElement): void {
  clearTimeout(cheering.get(section));
  section.classList.remove("cheer");
  void section.offsetWidth;
  section.classList.add("cheer");
  cheering.set(section, setTimeout(() => section.classList.remove("cheer"), CHEER_MS));
}
