// Hands selfies and photos to the face worker and gets the scores back. The selfie picture stays in the worker; only its face numbers come back, so the tab can keep them on the phone.

import type { StepTimes } from "../_tally";

// face is the selfie's numbers when it holds exactly one face.
export type SelfieResult = { faces: number; loadSeconds: number; face: Float32Array | null };
export type PhotoResult = { score: number; faces: number; bytes: number; usedBiggerCopy: boolean; times: StepTimes };
export type CheckRequest = { id: number; job: "selfie"; file: Blob } | { id: number; job: "faces"; faces: Float32Array[] } | { id: number; job: "photo"; photoUrl: string };
export type CheckReply =
  | { id: number; job: "selfie"; result: SelfieResult }
  | { id: number; job: "faces" }
  | { id: number; job: "photo"; result: PhotoResult }
  | { id: number; job: "failed"; message: string };

// The worker died, and the face it held went with it.
export class CheckerStopped extends Error {}

export type FaceChecker = { readSelfie(file: Blob): Promise<SelfieResult>; useFaces(faces: Float32Array[]): Promise<void>; checkPhoto(photoUrl: string): Promise<PhotoResult>; stop(): void };

// The worker, and so the face models, start with the first selfie.
export function createFaceChecker(workerUrl: string): FaceChecker {
  let worker: Worker | null = null;
  let nextId = 1;
  const waiting = new Map<number, { settle(reply: CheckReply): void; reject(error: Error): void }>();

  function failAll(message: string): void {
    worker?.terminate();
    worker = null;
    for (const job of waiting.values()) job.reject(new CheckerStopped(message));
    waiting.clear();
  }

  function start(): Worker {
    const created = new Worker(workerUrl, { type: "module" });
    created.onmessage = (event: MessageEvent<CheckReply>) => {
      const reply = event.data;
      const job = waiting.get(reply.id);
      waiting.delete(reply.id);
      if (reply.job === "failed") job?.reject(new Error(reply.message));
      else job?.settle(reply);
    };
    created.onerror = (event) => failAll(event.message || "The face worker stopped.");
    return created;
  }

  function send(request: CheckRequest): Promise<CheckReply> {
    return new Promise((settle, reject) => {
      waiting.set(request.id, { settle, reject });
      worker ??= start();
      worker.postMessage(request);
    });
  }

  return {
    async readSelfie(file) {
      const reply = await send({ id: nextId++, job: "selfie", file });
      if (reply.job !== "selfie") throw new Error("The face worker answered the wrong question.");
      return reply.result;
    },
    // Loads the models and hands over the face numbers of every selfie, in place of the one read last.
    async useFaces(faces) {
      const reply = await send({ id: nextId++, job: "faces", faces });
      if (reply.job !== "faces") throw new Error("The face worker answered the wrong question.");
    },
    async checkPhoto(photoUrl) {
      const reply = await send({ id: nextId++, job: "photo", photoUrl });
      if (reply.job !== "photo") throw new Error("The face worker answered the wrong question.");
      return reply.result;
    },
    // Ending the worker forgets the selfie's face.
    stop() {
      failAll("The check was stopped.");
    },
  };
}
