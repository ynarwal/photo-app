import { EMAIL_PATTERN } from "../../core/email";

export const MESSAGE_MAX = 2000;
export const ANSWER_MAX = 1000;
export const EMAIL_MAX = 254;

export const KINDS = {
  idea: {
    label: "An idea",
    opening: "I wish it could",
    example: "print the photos while the party’s still going",
    followUp: "What would you use that for first?",
  },
  problem: {
    label: "A problem",
    opening: "It let me down when",
    example: "I tried to add forty photos from the car park",
    followUp: "What phone or computer were you using?",
  },
  praise: {
    label: "A nice thing",
    opening: "I loved it when",
    example: "Grandad’s photos turned up on the big screen",
    followUp: "And if you could change one thing?",
  },
};

export type FeedbackKind = keyof typeof KINDS;
export const KIND_NAMES: FeedbackKind[] = ["idea", "problem", "praise"];

export type NewNote = { kind: FeedbackKind; message: string; email: string | null };
export type SentNote = NewNote & { token: string; answer: string | null };

export type FeedbackField = "message" | "email";
export type FeedbackValues = { kind: FeedbackKind; message: string; email: string };
export type Refusal = { field: FeedbackField | null; error: string };
export type ParsedNote = { kind: "note"; note: NewNote } | { kind: "refused"; values: FeedbackValues; refusal: Refusal };

export function parseKind(value: unknown): FeedbackKind {
  return KIND_NAMES.find((name) => name === value) ?? "idea";
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.replace(/\r\n/g, "\n").trim() : "";
}

export function parseNote(form: FormData): ParsedNote {
  const values: FeedbackValues = { kind: parseKind(form.get("kind")), message: text(form, "message"), email: text(form, "email") };
  const refuse = (field: FeedbackField, error: string): ParsedNote => ({ kind: "refused", values, refusal: { field, error } });
  if (values.message === "") return refuse("message", "Write a few words first, then send it.");
  if (values.message.length > MESSAGE_MAX) return refuse("message", `That’s over ${MESSAGE_MAX.toLocaleString("en")} characters. Trim it a little, or send it in two parts.`);
  const isBadEmail = values.email !== "" && (values.email.length > EMAIL_MAX || !EMAIL_PATTERN.test(values.email));
  if (isBadEmail) return refuse("email", "That email address doesn’t look right. Fix it, or leave it empty.");
  return { kind: "note", note: { kind: values.kind, message: values.message, email: values.email || null } };
}

export type ParsedAnswer = { token: string; answer: string };

export function parseAnswer(form: FormData): ParsedAnswer {
  return { token: text(form, "token"), answer: text(form, "answer").slice(0, ANSWER_MAX) };
}
