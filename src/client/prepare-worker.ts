// Module worker that makes the photo copies off the main thread. See _prepare-in-worker.ts for the other side.

import { prepare, type Tools } from "./_prepare";
import type { WorkerReply, WorkerRequest } from "./_prepare-in-worker";

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerReply): void;
};

// Wraps OffscreenCanvas so it looks like the canvas that prepare expects.
function createCanvas() {
  const canvas = new OffscreenCanvas(1, 1);
  return {
    get width() {
      return canvas.width;
    },
    set width(value: number) {
      canvas.width = value;
    },
    get height() {
      return canvas.height;
    },
    set height(value: number) {
      canvas.height = value;
    },
    getContext: (kind: "2d", options?: { colorSpace: "display-p3" }) => canvas.getContext(kind, options) as any,
    toBlob: (done: (blob: Blob | null) => void, type: string, quality: number) => {
      canvas.convertToBlob({ type, quality }).then(done, () => done(null));
    },
  };
}

function toolsFor(request: WorkerRequest): Tools {
  return {
    createBitmap: (source, resize) => 
      createImageBitmap(source as ImageBitmapSource, {
        ...resize,
        imageOrientation: "from-image",
        ...(resize ? { resizeQuality: "high" } : {}),
      }),
    readSize: async () => request.size,
    createCanvas,
    decodeHeic: async (file) => {
      const heic = (await import(/* @vite-ignore */ request.heicUrl)) as typeof import("./heic");
      return heic.decodeHeic(file);
    },
  };
}

workerScope.onmessage = async (event) => {
  const request = event.data;
  try {
    const prepared = await prepare(toolsFor(request), request.file);
    workerScope.postMessage({ id: request.id, prepared });
  } catch (err) {
    workerScope.postMessage({ id: request.id, error: err instanceof Error ? err.message : "failed" });
  }
};
