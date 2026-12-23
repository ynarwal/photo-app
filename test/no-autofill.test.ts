import { describe, expect, it } from "vitest";

const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });
const FIELD_TAG = /<(input|textarea)\b[^>]*>/g;
const NOT_TYPED_INTO = /type="(hidden|file|checkbox|radio|submit|button)"/;
// Sign-in codes and passwords keep the browser's help; "off" is ignored on password fields anyway.
const KEPT_AUTOFILL = ['autocomplete="one-time-code"', 'autocomplete="current-password"', 'autocomplete="new-password"'];

// A host types the same address every time they sign in, so the phone may offer it there.
const SIGN_IN_FILES = ["../src/features/auth/create-event-page.tsx", "../src/features/auth/views.tsx", "../src/pages/signin-sheet.ts"];

describe("browser autofill", () => {
  it("is off on every field people type into, except the email a host signs in with", () => {
    const fields = Object.entries(SOURCE_FILES)
      .filter(([file]) => !file.endsWith(".generated.ts"))
      .flatMap(([file, source]) => Array.from(source.matchAll(FIELD_TAG), (m) => ({ file, tag: m[0] })))
      .filter(({ tag }) => !NOT_TYPED_INTO.test(tag));
    expect(fields.length).toBeGreaterThan(20);

    const offersEmail = ({ tag }: { tag: string }) => tag.includes('type="email"') && tag.includes('autocomplete="email"');
    expect(fields.filter(offersEmail).map(({ file }) => file).sort()).toEqual(SIGN_IN_FILES);

    const offenders = fields.filter((field) => {
      const { tag } = field;
      const isOff = tag.includes('autocomplete="off"');
      const isKept = KEPT_AUTOFILL.some((value) => tag.includes(value));
      return !isOff && !isKept && !offersEmail(field);
    });
    expect(offenders).toEqual([]);
  });
});
