import { FROM_ADDRESS, sendEmail } from "../../core/email";
import { KINDS, type SentNote } from "./note";
import { markEmailed, notesToEmail } from "./queries";

const SUBJECT_MAX = 80;

function noteText({ kind, message, answer, email }: SentNote): string {
  const { opening, followUp } = KINDS[kind];
  const lines = [`${opening}…`, message];
  if (answer) lines.push("", followUp, answer);
  lines.push("", email ? `Write back to: ${email}` : "They left no email address.");
  return lines.join("\n");
}

function subject(notes: SentNote[]): string {
  const [first] = notes;
  if (!first || notes.length > 1) return `${notes.length} notes from the feedback page`;
  const line = `${KINDS[first.kind].opening} ${first.message.replace(/\s+/g, " ")}`;
  return line.length > SUBJECT_MAX ? `${line.slice(0, SUBJECT_MAX - 1)}…` : line;
}

// A note that couldn't be emailed stays unmarked, so the next run tries it again.
export async function emailNewNotes(env: Env, now = Date.now()): Promise<void> {
  const notes = await notesToEmail(env, now);
  if (notes.length === 0) return;
  const sent = await sendEmail(env, "feedback", { to: FROM_ADDRESS, subject: subject(notes), text: notes.map(noteText).join("\n\n----\n\n") });
  if (sent) await markEmailed(env, notes, now);
}
