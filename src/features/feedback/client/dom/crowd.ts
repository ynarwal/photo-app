import { find } from "../../../../client/dom/find";
import { PEOPLE, angleTowards, angleTowardsCard, hasArrived, listenerCount, personSize, seats, walk, type Goal, type Person, type Point, type Seat, type Stage } from "../_crowd";

const SVG = "http://www.w3.org/2000/svg";
const SWAY_DEGREES = 7;
const SWAY_PER_PX = 0.16;
const CAMERA_HASTE = 2.4;
const NOD_PX = 4;
const LOOKS = 4;

type Figure = { body: SVGGElement; head: SVGCircleElement };
type Walker = Figure & { person: Person; seat: Seat; goal: Goal };

export type Crowd = {
  listen: (letters: number, isWriting: boolean) => void;
  nod: () => void;
  becomeCamera: (camera: SVGElement) => Promise<void>;
};

// The arms curve forward because a plain oval behind the head looks like an eye.
function drawFigure(index: number): Figure {
  const body = document.createElementNS(SVG, "g");
  const person = document.createElementNS(SVG, "g");
  const shoulders = document.createElementNS(SVG, "path");
  const head = document.createElementNS(SVG, "circle");
  body.setAttribute("class", `look-${index % LOOKS}`);
  person.setAttribute("transform", `scale(${personSize(index)})`);
  shoulders.setAttribute("class", "shoulders");
  shoulders.setAttribute("d", "M-14.5 -6C-14 6 14 6 14.5 -6");
  head.setAttribute("class", "head");
  head.setAttribute("r", "7");
  head.setAttribute("cy", "-1");
  person.append(shoulders, head);
  body.append(person);
  return { body, head };
}

function measure(stage: HTMLElement, card: Element): Stage {
  const around = stage.getBoundingClientRect();
  const box = card.getBoundingClientRect();
  return { width: around.width, height: around.height, card: { left: box.left - around.left, top: box.top - around.top, width: box.width, height: box.height } };
}

function centerOf(element: Element, origin: DOMRect): Point {
  const box = element.getBoundingClientRect();
  return { x: box.left - origin.left + box.width / 2, y: box.top - origin.top + box.height / 2 };
}

function draw({ body, person, goal }: Walker): void {
  const sway = hasArrived(person, goal) ? 0 : Math.sin(person.stride * SWAY_PER_PX) * SWAY_DEGREES;
  const degrees = (person.angle * 180) / Math.PI + sway;
  body.setAttribute("transform", `translate(${person.x.toFixed(1)} ${person.y.toFixed(1)}) rotate(${degrees.toFixed(1)})`);
}

export function setUpCrowd(stage: HTMLElement, card: Element, isStill: boolean): Crowd {
  const svg = find(stage, "#crowd", SVGSVGElement);
  let room = measure(stage, card);
  const walkers: Walker[] = seats(room).map((seat, index) => {
    const goal = { ...seat.away, angle: seat.awayAngle };
    return { ...drawFigure(index), seat, goal, person: { ...goal, stride: 0 } };
  });
  svg.append(...walkers.map(({ body }) => body));

  let letters = 0;
  let isWriting = false;
  let haste = 1;
  let isWalking = false;
  let lastTime = 0;
  let onArrival: (() => void) | null = null;

  const tick = (time: number): void => {
    for (const walker of walkers) {
      walker.person = walk(walker.person, walker.goal, time - lastTime, haste);
      draw(walker);
    }
    lastTime = time;
    isWalking = !walkers.every(({ person, goal }) => hasArrived(person, goal));
    if (isWalking) requestAnimationFrame(tick);
    else onArrival?.();
  };

  const setOff = (): void => {
    if (isWalking) return;
    isWalking = true;
    lastTime = performance.now();
    requestAnimationFrame(tick);
  };

  const gather = (): void => {
    const listening = isStill ? PEOPLE : listenerCount(letters, isWriting);
    walkers.forEach((walker, index) => {
      const { near, away, awayAngle } = walker.seat;
      if (index < listening) walker.goal = { ...near, angle: angleTowardsCard(near, room) };
      else walker.goal = { ...away, angle: listening > 0 ? angleTowardsCard(away, room) : awayAngle };
    });
    if (!isStill) return setOff();
    for (const walker of walkers) {
      walker.person = { ...walker.goal, stride: 0 };
      draw(walker);
    }
  };

  const resized = new ResizeObserver(() => {
    room = measure(stage, card);
    const places = seats(room);
    walkers.forEach((walker, index) => {
      walker.seat = places[index] ?? walker.seat;
    });
    gather();
  });
  resized.observe(stage);
  resized.observe(card);
  gather();

  return {
    listen: (nextLetters, nextIsWriting) => {
      letters = nextLetters;
      isWriting = nextIsWriting;
      gather();
    },
    nod: () => {
      if (isStill) return;
      walkers.slice(0, listenerCount(letters, isWriting)).forEach(({ head }, index) => {
        head.animate([{ transform: "none" }, { transform: `translateY(${-NOD_PX}px)` }, { transform: "none" }], { duration: 320, delay: (index % 7) * 45, easing: "ease-in-out", iterations: 2 });
      });
    },
    becomeCamera: (camera) => {
      resized.disconnect();
      const origin = stage.getBoundingClientRect();
      const lens = centerOf(find(camera, ".lens", SVGCircleElement), origin);
      const dots = [...camera.querySelectorAll(".person")];
      walkers.forEach((walker, index) => {
        const dot = dots[index];
        if (!dot) return;
        const spot = centerOf(dot, origin);
        walker.goal = { ...spot, angle: angleTowards(spot, lens) };
      });
      haste = CAMERA_HASTE;
      return new Promise((resolve) => {
        onArrival = () => {
          svg.replaceChildren();
          resolve();
        };
        setOff();
      });
    },
  };
}
