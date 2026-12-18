import { frameCount } from "./_hero-demo";

export type Show = { onScreen: string; sent: string[]; photoCount: number };

export function openingShow(toSend: string[], photoCount: number): Show {
  const onScreen = toSend.at(-1) ?? "";
  return { onScreen, sent: [onScreen], photoCount };
}

export function sendToScreen(show: Show, photo: string, sender: string): { show: Show; news: string } {
  const isNew = !show.sent.includes(photo);
  const photoCount = isNew ? show.photoCount + 1 : show.photoCount;
  const sent = isNew ? [...show.sent, photo] : show.sent;
  const { label } = frameCount(photoCount);
  const news = isNew ? `${sender}’s photo is on the big screen. The event has ${label}.` : `${sender}’s photo is back on the big screen.`;
  return { show: { onScreen: photo, sent, photoCount }, news };
}
