import { expect, it } from "vitest";
import { ConverterMissing, prepare as prepareFile } from "../src/features/event-page/client/_prepare";

type Prepare = (file: File) => Promise<unknown>;

async function loadPrepare(bitmaps: { closed: number }[], failDraw: boolean): Promise<Prepare> {
  const createImageBitmap = async (_source: unknown) => {
    const bitmap = { width: 4000, height: 3000, closed: 0, close() { this.closed += 1; } };
    bitmaps.push(bitmap);
    return bitmap;
  };
  const createCanvas = () => ({
    width: 0,
    height: 0,
    getContext: () => ({ fillRect() {}, drawImage: () => { if (failDraw) throw new Error("draw failed"); } }),
    toBlob: (done: (blob: Blob) => void) => done(new Blob(["x"])),
  });
  const decodeHeic = async () => ({});
  const tools = { createBitmap: createImageBitmap, readSize: async () => null, createCanvas, decodeHeic };
  return (file) => prepareFile(tools, file);
}

it("closes the decoded bitmap once its copies are drawn", async () => {
  const bitmaps: { closed: number }[] = [];
  const prepare = await loadPrepare(bitmaps, false);
  await prepare(new File(["x"], "a.jpg", { type: "image/jpeg" }));
  expect(bitmaps.map((b) => b.closed)).toEqual([1]);
});

it("closes the bitmap of a HEIC photo after drawing the JPEG original", async () => {
  const bitmaps: { closed: number }[] = [];
  const prepare = await loadPrepare(bitmaps, false);
  await prepare(new File(["x"], "a.heic", { type: "image/heic" }));
  expect(bitmaps.map((b) => b.closed)).toEqual([1]);
});

it("closes the bitmap even when drawing fails", async () => {
  const bitmaps: { closed: number }[] = [];
  const prepare = await loadPrepare(bitmaps, true);
  await expect(prepare(new File(["x"], "a.jpg", { type: "image/jpeg" }))).rejects.toThrow("draw failed");
  expect(bitmaps.map((b) => b.closed)).toEqual([1]);
});

function sizedTools(size: { width: number; height: number } | null, calls: unknown[]) {
  return {
    createBitmap: async (_source: unknown, resize?: unknown) => {
      calls.push(resize);
      return { width: 10, height: 10, close() {} };
    },
    readSize: async () => size,
    createCanvas: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ fillRect() {}, drawImage() {} }),
      toBlob: (done: (blob: Blob) => void) => done(new Blob(["x"])),
    }),
    decodeHeic: async () => ({}),
  };
}

it("decodes a large landscape photo straight to 1600px wide", async () => {
  const calls: unknown[] = [];
  await prepareFile(sizedTools({ width: 6000, height: 4000 }, calls), new File(["x"], "a.jpg", { type: "image/jpeg" }));
  expect(calls).toEqual([{ resizeWidth: 1600 }]);
});

it("decodes a large portrait photo straight to 1600px tall", async () => {
  const calls: unknown[] = [];
  await prepareFile(sizedTools({ width: 3000, height: 4000 }, calls), new File(["x"], "a.jpg", { type: "image/jpeg" }));
  expect(calls).toEqual([{ resizeHeight: 1600 }]);
});

it("decodes a small photo, or one of unknown size, in full", async () => {
  const calls: unknown[] = [];
  const file = new File(["x"], "a.jpg", { type: "image/jpeg" });
  await prepareFile(sizedTools({ width: 1200, height: 800 }, calls), file);
  await prepareFile(sizedTools(null, calls), file);
  expect(calls).toEqual([undefined, undefined]);
});

