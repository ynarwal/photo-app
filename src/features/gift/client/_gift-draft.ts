export const GIFT_DRAFT = "gift-draft";
export const PAID_GIFT = "gift-paid";

// The size's own words, such as "up to 25 guests".
const GUEST_RANGE = /^(up to|over) \d+ guests$/;

export type GiftDraft = { name: string; note: string; guests: string };

export function draftText(draft: GiftDraft): string {
  return JSON.stringify(draft);
}

// What the giver typed before paying, for the page they come back to. Anything unreadable counts as nothing kept.
export function parseDraft(stored: string | null): GiftDraft | null {
  if (!stored) return null;
  try {
    const { name, note, guests }: Partial<Record<keyof GiftDraft, unknown>> = JSON.parse(stored);
    const isDraft = typeof name === "string" && name !== "" && typeof note === "string" && typeof guests === "string" && GUEST_RANGE.test(guests);
    return isDraft ? { name, note, guests } : null;
  } catch {
    return null;
  }
}

// The next gift starts empty, so a draft that was paid for isn't put back in the form.
export function unpaidDraft(stored: string | null, paid: string | null): GiftDraft | null {
  return stored === paid ? null : parseDraft(stored);
}
