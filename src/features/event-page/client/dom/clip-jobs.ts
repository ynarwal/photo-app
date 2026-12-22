// Runs one clip job at a time in its own worker, which is stopped afterwards so a phone gets its memory back.
import type { CheckedClip } from "../_clip-lane";
import { createSilenceWatch } from "../_silence";
import { connectionDropped } from "./watched-request";

export type ClipRequest = { job: "check"; file: File; sharesLocation: boolean } | { job: "copy"; file: File };
export type ClipReply = { kind: "progress"; share: number } | { kind: "checked"; clip: CheckedClip } | { kind: "copied"; copy: Blob | null } | { kind: "failed"; message: string };
type Answer = Exclude<ClipReply, { kind: "progress" }>;

export type ClipJobs = {
  isLoaded(): boolean;
  check(file: File, sharesLocation: boolean): Promise<CheckedClip>;
  copy(file: File, onProgress: (share: number) => void): Promise<Blob | null>;
};

const TICK_MS = 1000;
const LIMITS = { silentTicks: 20, mostTicks: 240 };

export function createClipJobs(workerUrl: string): ClipJobs {
  let isLoaded = false;

  // Downloaded before the worker starts, so a dropped connection isn't mistaken for a phone that can't do the job.
  async function load(): Promise<void> {
    if (isLoaded) return;
    const response = await fetch(workerUrl).catch(() => {
      throw connectionDropped();
    });
    if (!response.ok) throw new Error(`The clip worker answered ${response.status}.`);
    await response.arrayBuffer().catch(() => {
      throw connectionDropped();
    });
    isLoaded = true;
  }

  async function run(request: ClipRequest, onProgress: (share: number) => void = () => {}): Promise<Answer> {
    await load();
    const worker = new Worker(workerUrl, { type: "module" });
    const watch = createSilenceWatch(LIMITS);
    let timer = 0;
    try {
      return await new Promise<Answer>((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<ClipReply>) => {
          watch.heard();
          if (data.kind === "progress") onProgress(data.share);
          else resolve(data);
        };
        worker.onerror = (event) => reject(new Error(event.message || "The clip worker failed to start."));
        timer = window.setInterval(() => {
          const verdict = watch.tick();
          if (verdict !== "waiting") reject(new Error(`The clip worker was ${verdict}.`));
        }, TICK_MS);
        worker.postMessage(request);
      });
    } finally {
      clearInterval(timer);
      worker.terminate();
    }
  }

  return {
    isLoaded: () => isLoaded,
    async check(file, sharesLocation) {
      const answer = await run({ job: "check", file, sharesLocation });
      if (answer.kind !== "checked") throw new Error(answer.kind === "failed" ? answer.message : "wrong answer");
      return answer.clip;
    },
    async copy(file, onProgress) {
      const answer = await run({ job: "copy", file }, onProgress);
      if (answer.kind !== "copied") throw new Error(answer.kind === "failed" ? answer.message : "wrong answer");
      return answer.copy;
    },
  };
}
