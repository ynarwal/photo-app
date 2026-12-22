// Module worker that makes the photo copies off the main thread. See _prepare-in-worker.ts for the other side.

import { createHeicLoader } from "./_heic-loader";
import { prepare, type Tools } from "./_prepare";
import { workerCanvas } from "./dom/worker-canvas";
import type { WorkerReply, WorkerRequest } from "./dom/prepare-in-worker";

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerReply): void;
};

const loadHeic = createHeicLoader((url) => import(/* @vite-ignore */ url));

function toolsFor(request: WorkerRequest): Tools {
  return {
    createBitmap: (source, resize) => 
      createImageBitmap(source as ImageBitmapSource, {
        ...resize,
        imageOrientation: "from-image",
        ...(resize ? { resizeQuality: "high" } : {}),
      }),
    readSize: async () => request.size,
    createCanvas: () => workerCanvas(),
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
