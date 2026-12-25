export const FLAG_LABELS = {
  nudity: "May show nudity",
  suggestive: "May be sexually suggestive",
  violence: "May show violence",
  hate: "May show a hate symbol",
  unchecked: "Couldn’t be checked",
};

export type Flag = keyof typeof FLAG_LABELS;

const MODEL = "@cf/cloudflare/clef-2";
const CHECK_TIMEOUT_MS = 3000;
// A starting guess, to tune on real photos.
const FLAG_THRESHOLD = 0.7;

const QUESTIONS = {
  nudity: {
    type: "noul",
    instructions: "Does this photo show nudity or sexual activity?",
    criteria: {
      true: "Exposed genitals, buttocks or female nipples, or sexual activity.",
      false: "Anything else, including swimwear, kissing, breastfeeding and shirtless dancing.",
    },
  },
  suggestive: {
    type: "noul",
    instructions: "Is this photo sexually suggestive, or taken from pornography or an adult website?",
    criteria: {
      true: "Someone posing in lingerie or underwear, a sexual pose, or a picture or screenshot from pornography or an adult website, even if everyone in it is dressed.",
      false: "Anything else, including low-cut or short party clothes, swimwear, costumes, kissing, dancing, a garter toss and breastfeeding.",
    },
  },
  violence: {
    type: "noul",
    instructions: "Does this photo show real gore or a serious injury?",
    criteria: {
      true: "Real gore, or a real and serious injury.",
      false: "Anything else, including costumes, stage blood and cutting a cake with a knife.",
    },
  },
  hate: {
    type: "noul",
    instructions: "Does this photo show a hate symbol or a hate gesture?",
    criteria: {
      true: "A symbol or gesture of a hate group, such as a Nazi swastika or salute.",
      false: "Anything else, including religious and cultural symbols such as a Hindu, Buddhist or Jain swastika.",
    },
  },
};

const ONE_COPY_STATE = "A photo a guest added to a private event, such as a wedding or a party.";
const SEVERAL_COPIES_STATE =
  "A photo a guest added to a private event, such as a wedding or a party. The images are its small copy for the grid and the copy guests open full size, which should match. Answer yes when any of them shows it.";

const CATEGORIES = ["nudity", "suggestive", "violence", "hate"] as const;

export function isFlag(value: unknown): value is Flag {
  return typeof value === "string" && Object.hasOwn(FLAG_LABELS, value);
}

// Why a photo should wait for the host, or null when it looks fine. Never throws: a check that fails is "unchecked".
// Every copy other guests can see goes in the one call, so a harmless thumbnail can't vouch for a different full-size photo.
export async function checkPhoto(env: Env, eventId: number, copies: Blob[], timeoutMs = CHECK_TIMEOUT_MS): Promise<Flag | null> {
  try {
    const images = await Promise.all(copies.map(async (copy) => ({ content_type: copy.type || "image/jpeg", base64: toBase64(await copy.arrayBuffer()) })));
    const input = {
      model: "clef-2",
      state: images.length > 1 ? SEVERAL_COPIES_STATE : ONE_COPY_STATE,
      questions: QUESTIONS,
      images,
    };
    const signal = AbortSignal.timeout(timeoutMs);
    const timedOut = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new Error(`timed out after ${timeoutMs} ms`))));
    const output = await Promise.race([env.AI.run(MODEL, input, { signal }), timedOut]);
    return flagFrom(output);
  } catch (error) {
    console.error(`photo check failed for event ${eventId}: ${error instanceof Error ? error.message : "unknown error"}`);
    return "unchecked";
  }
}

function flagFrom(output: unknown): Flag | null {
  const answers = property(output, "answers");
  const scores = CATEGORIES.map((category) => ({ category, probability: probabilityIn(property(answers, category)) }));
  const [likeliest, ...others] = scores.filter(({ probability }) => probability >= FLAG_THRESHOLD).sort((a, b) => b.probability - a.probability);
  // Nude photos score as suggestive too, so the more serious reason wins.
  const moreSerious = likeliest?.category === "suggestive" ? others[0] : undefined;
  return (moreSerious ?? likeliest)?.category ?? null;
}

function probabilityIn(answer: unknown): number {
  const probability = property(answer, "noul");
  const isProbability = typeof probability === "number" && probability >= 0 && probability <= 1;
  if (!isProbability) throw new Error("the model's answer has no probability");
  return probability;
}

function property(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, name) : undefined;
}

function toBase64(data: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(data)) binary += String.fromCharCode(byte);
  return btoa(binary);
}
