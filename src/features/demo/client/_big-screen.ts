import { frameCount } from "./_hero-demo";

type Photo = { src: string; guest: string };
export type Show = { onScreen: Photo; sent: string[]; photoCount: number };

export function openingShow([first]: Photo[], photoCount: number): Show {
  const onScreen = first ?? { src: "", guest: "" };
  return { onScreen, sent: [onScreen.src], photoCount };
}

export function sendToScreen(show: Show, photo: Photo): { show: Show; news: string } {
  const isNew = !show.sent.includes(photo.src);
  const photoCount = isNew ? show.photoCount + 1 : show.photoCount;
  const sent = isNew ? [...show.sent, photo.src] : show.sent;
  const { label } = frameCount(photoCount);
  const news = isNew ? `${photo.guest}’s photo is on the big screen. The event has ${label}.` : `${photo.guest}’s photo is back on the big screen.`;
  return { show: { onScreen: photo, sent, photoCount }, news };
}
