import { fling, type Point, type Rect, type Sample } from "../_flight";
import { closesOnRelease, startsPull } from "../_pull-down";
import type { setUpFlight } from "./viewer-flight";

type PullHost = {
  areas: HTMLElement[];
  flight: ReturnType<typeof setUpFlight>;
  reducedMotion: MediaQueryList;
  restingBox(): Rect;
  isBlocked(): boolean;
  onStart(): void;
  onTap(): void;
  onBack(): void;
  close(release: Point): void;
};

type Pull = { start: Point; box: Rect; isActive: boolean; samples: Sample[] };

// Pulling the photo or video down moves it with the finger, and letting go closes it or lets it spring back.
export function setUpPullDown({ areas, flight, reducedMotion, restingBox, isBlocked, onStart, onTap, onBack, close }: PullHost) {
  let pull: Pull | null = null;
  let hasJustPulled = false;

  function begin(e: PointerEvent): void {
    if (!e.isPrimary) return;
    hasJustPulled = false;
    if (isBlocked()) return;
    pull = { start: { x: e.clientX, y: e.clientY }, box: restingBox(), isActive: false, samples: [] };
  }

  function move(this: HTMLElement, e: PointerEvent): void {
    if (!pull) return;
    const moved = { x: e.clientX - pull.start.x, y: e.clientY - pull.start.y };
    if (!pull.isActive && startsPull(moved)) {
      pull.isActive = true;
      this.setPointerCapture(e.pointerId);
      onStart();
      if (!reducedMotion.matches) flight.pickUp();
    }
    if (!pull.isActive || reducedMotion.matches) return;
    pull.samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    flight.follow(pull.box, pull.start, moved);
  }

  async function springBack(release: Point): Promise<void> {
    if (!reducedMotion.matches) await flight.settleBack(release);
    onBack();
  }

  function end(e: PointerEvent): void {
    if (!pull) return;
    const { start, isActive, samples } = pull;
    pull = null;
    if (!isActive) {
      onTap();
      return;
    }
    hasJustPulled = true;
    const isLetGo = e.type === "pointerup";
    const release = fling(isLetGo ? [...samples, { x: e.clientX, y: e.clientY, t: e.timeStamp }] : samples);
    if (isLetGo && closesOnRelease({ pulledBy: e.clientY - start.y, speed: release.y })) close(release);
    else void springBack(release);
  }
  for (const area of areas) {
    area.addEventListener("pointerdown", begin);
    area.addEventListener("pointermove", move);
    area.addEventListener("pointerup", end);
    area.addEventListener("pointercancel", end);
  }

  return {
    cancel: () => {
      const isUnderWay = pull?.isActive === true;
      pull = null;
      if (!isUnderWay) return;
      hasJustPulled = true;
      void springBack({ x: 0, y: 0 });
    },
    // A mouse button let go after a pull also clicks.
    hasJustPulled: () => hasJustPulled,
  };
}
