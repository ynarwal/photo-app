export type Size = { width: number; height: number };
export type Point = [x: number, y: number];

const STEPS: Record<string, Point> = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.04], ArrowDown: [0, 0.04] };

const inFrame = (share: number) => Math.min(Math.max(share, 0), 1);

// The photo fills the frame and is cropped towards `focus`, the way `object-position` crops it.
function photoIn(frame: Size, photo: Size, [focusX, focusY]: Point) {
  const scale = Math.max(frame.width / photo.width, frame.height / photo.height);
  const width = photo.width * scale;
  const height = photo.height * scale;
  return { width, height, left: (frame.width - width) * focusX, top: (frame.height - height) * focusY };
}

// Where in the frame the detail at `focus` shows. All points are shares of a width and a height.
export function placeOf(focus: Point, frame: Size, photo: Size): Point {
  const { width, height, left, top } = photoIn(frame, photo, focus);
  return [inFrame((left + focus[0] * width) / frame.width), inFrame((top + focus[1] * height) / frame.height)];
}

export function pointAt(x: number, y: number, frame: Size): Point {
  return [inFrame(x / frame.width), inFrame(y / frame.height)];
}

export function nudged([x, y]: Point, key: string): Point | null {
  const step = STEPS[key];
  return step ? [inFrame(x + step[0]), inFrame(y + step[1])] : null;
}

// The lens shows the same photo `zoom` times bigger, moved so that what is under the lens's middle stays there.
export function lensOver([x, y]: Point, { frame, photo, focus, lens, zoom }: { frame: Size; photo: Size; focus: Point; lens: number; zoom: number }) {
  const shown = photoIn(frame, photo, focus);
  const [left, top] = [x * frame.width, y * frame.height];
  return {
    left: left - lens / 2,
    top: top - lens / 2,
    width: shown.width * zoom,
    height: shown.height * zoom,
    photoLeft: lens / 2 - (left - shown.left) * zoom,
    photoTop: lens / 2 - (top - shown.top) * zoom,
  };
}
