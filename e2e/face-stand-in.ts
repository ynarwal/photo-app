import { type BrowserContext } from "@playwright/test";

// Serves a face worker that loads no models: the selfie always shows one face, and a photo scores as a match when its id is in matchIds.
// It still fetches each thumbnail as the real worker does, so a test can see which photos the phone asked for.
export async function standInFaceWorker(context: BrowserContext, matchIds: readonly string[]): Promise<void> {
  const body = `
const MATCHES = ${JSON.stringify(matchIds)};
self.onmessage = async ({ data }) => {
  if (data.job === "selfie") return self.postMessage({ id: data.id, job: "selfie", result: { faces: 1, loadSeconds: 0, face: new Float32Array([0.6, 0.8]) } });
  if (data.job === "face") return self.postMessage({ id: data.id, job: "face" });
  await (await fetch(data.photoUrl + "/thumb")).blob();
  const score = MATCHES.some((id) => data.photoUrl.endsWith("/" + id)) ? 0.9 : 0.1;
  self.postMessage({ id: data.id, job: "photo", result: { score, faces: 1, bytes: 0, usedBiggerCopy: false, times: {} } });
};`;
  await context.route(/\/assets\/face-worker\.[0-9a-f]+\.js$/, (route) => route.fulfill({ contentType: "text/javascript", body }));
}