it("draws the thumbnail from the display-size canvas, not the full photo", async () => {
  const drawn: { width: number; source: { width: number } }[] = [];
  const tools = {
    createBitmap: async () => ({ width: 4000, height: 3000, close() {} }),
    readSize: async () => null,
    createCanvas: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({ fillRect() {}, drawImage: (source: { width: number }) => drawn.push({ width: canvas.width, source: { width: source.width } }) }),
        toBlob: (done: (blob: Blob) => void) => done(new Blob(["x"])),
      };
      return canvas;
    },
    decodeHeic: async () => ({}),
  };
  await prepareFile(tools, new File(["x"], "a.jpg", { type: "image/jpeg" }));
  const thumbDraw = drawn.find((d) => d.width === 533)!;
  expect(thumbDraw.source.width).toBe(1600);
});

it("decodes a HEIC original in full", async () => {
  const calls: unknown[] = [];
  await prepareFile(sizedTools({ width: 6000, height: 4000 }, calls), new File(["x"], "a.heic", { type: "image/heic" }));
  expect(calls).toEqual([undefined]);
});

it("asks for a Display P3 canvas for every copy", async () => {
  const requested: unknown[] = [];
  const tools = {
    createBitmap: async () => ({ width: 4000, height: 3000, close() {} }),
    readSize: async () => null,
    createCanvas: () => ({
      width: 0,
      height: 0,
      getContext: (_kind: string, options: unknown) => {
        requested.push(options);
        return { fillRect() {}, drawImage() {} };
      },
      toBlob: (done: (blob: Blob) => void) => done(new Blob(["x"])),
    }),
    decodeHeic: async () => ({}),
  };
  await prepareFile(tools, new File(["x"], "a.jpg", { type: "image/jpeg" }));
  expect(requested).toEqual([{ colorSpace: "display-p3" }, { colorSpace: "display-p3" }]);
});

it("fills every copy white before drawing the photo", async () => {
  const steps: string[] = [];
  const tools = {
    createBitmap: async () => ({ width: 4000, height: 3000, close() {} }),
    readSize: async () => null,
    createCanvas: () => ({
      width: 0,
      height: 0,
      getContext: () => {
        const context = {
          fillStyle: "",
          fillRect() { steps.push(`fill ${context.fillStyle}`); },
          drawImage() { steps.push("draw"); },
        };
        return context;
      },
      toBlob: (done: (blob: Blob) => void) => done(new Blob(["x"])),
    }),
    decodeHeic: async () => ({}),
  };
  await prepareFile(tools, new File(["x"], "a.png", { type: "image/png" }));
  expect(steps).toEqual(["fill #fff", "draw", "fill #fff", "draw"]);
});

it("sets high smoothing quality before every copy is drawn", async () => {
  const qualities: (string | undefined)[] = [];
  const tools = {
    createBitmap: async () => ({ width: 4000, height: 3000, close() {} }),
    readSize: async () => null,
    createCanvas: () => {
      const context: { imageSmoothingQuality?: string; fillRect(): void; drawImage(): void } = {
        fillRect() {},
        drawImage() {
          qualities.push(this.imageSmoothingQuality);
        },
      };
      return { width: 0, height: 0, getContext: () => context, toBlob: (done: (blob: Blob) => void) => done(new Blob(["x"])) };
    },
    decodeHeic: async () => ({}),
  };
  await prepareFile(tools, new File(["x"], "a.jpg", { type: "image/jpeg" }));
  expect(qualities).toEqual(["high", "high"]);
});

async function thumbSize(width: number, height: number): Promise<{ width: number; height: number }> {
  const canvases: { width: number; height: number }[] = [];
  const tools = {
    createBitmap: async () => ({ width, height, close() {} }),
    readSize: async () => null,
    createCanvas: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({ fillRect() {}, drawImage() {} }),
        toBlob: (done: (blob: Blob) => void) => {
          canvases.push({ width: canvas.width, height: canvas.height });
          done(new Blob(["x"]));
        },
      };
      return canvas;
    },
    decodeHeic: async () => ({}),
  };
  await prepareFile(tools, new File(["x"], "a.jpg", { type: "image/jpeg" }));
  const thumb = canvases[1];
  if (!thumb) throw new Error("no thumbnail was drawn");
  return thumb;
}

