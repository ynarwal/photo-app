import { SHARE_ORIGIN, formatEventDate, qrSquares } from "../../core/html";
import { WRAPPERS } from "../../core/layout";
import { SAMPLES, SAMPLE_KINDS, type SampleKind } from "./sample-kinds";
import type { SampleScene, SampleScenes } from "./scene-types";
import { sampleEvent } from "./views";

const PHOTOS_TO_SEND = 4;

function samplePage(kind: SampleKind): string {
  return kind === "wedding" ? "/demo" : `/demo?kind=${kind}`;
}

export function sampleUrl(kind: SampleKind): string {
  return `${SHARE_ORIGIN}${samplePage(kind)}`;
}

export function sampleScene(kind: SampleKind): SampleScene {
  const event = sampleEvent(kind);
  const { photos, wrapper } = SAMPLES[kind];
  const toSend = photos.filter((photo) => !photo.portrait).slice(0, PHOTOS_TO_SEND);
  return {
    name: event.name,
    date: formatEventDate(event.event_date),
    fill: WRAPPERS[wrapper].fill,
    page: samplePage(kind),
    qr: qrSquares(sampleUrl(kind)),
    photos: `/e/${event.share_token}/photos`,
    photoCount: photos.length - toSend.length + 1,
    sender: photos[0].guest,
    toSend: toSend.map((photo) => photo.id),
  };
}

export function sampleScenes(): SampleScenes {
  return Object.fromEntries(SAMPLE_KINDS.map((kind) => [kind, sampleScene(kind)]));
}
