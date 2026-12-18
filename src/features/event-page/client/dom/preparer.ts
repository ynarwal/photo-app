import { canPrepareInWorker, createWorkerPreparer } from "./prepare-in-worker";
import { createHeicLoader } from "../_heic-loader";
import { isHeic, prepare as prepareFile, type Prepared, type Tools } from "../_prepare";

function readImageSize(file: Blob): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

const loadHeic = createHeicLoader((url) => import(/* @vite-ignore */ url));

export function createPreparer(prepareWorkerUrl: string, heicUrl: string): (file: File) => Promise<Prepared> {
  const browserTools: Tools = {
    createBitmap: (source, resize) =>
      createImageBitmap(source as ImageBitmapSource, {
        ...resize,
        imageOrientation: "from-image",
        ...(resize ? { resizeQuality: "high" } : {}),
      }),
    readSize: readImageSize,
    createCanvas: () => document.createElement("canvas"),
    decodeHeic: async (file) => (await loadHeic(heicUrl)).decodeHeic(file),
  };

  const prepareInWorker = canPrepareInWorker() ? createWorkerPreparer(prepareWorkerUrl, heicUrl) : null;

  async function prepare(file: File): Promise<Prepared> {
    if (prepareInWorker) {
      const size = isHeic(file) ? null : await readImageSize(file);
      try {
        return await prepareInWorker(file, size);
      } catch {
        // Fall through to the main thread.
      }
    }
    return prepareFile(browserTools, file);
  }

  return prepare;
}
