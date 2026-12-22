import { type BrowserContext } from "@playwright/test";

// Serves a face worker that loads no models: the selfie always shows one face, and a photo scores as a match when its id is in matchIds.
// Once the worker holds two selfies' faces, a photo in secondMatchIds matches too, like a photo found only by the second selfie.
// It still fetches each thumbnail as the real worker does, so a test can see which photos the phone asked for.
export async function standInFaceWorker(context: BrowserContext, matchIds: readonly string[], secondMatchIds: readonly string[] = []): Promise<void> {
  const body = `
const MATCHES = ${JSON.stringify(matchIds)};
const SECOND_MATCHES = ${JSON.stringify(secondMatchIds)};
let selfies = 0;
self.onmessage = async ({ data }) => {
  if (data.job === "selfie") {
    selfies = 1;
    return self.postMessage({ id: data.id, job: "selfie", result: { faces: 1, face: new Float32Array([0.6, 0.8]) } });
  }
  if (data.job === "faces") {
    selfies = data.faces.length;
    return self.postMessage({ id: data.id, job: "faces" });
  }
  const thumb = await fetch(data.photoUrl + "/thumb").catch(() => null);
  if (!thumb) return self.postMessage({ id: data.id, job: "failed", message: "Failed to fetch" });
  await thumb.blob();
  const isIn = (ids) => ids.some((id) => data.photoUrl.endsWith("/" + id));
  const score = isIn(MATCHES) || (selfies >= 2 && isIn(SECOND_MATCHES)) ? 0.9 : 0.1;
  self.postMessage({ id: data.id, job: "photo", result: { score, faces: 1 } });
};`;
  await context.route(/\/assets\/face-worker\.[0-9a-f]+\.js$/, (route) => route.fulfill({ contentType: "text/javascript", body }));
}
