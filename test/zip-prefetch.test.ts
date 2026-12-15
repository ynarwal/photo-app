import { describe, expect, it } from "vitest";
import { zipStream, type ZipEntry } from "../src/core/zip";

describe("zip prefetch", () => {
  it("opens the next entry while the current one is still streaming, and no further", async () => {
    const opened: string[] = [];
    let finishFirst!: () => void;
    const firstCanFinish = new Promise<void>((resolve) => (finishFirst = resolve));

    const slowBody = () =>
      new ReadableStream<Uint8Array>({
        async pull(controller) {
          await firstCanFinish;
          controller.enqueue(new Uint8Array([1]));
          controller.close();
        },
      });
    const quickBody = () =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([2]));
          controller.close();
        },
      });
    const entry = (name: string, body: () => ReadableStream<Uint8Array>): ZipEntry => ({
      name,
      time: Date.UTC(2026, 0, 1),
      open: async () => {
        opened.push(name);
        return body();
      },
    });

    const reader = zipStream([entry("a", slowBody), entry("b", quickBody), entry("c", quickBody)]).getReader();
    const firstRead = reader.read();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(opened).toEqual(["a", "b"]);

    finishFirst();
    await firstRead;
    while (!(await reader.read()).done);
    expect(opened).toEqual(["a", "b", "c"]);
  });
});
