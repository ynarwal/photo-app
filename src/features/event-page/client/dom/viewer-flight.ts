import { find } from "../../../../client/dom/find";
import { centreOf, dragPose, poseCss, poseFor, progressSpeed, REST, spring, type Point, type Pose, type Rect } from "../_flight";
import { pullLook } from "../_pull-down";
import { timingOf } from "./motion";

type FlightHost = {
  viewer: HTMLDialogElement;
  tile(): HTMLElement | undefined;
  restingBox(): Rect;
  shownBox(): Rect;
  shownPicture(): HTMLImageElement | HTMLVideoElement;
};

const FADE_MS = 250;
const FADE_EASING = "cubic-bezier(0.2, 0, 0, 1)";
const LANDING_WAIT_MS = 400;

export function tileOnScreen(button: HTMLElement | undefined): HTMLImageElement | null {
  const img = button?.querySelector("img");
  if (!img || !img.complete || img.naturalWidth === 0) return null;
  const box = img.getBoundingClientRect();
  const isOnScreen = box.width > 0 && box.bottom > 0 && box.top < innerHeight;
  return isOnScreen ? img : null;
}

export function bringTileIntoView(button: HTMLElement): void {
  const img = find(button, "img", HTMLImageElement);
  const headerBottom = Math.max(0, document.getElementById("top")?.getBoundingClientRect().bottom ?? 0);
  const box = img.getBoundingClientRect();
  const isFullyShown = box.top >= headerBottom && box.bottom <= innerHeight;
  if (!isFullyShown) img.scrollIntoView({ block: "center", behavior: "instant" });
}

function hasLanded(animation: Animation): Promise<boolean> {
  return animation.finished.then(
    () => true,
    () => false,
  );
}

// The photo or video flying between its grid tile and the stage, or following a finger that pulls it down.
// While it flies, a lone copy (the flyer) stands in for the stage's centre slide.
export function setUpFlight({ viewer, tile: currentTile, restingBox, shownBox, shownPicture }: FlightHost) {
  const flyer = document.createElement("div");
  const photo = document.createElement("img");
  const frame = document.createElement("canvas");
  flyer.id = "flyer";
  flyer.hidden = true;
  photo.alt = "";
  flyer.append(photo, frame);
  viewer.prepend(flyer);
  const controls = find(viewer, ".col");
  let flight: Animation | null = null;
  let fades: Animation[] = [];
  let hiddenTile: HTMLElement | null = null;

  function hideTile(tile: HTMLElement | null): void {
    if (hiddenTile) hiddenTile.style.visibility = "";
    hiddenTile = tile;
    if (tile) tile.style.visibility = "hidden";
  }

  function draw(picture: HTMLImageElement | HTMLVideoElement, box: Rect): void {
    const isVideo = picture instanceof HTMLVideoElement;
    photo.hidden = isVideo;
    frame.hidden = !isVideo;
    if (!isVideo) {
      photo.src = picture.currentSrc;
      return;
    }
    frame.width = Math.round(box.width * devicePixelRatio);
    frame.height = Math.round(box.height * devicePixelRatio);
    frame.getContext("2d")?.drawImage(picture, 0, 0, frame.width, frame.height);
  }

  function takeOff(picture: HTMLImageElement | HTMLVideoElement, tile: HTMLElement | null, pose: Pose): void {
    const box = restingBox();
    draw(picture, box);
    Object.assign(flyer.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` }, poseCss(pose));
    flyer.hidden = false;
    viewer.classList.add("flying");
    hideTile(tile);
  }

  function replaceFades(next: Animation[]): void {
    for (const fade of fades) fade.cancel();
    fades = next;
  }

  function land(): void {
    flight?.cancel();
    flight = null;
    replaceFades([]);
    flyer.hidden = true;
    photo.removeAttribute("src");
    viewer.classList.remove("flying");
    hideTile(null);
  }

  function flyTo(pose: Pose, speed: number): Animation {
    flight?.commitStyles();
    flight?.cancel();
    const from = { transform: flyer.style.transform, clipPath: flyer.style.clipPath };
    flight = flyer.animate([from, poseCss(pose)], { ...timingOf(spring(speed)), fill: "both" });
    return flight;
  }

  function flyerCentre(box: Rect): Point {
    const offset = new DOMMatrixReadOnly(getComputedStyle(flyer).transform);
    const centre = centreOf(box);
    return { x: centre.x + offset.e, y: centre.y + offset.f };
  }

  // Only the controls show in .col while the flyer stands in for the photo, so fading it fades just the controls.
  function fadeControls(direction: "in" | "out"): void {
    const isIn = direction === "in";
    const options: KeyframeAnimationOptions = { duration: FADE_MS, easing: FADE_EASING, fill: isIn ? "none" : "forwards" };
    const backdrop = getComputedStyle(viewer).backgroundColor;
    const opacity = Number(getComputedStyle(controls).opacity);
    replaceFades([
      viewer.animate({ backgroundColor: isIn ? ["transparent", backdrop] : [backdrop, "transparent"] }, options),
      controls.animate({ opacity: isIn ? [0, 1] : [opacity, 0] }, options),
    ]);
  }

  return {
    land,
    isMoving: () => flight?.playState === "running",
    // The flyer holds still over the stage a little longer if the sharp photo hasn't arrived, so the blurred placeholder doesn't flash.
    async flyIn(tile: HTMLImageElement, from: Rect, isSharp: Promise<void>): Promise<void> {
      takeOff(tile, tile, poseFor(restingBox(), from));
      const animation = flyTo(REST, 0);
      fadeControls("in");
      if (!(await hasLanded(animation))) return;
      await Promise.race([isSharp, new Promise((resolve) => setTimeout(resolve, LANDING_WAIT_MS))]);
      if (flight === animation) land();
    },
    async flyOut(release: Point): Promise<void> {
      const button = currentTile();
      if (button) bringTileIntoView(button);
      const tile = tileOnScreen(button);
      if (!tile) {
        const fade = viewer.animate({ opacity: [1, 0], transform: ["none", "scale(0.92)"] }, { duration: FADE_MS, easing: FADE_EASING, fill: "forwards" });
        replaceFades([fade]);
        await hasLanded(fade);
        return;
      }
      const box = restingBox();
      if (flyer.hidden) takeOff(shownPicture(), tile, poseFor(box, shownBox()));
      else hideTile(tile);
      const to = tile.getBoundingClientRect();
      const animation = flyTo(poseFor(box, to), progressSpeed(release, flyerCentre(box), centreOf(to)));
      fadeControls("out");
      await hasLanded(animation);
    },
    pickUp(): void {
      land();
      takeOff(shownPicture(), currentTile()?.querySelector("img") ?? null, REST);
    },
    follow(box: Rect, grab: Point, moved: Point): void {
      const { scale, fade } = pullLook(moved, innerHeight);
      Object.assign(flyer.style, poseCss(dragPose(box, grab, moved, scale)));
      viewer.style.setProperty("--fade", String(fade));
    },
    async settleBack(release: Point): Promise<void> {
      const box = restingBox();
      const speed = progressSpeed(release, flyerCentre(box), centreOf(box));
      const faded = getComputedStyle(viewer).backgroundColor;
      viewer.style.removeProperty("--fade");
      const backdrop = getComputedStyle(viewer).backgroundColor;
      const animation = flyTo(REST, speed);
      replaceFades([viewer.animate({ backgroundColor: [faded, backdrop] }, { duration: FADE_MS, easing: FADE_EASING })]);
      if (await hasLanded(animation)) land();
    },
  };
}
