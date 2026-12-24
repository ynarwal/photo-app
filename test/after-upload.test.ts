import { beforeAll, describe, expect, it } from "vitest";

type AfterUpload = typeof import("../src/features/event-page/client/_after-upload");

let shouldOfferHomeScreen: AfterUpload["shouldOfferHomeScreen"];
let firstUploadHint: AfterUpload["firstUploadHint"];
let digestProblem: AfterUpload["digestProblem"];

beforeAll(async () => {
  ({ shouldOfferHomeScreen, firstUploadHint, digestProblem } = await import("../src/features/event-page/client/_after-upload"));
});

const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";

const READY = { userAgent: SAFARI_IPHONE, isStandalone: false, alreadyOffered: false, stillSending: 0 };

describe("shouldOfferHomeScreen", () => {
  it("offers it to a first-time guest in Safari on an iPhone", () => {
    expect(shouldOfferHomeScreen(READY)).toBe(true);
  });

  it("does nothing off an iPhone", () => {
    expect(shouldOfferHomeScreen({ ...READY, userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile" })).toBe(false);
    expect(shouldOfferHomeScreen({ ...READY, userAgent: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Safari/604.1" })).toBe(false);
  });

  it.each(["CriOS/120", "FxiOS/120", "EdgiOS/120", "OPiOS/16", "GSA/300"])("does nothing in the other iPhone browser %s", (marker) => {
    expect(shouldOfferHomeScreen({ ...READY, userAgent: `${SAFARI_IPHONE} ${marker}` })).toBe(false);
  });

  it("does nothing once the app is on the home screen", () => {
    expect(shouldOfferHomeScreen({ ...READY, isStandalone: true })).toBe(false);
  });

  it("does nothing when it was offered before", () => {
    expect(shouldOfferHomeScreen({ ...READY, alreadyOffered: true })).toBe(false);
  });

  it("waits until the last photo of the batch has sent, so it doesn't cover the progress", () => {
    expect(shouldOfferHomeScreen({ ...READY, stillSending: 11 })).toBe(false);
    expect(shouldOfferHomeScreen({ ...READY, stillSending: 1 })).toBe(false);
    expect(shouldOfferHomeScreen({ ...READY, stillSending: 0 })).toBe(true);
  });
});

describe("firstUploadHint", () => {
  it("uses the singular for exactly one photo", () => {
    expect(firstUploadHint({ mineCount: 1, total: 1, waitingForHost: false })).toBe("You’re in the album. 1 of 1 photo.");
  });

  it("uses the plural for any other total", () => {
    expect(firstUploadHint({ mineCount: 1, total: 2, waitingForHost: false })).toBe("You’re in the album. 1 of 2 photos.");
    expect(firstUploadHint({ mineCount: 0, total: 0, waitingForHost: false })).toBe("You’re in the album. 0 of 0 photos.");
  });

  it("says the photos wait for the host when the guest's own photos need approval", () => {
    expect(firstUploadHint({ mineCount: 1, total: 1, waitingForHost: true })).toBe("Sent. The host approves each photo before anyone else sees it.");
  });
});

describe("digestProblem", () => {
  it("is nothing once the address is saved", () => {
    expect(digestProblem(204)).toBeNull();
  });

  it("blames the address only when the server turned the address down", () => {
    expect(digestProblem(400)).toBe("Please check the email address and try again.");
    for (const status of [null, 403, 404, 500, 503]) expect(digestProblem(status), String(status)).toBe("Couldn’t save your email. Check your signal and try again.");
  });

  it("says when the event has no room for another address", () => {
    expect(digestProblem(429)).toBe("This event already emails as many people as it can, so we can’t add you.");
  });
});
