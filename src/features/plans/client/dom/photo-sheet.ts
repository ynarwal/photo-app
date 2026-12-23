import { gapFor, layoutFor, photosAt, type SheetSize } from "../_photo-sheet";

// Each photo is kept at three widths, so 500 small ones are quick to draw.
const WIDTHS = [360, 120, 48];

function squareOf(source: HTMLImageElement | HTMLCanvasElement, width: number, height: number, side: number): HTMLCanvasElement {
  const square = document.createElement("canvas");
  square.width = side;
  square.height = side;
  const crop = Math.min(width, height);
  square.getContext("2d")?.drawImage(source, (width - crop) / 2, (height - crop) / 2, crop, crop, 0, 0, side, side);
  return square;
}

async function loadPhoto(src: string): Promise<HTMLCanvasElement[]> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const squares: HTMLCanvasElement[] = [];
  for (const side of WIDTHS) {
    const larger = squares.at(-1);
    squares.push(larger ? squareOf(larger, larger.width, larger.height, side) : squareOf(image, image.naturalWidth, image.naturalHeight, side));
  }
  return squares.reverse();
}

export type PhotoSheet = { paint: (position: number) => void; fit: () => void };

// A photo that hasn't loaded, or can't, shows as a plain square.
export function photoSheet(canvas: HTMLCanvasElement, guests: number[]): PhotoSheet {
  const sources = (canvas.dataset.photos ?? "").split(" ");
  const photos = new Map<number, HTMLCanvasElement[]>();
  const context = canvas.getContext("2d");
  let sizes: SheetSize[] = [];
  let ratio = 1;
  let tray = { width: 0, height: 0 };
  let blank = "";
  let painted = 0;

  function paint(position: number): void {
    painted = position;
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, tray.width, tray.height);
    context.fillStyle = blank;
    for (const { photo, x, y, side, shown } of photosAt(position, sizes, sources.length)) {
      if (shown === 0) continue;
      const gap = gapFor(side);
      const drawnSide = Math.max(0, side - gap);
      context.globalAlpha = shown;
      const squares = photos.get(photo);
      const square = squares?.find((each) => each.width >= side * ratio) ?? squares?.at(-1);
      if (square) context.drawImage(square, x + gap / 2, y + gap / 2, drawnSide, drawnSide);
      else context.fillRect(x + gap / 2, y + gap / 2, drawnSide, drawnSide);
    }
  }

  function fit(): void {
    tray = { width: canvas.clientWidth, height: canvas.clientHeight };
    ratio = devicePixelRatio || 1;
    canvas.width = Math.round(tray.width * ratio);
    canvas.height = Math.round(tray.height * ratio);
    blank = getComputedStyle(canvas).color;
    sizes = guests.map((count) => ({ guests: count, layout: layoutFor(count, tray) }));
    paint(painted);
  }

  const loading = sources.map((src, i) => loadPhoto(src).then((squares) => photos.set(i, squares)));
  void Promise.allSettled(loading).then(() => paint(painted));
  return { paint, fit };
}