it("sizes the thumbnail by its short side", async () => {
  expect(await thumbSize(4000, 3000)).toMatchObject({ width: 533, height: 400 });
  expect(await thumbSize(3000, 4000)).toMatchObject({ width: 400, height: 533 });
});

it("caps the thumbnail's long side at 1200 for panoramas", async () => {
  expect(await thumbSize(8000, 1000)).toMatchObject({ width: 1200, height: 150 });
});

it("never upscales a small photo's thumbnail", async () => {
  expect(await thumbSize(300, 200)).toMatchObject({ width: 300, height: 200 });
});

function trackedCanvases(encodes: boolean) {
  const canvases: { width: number; height: number }[] = [];
  const createCanvas = () => {
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ fillRect() {}, drawImage() {} }),
      toBlob: (done: (blob: Blob | null) => void) => done(encodes ? new Blob(["x"]) : null),
    };
    canvases.push(canvas);
    return canvas;
  };
  const tools = { createBitmap: async () => ({ width: 4000, height: 3000, close() {} }), readSize: async () => null, createCanvas, decodeHeic: async () => ({}) };
  return { canvases, tools };
}

it("shrinks every canvas to 0x0 after encoding", async () => {
  const { canvases, tools } = trackedCanvases(true);
  await prepareFile(tools, new File(["x"], "a.heic", { type: "image/heic" }));
  expect(canvases).toHaveLength(3);
  expect(canvases.map((c) => [c.width, c.height])).toEqual([[0, 0], [0, 0], [0, 0]]);
});

it("shrinks the canvas even when encoding fails", async () => {
  const { canvases, tools } = trackedCanvases(false);
  await expect(prepareFile(tools, new File(["x"], "a.jpg", { type: "image/jpeg" }))).rejects.toThrow("conversion failed");
  expect(canvases.map((c) => c.width)).toEqual([0]);
});

async function displaySize(width: number, height: number): Promise<{ width: number; height: number }> {
  const canvases: { width: number; height: number }[] = [];
  const tools = {
    createBitmap: async () => ({ width, height, close() {} }),
    readSize: async () => null,
    createCanvas: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({ fillRect() {}, drawImage() {} }),
        toBlob: (done: (blob: Blob) => void) => {
          canvases.push({ width: canvas.width, height: canvas.height });
          done(new Blob(["x"]));
        },
      };
      return canvas;
    },
    decodeHeic: async () => ({}),
  };
  await prepareFile(tools, new File(["x"], "a.jpg", { type: "image/jpeg" }));
  const display = canvases[0];
  if (!display) throw new Error("no display image was drawn");
  return display;
}

it("keeps ordinary photos at 1600px on the long side", async () => {
  expect(await displaySize(4000, 3000)).toEqual({ width: 1600, height: 1200 });
  expect(await displaySize(3000, 4000)).toEqual({ width: 1200, height: 1600 });
});

it("lets a panorama keep its height, at about 2.5 megapixels", async () => {
  const size = await displaySize(12000, 2000);
  expect(size.height).toBeGreaterThanOrEqual(600);
  expect(size.width * size.height).toBeLessThanOrEqual(2_600_000);
});

it("never makes a display copy longer than 4096px", async () => {
  expect((await displaySize(30000, 1000)).width).toBe(4096);
});

it("decodes a panorama straight to its larger display size", async () => {
  const calls: unknown[] = [];
  await prepareFile(sizedTools({ width: 12000, height: 2000 }, calls), new File(["x"], "a.jpg", { type: "image/jpeg" }));
  expect(calls).toEqual([{ resizeWidth: 3873 }]);
});

it("says the converter is missing, not that the photo is unreadable, when the HEIC converter doesn't download", async () => {
  const tools = {
    ...sizedTools(null, []),
    createBitmap: async () => {
      throw new Error("can't decode HEIC");
    },
    decodeHeic: async () => {
      throw new ConverterMissing("didn't download");
    },
  };
  await expect(prepareFile(tools, new File(["x"], "a.heic", { type: "image/heic" }))).rejects.toBeInstanceOf(ConverterMissing);
});
