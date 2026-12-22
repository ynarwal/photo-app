import { describe, expect, it } from "vitest";
import { toBase64Url } from "../src/core/bytes";
import { deviceName, isSignedBy, parseAlgorithm, parseAssertion, parseAttestation, rawSignature, relyingParty, verifyAttestation, type StoredKey } from "../src/features/auth/passkey";

const bytes = (hex: string) => Uint8Array.from(hex.match(/../g)!, (pair) => parseInt(pair, 16));
const text = (hex: string) => toBase64Url(bytes(hex));
const P256_SPKI = "3059301306072a8648ce3d020106082a8648ce3d03010703420004";
const PARTY = { id: "example.org", origin: "https://example.org" };

// Section 16.7 of the WebAuthn Level 3 spec: https://www.w3.org/TR/webauthn-3/#sctn-test-vectors
const CREATED = {
  clientDataJson: text(
    "7b2274797065223a22776562617574686e2e637265617465222c226368616c6c656e6765223a227752684b58393334424634543345663153324831706c61325a725751475046746877365356756d56494249222c226f726967696e223a2268747470733a2f2f6578616d706c652e6f7267222c2263726f73734f726967696e223a66616c73652c22657874726144617461223a22636c69656e74446174614a534f4e206d617920626520657874656e6465642077697468206164646974696f6e616c206669656c647320696e20746865206675747572652c207375636820617320746869733a20396138624e596a4b436757724258552d66436c316167227d",
  ),
  authenticatorData: text(
    "bfabc37432958b063360d3ad6461c9c4735ae7f8edd46592a5e0f01452b2e4b54d00000000876ca4f52071c3e9b25509ef2cdf7ed60020c9a6f5b3462d02873fea0c56862234f99f081728084e511bb7760201a89054a5a50102032620012158201cf27f25da591208a4239c2e324f104f585525479a29edeedd830f48e77aeae522582059e4b7da6c0106e206ce390c93ab98a15a5ec3887e57f0cc2bece803b920c423",
  ),
  publicKey: text(`${P256_SPKI}1cf27f25da591208a4239c2e324f104f585525479a29edeedd830f48e77aeae559e4b7da6c0106e206ce390c93ab98a15a5ec3887e57f0cc2bece803b920c423`),
  algorithm: "ES256",
};
const CREDENTIAL_ID = text("c9a6f5b3462d02873fea0c56862234f99f081728084e511bb7760201a89054a5");
const SIGNATURE = "30450220694969d3ee928de6f02ef23a9c644d7d779916451734a94b432542f498a1ebe90221008b0819c824218a97152cd099c55bfb1477b29d900a49a64018314f9bfccda163";
const SIGNED = {
  credentialId: CREDENTIAL_ID,
  clientDataJson: text(
    "7b2274797065223a22776562617574686e2e676574222c226368616c6c656e6765223a2273524276704770587676463446524841565833496d4b4130453958773858306b526a44426c4d6668726255222c226f726967696e223a2268747470733a2f2f6578616d706c652e6f7267222c2263726f73734f726967696e223a66616c73652c22657874726144617461223a22636c69656e74446174614a534f4e206d617920626520657874656e6465642077697468206164646974696f6e616c206669656c647320696e20746865206675747572652c207375636820617320746869733a20415a4d77794d78496244382d756775464e7036723851227d",
  ),
  authenticatorData: text("bfabc37432958b063360d3ad6461c9c4735ae7f8edd46592a5e0f01452b2e4b50d00000000"),
  signature: text(SIGNATURE),
};
const KEY: StoredKey = { publicKey: CREATED.publicKey, algorithm: "ES256" };

// Section 16.2, whose authenticator did not check who was holding it.
const UNVERIFIED_KEY: StoredKey = { publicKey: text(`${P256_SPKI}afefa16f97ca9b2d23eb86ccb64098d20db90856062eb249c33a9b672f26df61930a56b87a2fca66334b03458abf879717c12cc68ed73290af2e2664796b9220`), algorithm: "ES256" };
const UNVERIFIED = {
  credentialId: text("f91f391db4c9b2fde0ea70189cba3fb63f579ba6122b33ad94ff3ec330084be4"),
  clientDataJson: text(
    "7b2274797065223a22776562617574686e2e676574222c226368616c6c656e6765223a224f63446e55685158756c5455506f334a5558543049393770767a7a59425039745a63685879617630314167222c226f726967696e223a2268747470733a2f2f6578616d706c652e6f7267222c2263726f73734f726967696e223a66616c73657d",
  ),
  authenticatorData: text("bfabc37432958b063360d3ad6461c9c4735ae7f8edd46592a5e0f01452b2e4b51900000000"),
  signature: text("3046022100f50a4e2e4409249c4a853ba361282f09841df4dd4547a13a87780218deffcd380221008480ac0f0b93538174f575bf11a1dd5d78c6e486013f937295ea13653e331e87"),
};

