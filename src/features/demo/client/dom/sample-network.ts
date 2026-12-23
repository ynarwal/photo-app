import { sentJson } from "../_sample-answers";
import type { SampleAsk } from "../_sample-request";

type Answers = {
  askOf(method: string, url: URL): SampleAsk;
  answer(ask: SampleAsk, url: URL, sent: unknown, askServer: () => Promise<Response>): Promise<Response>;
  savePhoto(photo: FormData): Promise<unknown>;
};

const PRETEND_UPLOAD_MS = 1000;
const PRETEND_BYTES = 5 * 1024 * 1024;
const TICK_MS = 50;

function answerFetches({ askOf, answer }: Answers): void {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    return answer(askOf(method, url), url, sentJson(init?.body), () => realFetch(input, init));
  };
}

// Stands in for the request that uploads a photo. It takes about a second, so the ring on the photo fills as in a real event.
function answerUploads({ askOf, savePhoto }: Answers): void {
  class PretendUpload {
    status = 0;
    responseText = "";
    upload: { onprogress: ((moved: { loaded: number; total: number }) => void) | null } = { onprogress: null };
    onload: (() => void) | null = null;
    onabort: (() => void) | null = null;
    onloadend: (() => void) | null = null;
    private isPhoto = false;
    private timer = 0;

    open(method: string, url: string): void {
      this.isPhoto = askOf(method, new URL(url, location.href)).kind === "add-photo";
    }

    setRequestHeader(): void {}

    send(body: unknown): void {
      const photo = this.isPhoto && body instanceof FormData ? body : null;
      const startedAt = Date.now();
      this.timer = window.setInterval(() => {
        const share = photo ? Math.min(1, (Date.now() - startedAt) / PRETEND_UPLOAD_MS) : 1;
        this.upload.onprogress?.({ loaded: share * PRETEND_BYTES, total: PRETEND_BYTES });
        if (share < 1) return;
        clearInterval(this.timer);
        void this.finish(photo);
      }, TICK_MS);
    }

    abort(): void {
      clearInterval(this.timer);
      this.onabort?.();
      this.onloadend?.();
    }

    private async finish(photo: FormData | null): Promise<void> {
      this.responseText = photo ? JSON.stringify(await savePhoto(photo)) : "The sample event takes photos only.";
      this.status = photo ? 201 : 404;
      this.onload?.();
      this.onloadend?.();
    }
  }
  Object.defineProperty(window, "XMLHttpRequest", { value: PretendUpload });
}

// From here on, everything the page asks about the event is answered in the page.
export function answerInPage(answers: Answers): void {
  answerFetches(answers);
  answerUploads(answers);
}
