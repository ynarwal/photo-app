import { join, toBase64Url } from "../src/core/bytes";

const encode = (text: string) => new TextEncoder().encode(text);
export const PRESENT_AND_VERIFIED = 0x05;
export const PRESENT_ONLY = 0x01;
const HAS_CREDENTIAL = 0x40;

type Signing = { challenge: string; origin?: string; rpId?: string; flags?: number; type?: string };

const HOST = "example.com";

async function authenticatorData(rpId: string, flags: number, credential: Uint8Array = new Uint8Array()): Promise<Uint8Array> {
  const rpIdHash = new Uint8Array(await crypto.subtle.digest("SHA-256", encode(rpId)));
  return join(rpIdHash, Uint8Array.of(flags, 0, 0, 0, 0), credential);
}

function derInteger(number: Uint8Array): Uint8Array {
  const start = number.findIndex((byte) => byte !== 0);
  const digits = number.slice(start);
  const body = digits[0]! >= 0x80 ? join(Uint8Array.of(0), digits) : digits;
  return join(Uint8Array.of(0x02, body.length), body);
}

function der(raw: Uint8Array): Uint8Array {
  const numbers = join(derInteger(raw.slice(0, 32)), derInteger(raw.slice(32)));
  return join(Uint8Array.of(0x30, numbers.length), numbers);
}

const ALGORITHMS = {
  ES256: { generate: { name: "ECDSA", namedCurve: "P-256" }, sign: { name: "ECDSA", hash: "SHA-256" } },
  RS256: {
    generate: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: Uint8Array.of(1, 0, 1) },
    sign: { name: "RSASSA-PKCS1-v1_5" },
  },
};

// Stands in for a phone: it holds one key and answers as a browser would.
export async function newDevice(algorithm: "ES256" | "RS256" = "ES256") {
  const { generate, sign } = ALGORITHMS[algorithm];
  const keys = (await crypto.subtle.generateKey(generate, true, ["sign", "verify"])) as CryptoKeyPair;
  const publicKey = toBase64Url(new Uint8Array((await crypto.subtle.exportKey("spki", keys.publicKey)) as ArrayBuffer));
  const id = crypto.getRandomValues(new Uint8Array(16));
  const credentialId = toBase64Url(id);
  const clientData = (type: string, { challenge, origin = `https://${HOST}` }: Signing) => encode(JSON.stringify({ type, challenge, origin, crossOrigin: false }));

  return {
    credentialId,
    async create(signing: Signing) {
      const credential = join(new Uint8Array(16), Uint8Array.of(0, id.length), id);
      const data = await authenticatorData(signing.rpId ?? HOST, (signing.flags ?? PRESENT_AND_VERIFIED) | HAS_CREDENTIAL, credential);
      return { clientDataJson: toBase64Url(clientData(signing.type ?? "webauthn.create", signing)), authenticatorData: toBase64Url(data), publicKey, algorithm };
    },
    async get(signing: Signing) {
      const data = await authenticatorData(signing.rpId ?? HOST, signing.flags ?? PRESENT_AND_VERIFIED);
      const json = clientData(signing.type ?? "webauthn.get", signing);
      const signed = join(data, new Uint8Array(await crypto.subtle.digest("SHA-256", json)));
      const raw = new Uint8Array(await crypto.subtle.sign(sign, keys.privateKey, signed));
      const signature = algorithm === "ES256" ? der(raw) : raw;
      return { credentialId, clientDataJson: toBase64Url(json), authenticatorData: toBase64Url(data), signature: toBase64Url(signature) };
    },
  };
}
