import { ConverterMissing } from "./_prepare";
import { TookTooLong, withinTime } from "./_within-time";

export const HEIC_DOWNLOAD_LIMIT_MS = 60_000;

type Heic = { decodeHeic(file: Blob): Promise<object> };

export function createHeicLoader(importModule: (url: string) => Promise<Heic>): (url: string) => Promise<Heic> {
  let failedTries = 0;
  return async (url) => {
    const urlNotYetFailed = failedTries === 0 ? url : `${url}?try=${failedTries}`;
    try {
      return await withinTime(importModule(urlNotYetFailed), HEIC_DOWNLOAD_LIMIT_MS, "download took too long");
    } catch (err) {
      failedTries++;
      const isDownloadFailure = err instanceof TypeError || err instanceof TookTooLong;
      if (isDownloadFailure) throw new ConverterMissing("The HEIC converter didn’t download.", { cause: err });
      throw err;
    }
  };
}
