import { expect, it } from "vitest";
import { addRequest, algorithmName, failureMessage, parseAddOptions, parseNext, parseSignInOptions, refusalMessage, signInRequest } from "../src/features/auth/client/_passkey";

it("asks to sign in without naming anyone, and always checks who is holding the device", () => {
  const request = signInRequest({ challenge: "AQID", rpId: "example.com" });
  expect(request).toEqual({ challenge: Uint8Array.of(1, 2, 3), rpId: "example.com", userVerification: "required", timeout: 300_000 });
});

it("asks for a passkey the browser can offer without an email, and leaves out the ones already added", () => {
  const request = addRequest({ challenge: "AQID", rpId: "example.com", email: "a@example.com", userHandle: "BAU", existing: ["Bgc"], siteName: "Our site" });
  expect(request).toMatchObject({
    challenge: Uint8Array.of(1, 2, 3),
    rp: { id: "example.com", name: "Our site" },
    user: { id: Uint8Array.of(4, 5), name: "a@example.com" },
    excludeCredentials: [{ type: "public-key", id: Uint8Array.of(6, 7) }],
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
    attestation: "none",
  });
  expect(request.pubKeyCredParams.map(({ alg }) => algorithmName(alg))).toEqual(["ES256", "RS256"]);
  expect(algorithmName(-8)).toBeNull();
});

it("reads the server's answers, and refuses one with a part missing", () => {
  const options = { challenge: "AQID", rpId: "example.com", siteName: "Our site", email: "a@example.com", userHandle: "BAU", existing: ["Bgc"] };
  expect(parseAddOptions(options)).toEqual(options);
  expect(parseSignInOptions(options)).toEqual({ challenge: "AQID", rpId: "example.com" });
  expect(parseNext({ ok: true, next: "/host" })).toBe("/host");
  expect(() => parseAddOptions({ ...options, existing: null })).toThrow("existing");
  for (const answer of [null, {}, { challenge: 7 }]) expect(() => parseSignInOptions(answer)).toThrow("challenge");
});

it("says nothing when the person closed the dialog", () => {
  expect(failureMessage("NotAllowedError", "Sorry.")).toBeNull();
  expect(failureMessage("InvalidStateError", "Sorry.")).toBe("This device already has a passkey for your account.");
  expect(failureMessage("TypeError", "Sorry.")).toBe("Sorry.");
});

it("reads the server's reason", () => {
  expect(refusalMessage({ ok: false, message: "Too many tries." })).toBe("Too many tries.");
  for (const answer of [{ ok: true }, null, "text", { challenge: "x" }]) expect(refusalMessage(answer)).toBeNull();
});
