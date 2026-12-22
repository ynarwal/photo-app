import { type Page } from "./test";

// Stands in for the phone's share sheet, which no test browser has, and keeps the files it was given.

type SharingWindow = Window & { sharedFiles: string[][] };
export type Refusal = "AbortError" | "NotAllowedError";

// The sheet refuses once for each refusal, in order, then works. AbortError is the guest closing it.
export async function catchShares(page: Page, refusals: Refusal[] = []): Promise<void> {
  await page.addInitScript((names) => {
    const sharedFiles: string[][] = [];
    Object.assign(window, { sharedFiles });
    const share = async (data?: ShareData) => {
      const refusal = names.shift();
      if (refusal) throw new DOMException("The share sheet refused", refusal);
      const files: string[] = [];
      for (const file of data?.files ?? []) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let text = "";
        for (const byte of bytes) text += String.fromCharCode(byte);
        files.push(btoa(text));
      }
      sharedFiles.push(files);
    };
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
  }, refusals);
}

export async function shareCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as SharingWindow).sharedFiles.length);
}

export async function lastShared(page: Page): Promise<Buffer[]> {
  const files = await page.evaluate(() => (window as unknown as SharingWindow).sharedFiles.at(-1) ?? []);
  return files.map((file) => Buffer.from(file, "base64"));
}
