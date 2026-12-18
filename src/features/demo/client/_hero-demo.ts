export const FIRST_PHOTO_AFTER_MS = 4000;

const BACK_PHONE_AFTER_MS = 700;
const STEP_ASIDE_AFTER_MS = 600;
const BACK_PHONE_AFTER_STEPPING_ASIDE_MS = 1000;
const RETURN_AFTER_MS = 3000;

export type Moment = "front-arrives" | "front-steps-aside" | "back-arrives" | "front-returns";
export type Step = { moment: Moment; afterMs: number };
export type Sender = "visitor" | "nobody";

// On a narrow screen the front phone covers the other one, so it steps aside to show the photo arrive there.
export function arrivalSteps(sender: Sender, isStacked: boolean): Step[] {
  const frontArrives: Step = { moment: "front-arrives", afterMs: 0 };
  const stepsAside = isStacked && sender === "visitor";
  if (!stepsAside) return [frontArrives, { moment: "back-arrives", afterMs: BACK_PHONE_AFTER_MS }];
  return [
    frontArrives,
    { moment: "front-steps-aside", afterMs: STEP_ASIDE_AFTER_MS },
    { moment: "back-arrives", afterMs: BACK_PHONE_AFTER_STEPPING_ASIDE_MS },
    { moment: "front-returns", afterMs: RETURN_AFTER_MS },
  ];
}

export function frameCount(photos: number): { digits: string; label: string } {
  return { digits: String(photos).padStart(3, "0"), label: photos === 1 ? "1 photo" : `${photos} photos` };
}

export function arrivalNews(photos: number, isOwnPhoto: boolean): string {
  const { label } = frameCount(photos);
  const news = `The photo is on both phones. The event has ${label}.`;
  return isOwnPhoto ? `${news} Yours stays on your device.` : news;
}