describe("the WebAuthn spec's own examples", () => {
  it("reads the passkey that was made", async () => {
    const attestation = parseAttestation(CREATED, PARTY)!;
    expect(attestation.challenge).toBe(text("c1184a5fddf8045e13dc47f54b61f5a656b666b59018f16d870e9256e9952012"));
    expect(await verifyAttestation(attestation, PARTY)).toEqual({ credentialId: CREDENTIAL_ID, ...KEY });
  });

  it("accepts the signature the passkey made", async () => {
    const assertion = parseAssertion(SIGNED, PARTY)!;
    expect(assertion.challenge).toBe(text("b1106fa46a57bef1781511c0557dc898a03413d5f0f17d244630c194c7e1adb5"));
    expect(await isSignedBy(KEY, assertion, PARTY)).toBe(true);
    expect(await isSignedBy(UNVERIFIED_KEY, assertion, PARTY)).toBe(false);
  });

  it("refuses a passkey that didn't check who was holding the device", async () => {
    expect(await isSignedBy(UNVERIFIED_KEY, parseAssertion(UNVERIFIED, PARTY)!, PARTY)).toBe(false);
  });
});

describe("what is refused", () => {
  it("another site's origin or id", async () => {
    expect(parseAssertion(SIGNED, { ...PARTY, origin: "https://www.example.org" })).toBeNull();
    expect(parseAttestation(CREATED, { ...PARTY, origin: "http://example.org" })).toBeNull();
    const other = { ...PARTY, id: "example.com" };
    expect(await isSignedBy(KEY, parseAssertion(SIGNED, other)!, other)).toBe(false);
    expect(await verifyAttestation(parseAttestation(CREATED, other)!, other)).toBeNull();
  });

  it("making a passkey in place of signing in, and the other way round", () => {
    expect(parseAssertion({ ...SIGNED, clientDataJson: CREATED.clientDataJson }, PARTY)).toBeNull();
    expect(parseAttestation({ ...CREATED, clientDataJson: SIGNED.clientDataJson }, PARTY)).toBeNull();
  });

  it("a body that isn't a passkey's", () => {
    for (const body of [null, "text", {}, { ...SIGNED, signature: 7 }, { ...SIGNED, clientDataJson: "!" }, { ...SIGNED, clientDataJson: toBase64Url(new TextEncoder().encode("{")) }]) {
      expect(parseAssertion(body, PARTY)).toBeNull();
    }
    for (const body of [null, {}, { ...CREATED, algorithm: "none" }, { ...CREATED, publicKey: undefined }]) expect(parseAttestation(body, PARTY)).toBeNull();
  });

  it("a key that can't be read, or data without a whole credential", async () => {
    const made = parseAttestation(CREATED, PARTY)!;
    expect(await verifyAttestation({ ...made, publicKey: "AAAA" }, PARTY)).toBeNull();
    expect(await verifyAttestation({ ...made, authenticatorData: made.authenticatorData.slice(0, 60) }, PARTY)).toBeNull();
    expect(await verifyAttestation({ ...made, authenticatorData: made.authenticatorData.slice(0, 40) }, PARTY)).toBeNull();
    const signed = parseAssertion(SIGNED, PARTY)!;
    expect(await verifyAttestation({ ...made, authenticatorData: signed.authenticatorData }, PARTY)).toBeNull();
  });
});

describe("rawSignature", () => {
  it("drops a leading zero and pads a short number", () => {
    const raw = rawSignature(bytes("3008020300800102010a"))!;
    expect(raw).toHaveLength(64);
    expect([...raw.slice(30, 32), raw[63]]).toEqual([0x80, 0x01, 0x0a]);
    expect(raw.slice(0, 30).every((byte) => byte === 0)).toBe(true);
  });

  it("refuses anything that isn't two whole numbers", () => {
    const tooLong = `3026022101${"11".repeat(32)}020101`;
    const wrong = ["", "3106020101020101", "3007020101020101", "3003020101", "3006030101020101", "3006020101020201", "3007020101020101ff", "3005020002010a", tooLong];
    for (const der of wrong) expect(rawSignature(der ? bytes(der) : new Uint8Array()), der).toBeNull();
  });
});

it("uses the address the host is on, except the old one", () => {
  expect(relyingParty(new Request("https://example.com/login?next=x"))).toEqual({ id: "example.com", origin: "https://example.com" });
  expect(relyingParty(new Request("http://localhost:8787/login"))).toEqual({ id: "localhost", origin: "http://localhost:8787" });
  expect(relyingParty(new Request(`https://${REDIRECT_DOMAIN}/login`))).toBeNull();
});

it("knows two signature algorithms", () => {
  expect(["ES256", "RS256", "none", undefined].map(parseAlgorithm)).toEqual(["ES256", "RS256", null, null]);
});

it.each([
  ["Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)", "iPhone"],
  ["Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)", "iPad"],
  ["Mozilla/5.0 (Linux; Android 16; Pixel 10)", "Android"],
  ["Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)", "Chromebook"],
  ["Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Windows"],
  ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "Mac"],
  ["Mozilla/5.0 (X11; Linux x86_64)", "Linux"],
  ["", "Unknown device"],
])("names the device in %s", (userAgent, name) => {
  expect(deviceName(userAgent)).toBe(name);
});
