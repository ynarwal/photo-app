// An OffscreenCanvas with toBlob added, so drawImage accepts it as a source and _prepare.ts can encode it.
export function workerCanvas(canvas = new OffscreenCanvas(1, 1)) {
  return Object.assign(canvas, {
    toBlob: (done: (blob: Blob | null) => void, type: string, quality: number) => {
      canvas.convertToBlob({ type, quality }).then(done, () => done(null));
    },
  });
}
