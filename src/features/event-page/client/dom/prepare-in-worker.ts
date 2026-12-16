// Makes photo copies in a module worker where OffscreenCanvas can encode JPEGs; elsewhere callers use the main thread.

import type { Prepared } from "../_prepare";

export type WorkerRequest = { id: number; file: File; size: { width: number; height: number } | null; heicUrl: string };
export type WorkerReply = { id: number; prepared: Prepared } | { id: number; error: string };

export type PrepareInWorker = (file: File, size: { width: number; height: number } | null) => Promise<Prepared>;

export function canPrepareInWorker(): boolean {
  const hasWorker = typeof Worker !== "undefined";
  const hasOffscreen = typeof OffscreenCanvas !== "undefined" && typeof OffscreenCanvas.prototype.convertToBlob === "function";
  return hasWorker && hasOffscreen;
}

// The worker starts on first use. Any failure rejects, and the caller falls back to the main thread.
export function createWorkerPreparer(workerUrl: string, heicUrl: string): PrepareInWorker {
  let worker: Worker | null = null;
  let nextId = 1;
  const waiting = new Map<number, { resolve(prepared: Prepared): void; reject(err: Error): void }>();

  function failAll(message: string): void {
    worker?.terminate();
    worker = null;
    for (const job of waiting.values()) job.reject(new Error(message));
    waiting.clear();
  }

  function start(): Worker {
    const created = new Worker(workerUrl, { type: "module" });
    created.onmessage = (event: MessageEvent<WorkerReply>) => {
      const reply = event.data;
      const job = waiting.get(reply.id);
      waiting.delete(reply.id);
      if (!job) return;
      if ("error" in reply) job.reject(new Error(reply.error));
      else job.resolve(reply.prepared);
    };
    created.onerror = () => failAll("worker failed");
    return created;
  }

  return (file, size) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      waiting.set(id, { resolve, reject });
      worker ??= start();
      const request: WorkerRequest = { id, file, size, heicUrl };
      worker.postMessage(request);
    });
}
