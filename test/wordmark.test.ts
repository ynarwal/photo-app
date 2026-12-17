import { describe, expect, it } from "vitest";
import { SHARE_ORIGIN, wordmark } from "../src/core/html";

describe("wordmark", () => {
  it("sets each dot of the host name in its own span", () => {
    expect(wordmark("photos.example.com")).toBe(
      '<span class="wordmark">photos<span class="wm-dot">.</span>example<span class="wm-dot">.</span>com</span>',
    );
  });

  it("uses the configured origin's host name, without scheme or port", () => {
    const hostname = new URL(SHARE_ORIGIN).hostname;
    expect(hostname).toBe("localhost");
    expect(wordmark()).toBe(`<span class="wordmark">${hostname}</span>`);
  });

  it("escapes the host name", () => {
    expect(wordmark("<b>.x")).toBe('<span class="wordmark">&#60;b&#62;<span class="wm-dot">.</span>x</span>');
  });
});
