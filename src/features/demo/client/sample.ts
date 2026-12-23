// Loads the guest page's scripts only once their requests are answered in the page, so nothing a visitor adds can be sent.
import { byId } from "../../../client/dom/find";
import { savedAnswer, answerAsk } from "./_sample-answers";
import { createSampleEvent, type NewPhoto, type OwnPhoto } from "./_sample-event";
import { sampleAsk } from "./_sample-request";
import { setUpSampleDownloads } from "./dom/sample-downloads";
import { setUpSampleName } from "./dom/sample-name";
import { answerInPage } from "./dom/sample-network";
import { keepNothing } from "./dom/sample-storage";
import { createSampleTiles } from "./dom/sample-tiles";

type SampleConfig = { token: string; guest: string; eventName: string; commentMax: number; tile: string; scripts: string[] };

const config: SampleConfig = JSON.parse(byId("sample-config").dataset.config ?? "");
const { token } = config;
const event = createSampleEvent(config);
const { learnFrom, tiles, grid, showNewName } = createSampleTiles(event, config.tile);

function forget(photos: OwnPhoto[]): void {
  for (const address of photos.flatMap((photo) => Object.values(photo.addresses))) URL.revokeObjectURL(address);
}

async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function newPhoto(form: FormData): Promise<NewPhoto> {
  const fileIn = (name: string): Blob => {
    const file = form.get(name);
    if (!(file instanceof Blob)) throw new Error(`The upload has no ${name}`);
    return file;
  };
  const original = fileIn("original");
  return {
    album: String(form.get("album") ?? ""),
    addedAt: Date.now(),
    width: Number(form.get("width")),
    height: Number(form.get("height")),
    hash: await sha256Hex(original),
    original,
    addresses: { thumb: URL.createObjectURL(fileIn("thumb")), display: URL.createObjectURL(fileIn("display")), original: URL.createObjectURL(original) },
  };
}

keepNothing();
answerInPage({
  askOf: (method, url) => sampleAsk(method, url, token),
  answer: (ask, url, sent, askServer) => answerAsk({ ask, sent, askServer }, { event, tiles, forget, grid: (served) => grid(served, url.searchParams) }),
  async savePhoto(form) {
    const photo = await newPhoto(form);
    const saved = event.add(photo);
    if (saved.addresses !== photo.addresses) forget([{ ...saved, addresses: photo.addresses }]);
    return savedAnswer(saved);
  },
});
learnFrom(byId("grid").querySelectorAll("figure"));
setUpSampleDownloads({
  token,
  photo: event.photo,
  async everyTile() {
    const url = new URL(location.pathname + location.search, location.origin);
    for (const name of ["sort", "by", "mine"]) url.searchParams.delete(name);
    url.searchParams.set("fragment", "1");
    const response = await fetch(url);
    if (!response.ok) throw new Error(`The sample's photos answered ${response.status}`);
    return response.text();
  },
});
setUpSampleName((name) => {
  event.rename(name);
  showNewName(byId("grid"));
});

// Unlike import(), these hold back the page's load event, as a real event's scripts do.
for (const src of config.scripts) {
  const script = document.createElement("script");
  script.type = "module";
  script.async = false;
  script.src = src;
  document.body.append(script);
}
