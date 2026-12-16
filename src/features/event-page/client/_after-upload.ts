const OTHER_IOS_BROWSER = /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//;

export type HomeScreenFacts = {
  userAgent: string;
  isStandalone: boolean;
  alreadyOffered: boolean;
};

export function shouldOfferHomeScreen(facts: HomeScreenFacts): boolean {
  const isIPhone = /iPhone/.test(facts.userAgent);
  const isOtherBrowser = OTHER_IOS_BROWSER.test(facts.userAgent);
  if (!isIPhone || isOtherBrowser || facts.isStandalone) return false;
  return !facts.alreadyOffered;
}

export function firstUploadHint(mineCount: number, total: number): string {
  return `You're in the album. ${mineCount} of ${total} ${total === 1 ? "photo" : "photos"}.`;
}
