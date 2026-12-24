const OTHER_IOS_BROWSER = /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//;

export type HomeScreenFacts = {
  userAgent: string;
  isStandalone: boolean;
  alreadyOffered: boolean;
  stillSending: number;
};

export function shouldOfferHomeScreen(facts: HomeScreenFacts): boolean {
  const isIPhone = /iPhone/.test(facts.userAgent);
  const isOtherBrowser = OTHER_IOS_BROWSER.test(facts.userAgent);
  const isBatchSending = facts.stillSending > 0;
  if (!isIPhone || isOtherBrowser || facts.isStandalone || isBatchSending) return false;
  return !facts.alreadyOffered;
}

export type FirstUpload = {
  mineCount: number;
  total: number;
  waitingForHost: boolean;
};

export function firstUploadHint({ mineCount, total, waitingForHost }: FirstUpload): string {
  if (waitingForHost) return "Sent. The host approves each photo before anyone else sees it.";
  return `You’re in the album. ${mineCount} of ${total} ${total === 1 ? "photo" : "photos"}.`;
}

// Why the guest's email address for new photos wasn't saved, or null when it was. The status is null when no answer came.
export function digestProblem(status: number | null): string | null {
  if (status === 204) return null;
  if (status === 400) return "Please check the email address and try again.";
  if (status === 429) return "This event already emails as many people as it can, so we can’t add you.";
  return "Couldn’t save your email. Check your signal and try again.";
}
