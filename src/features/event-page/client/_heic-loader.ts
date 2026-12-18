import { ConverterMissing } from "./_prepare";

type Heic = { decodeHeic(file: Blob): Promise<object> };

export function createHeicLoader(importModule: (url: string) => Promise<Heic>): (url: string) => Promise<Heic> {
  let failedTries = 0;
  return async (url) => {
    const urlNotYetFailed = failedTries === 0 ? url : `${url}?try=${failedTries}`;
    try {
      return await importModule(urlNotYetFailed);
    } catch (err) {
      failedTries++;
      const isDownloadFailure = err instanceof TypeError;
      if (isDownloadFailure) throw new ConverterMissing("The HEIC converter didn’t download.", { cause: err });
      throw err;
    }
  };
}
