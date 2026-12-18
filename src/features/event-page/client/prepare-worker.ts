// Module worker that makes the photo copies off the main thread. See _prepare-in-worker.ts for the other side.

import { createHeicLoader } from "./_heic-loader";
import { prepare, type Tools } from "./_prepare";
import type { WorkerReply, WorkerRequest } from "./dom/prepare-in-worker";

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerReply): void;
};

const loadHeic = createHeicLoader((url) => import(/* @vite-ignore */ url));

// The OffscreenCanvas itself with toBlob added, so drawImage accepts it as a source.
function createCanvas() {
  const canvas = new OffscreenCanvas(1, 1);
  return Object.assign(canvas, {
    toBlob: (done: (blob: Blob | null) => void, type: string, quality: number) => {
      canvas.convertToBlob({ type, quality }).then(done, () => done(null));
    },
  });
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
    decodeHeic: async (file) => (await loadHeic(request.heicUrl)).decodeHeic(file),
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
