import { fromBase64Url, join, toBase64Url } from "../../core/bytes";
import { requestHostname } from "../../core/queries";

export type RelyingParty = { id: string; origin: string };
export type Algorithm = "ES256" | "RS256";
export type StoredKey = { publicKey: string; algorithm: Algorithm };
export type NewPasskey = StoredKey & { credentialId: string };

type CeremonyType = "webauthn.create" | "webauthn.get";
type Ceremony = { challenge: string; clientDataJson: Uint8Array; authenticatorData: Uint8Array };
type Attestation = Ceremony & StoredKey;
type Assertion = Ceremony & { credentialId: string; signature: Uint8Array };

const USER_PRESENT = 0x01;
const USER_VERIFIED = 0x04;
const HAS_CREDENTIAL = 0x40;
const RP_ID_HASH_BYTES = 32;
const CREDENTIAL_LENGTH_AT = 53;
const CREDENTIAL_ID_AT = 55;
const P256_NUMBER_BYTES = 32;
const DER_SEQUENCE = 0x30;
const DER_INTEGER = 0x02;

const IMPORT_AS = {
  ES256: { name: "ECDSA", namedCurve: "P-256" },
  RS256: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
};
const VERIFY_AS = {
  ES256: { name: "ECDSA", hash: "SHA-256" },
  RS256: { name: "RSASSA-PKCS1-v1_5" },
};

// Null on the old address: a passkey belongs to one hostname, and one made there would be lost on the current address.
export function relyingParty(request: Request): RelyingParty | null {
  const id = requestHostname(request);
  return id === REDIRECT_DOMAIN ? null : { id, origin: new URL(request.url).origin };
}

export function parseAlgorithm(value: unknown): Algorithm | null {
  return value === "ES256" || value === "RS256" ? value : null;
}

function field(body: unknown, name: string): string {
  const value: unknown = typeof body === "object" && body !== null ? Reflect.get(body, name) : undefined;
  if (typeof value !== "string") throw new Error(`"${name}" is not text`);
  return value;
}

function readCeremony(body: unknown, type: CeremonyType, party: RelyingParty): Ceremony | null {
  const clientDataJson = fromBase64Url(field(body, "clientDataJson"));
  const clientData: unknown = JSON.parse(new TextDecoder().decode(clientDataJson));
  const isThisCeremony = field(clientData, "type") === type && field(clientData, "origin") === party.origin;
  if (!isThisCeremony) return null;
  return { challenge: field(clientData, "challenge"), clientDataJson, authenticatorData: fromBase64Url(field(body, "authenticatorData")) };
}

export function parseAttestation(body: unknown, party: RelyingParty): Attestation | null {
  try {
    const ceremony = readCeremony(body, "webauthn.create", party);
    const algorithm = parseAlgorithm(field(body, "algorithm"));
    if (!ceremony || !algorithm) return null;
    return { ...ceremony, publicKey: field(body, "publicKey"), algorithm };
  } catch {
    return null;
  }
}

export function parseAssertion(body: unknown, party: RelyingParty): Assertion | null {
  try {
    const ceremony = readCeremony(body, "webauthn.get", party);
    if (!ceremony) return null;
    return { ...ceremony, credentialId: field(body, "credentialId"), signature: fromBase64Url(field(body, "signature")) };
  } catch {
    return null;
  }
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

async function isVerifiedFor(data: Uint8Array, party: RelyingParty): Promise<boolean> {
  const expected = await sha256(new TextEncoder().encode(party.id));
  const isForParty = expected.every((byte, i) => data[i] === byte);
  const flags = data[RP_ID_HASH_BYTES] ?? 0;
  const isPersonChecked = (flags & USER_PRESENT) !== 0 && (flags & USER_VERIFIED) !== 0;
  return isForParty && isPersonChecked;
}

function readCredentialId(data: Uint8Array): string | null {
  const hasCredential = ((data[RP_ID_HASH_BYTES] ?? 0) & HAS_CREDENTIAL) !== 0;
  if (!hasCredential || data.length < CREDENTIAL_ID_AT) return null;
  const length = new DataView(data.buffer, data.byteOffset, data.length).getUint16(CREDENTIAL_LENGTH_AT);
  const id = data.slice(CREDENTIAL_ID_AT, CREDENTIAL_ID_AT + length);
  return length > 0 && id.length === length ? toBase64Url(id) : null;
}

function importKey({ publicKey, algorithm }: StoredKey): Promise<CryptoKey> {
  return crypto.subtle.importKey("spki", fromBase64Url(publicKey), IMPORT_AS[algorithm], false, ["verify"]);
}

// The caller must already have used up `attestation.challenge`.
export async function verifyAttestation(attestation: Attestation, party: RelyingParty): Promise<NewPasskey | null> {
  const { authenticatorData, publicKey, algorithm } = attestation;
  if (!(await isVerifiedFor(authenticatorData, party))) return null;
  const credentialId = readCredentialId(authenticatorData);
  const isUsableKey = await importKey({ publicKey, algorithm }).then(() => true, () => false);
  return credentialId && isUsableKey ? { credentialId, publicKey, algorithm } : null;
}

// Passkeys sign in ASN.1 DER, and Web Crypto wants the two numbers side by side, 32 bytes each.
export function rawSignature(der: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (der[0] !== DER_SEQUENCE || der[1] !== der.length - 2) return null;
  const first = readInteger(der, 2);
  const second = first && readInteger(der, first.end);
  if (!first || !second || second.end !== der.length) return null;
  return join(first.number, second.number);
}

function readInteger(der: Uint8Array, at: number): { number: Uint8Array; end: number } | null {
  const length = der[at + 1];
  if (der[at] !== DER_INTEGER || !length) return null;
  const end = at + 2 + length;
  if (end > der.length) return null;
  const digits = der.slice(at + 2, end);
  const significant = digits[0] === 0 ? digits.slice(1) : digits;
  if (significant.length > P256_NUMBER_BYTES) return null;
  const number = new Uint8Array(P256_NUMBER_BYTES);
  number.set(significant, P256_NUMBER_BYTES - significant.length);
  return { number, end };
}

// The caller must already have used up `assertion.challenge`. A sign count isn't checked: synced passkeys always send 0.
export async function isSignedBy(key: StoredKey, assertion: Assertion, party: RelyingParty): Promise<boolean> {
  if (!(await isVerifiedFor(assertion.authenticatorData, party))) return false;
  const signature = key.algorithm === "ES256" ? rawSignature(assertion.signature) : assertion.signature;
  if (!signature) return false;
  const signed = join(assertion.authenticatorData, await sha256(assertion.clientDataJson));
  return crypto.subtle.verify(VERIFY_AS[key.algorithm], await importKey(key), signature, signed);
}

const DEVICES: [RegExp, string][] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/CrOS/, "Chromebook"],
  [/Windows/, "Windows"],
  [/Macintosh/, "Mac"],
  [/Linux/, "Linux"],
];

export function deviceName(userAgent: string): string {
  return DEVICES.find(([pattern]) => pattern.test(userAgent))?.[1] ?? "Unknown device";
}
