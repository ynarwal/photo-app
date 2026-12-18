import { describe, expect, it } from "vitest";
import { SHARE_ORIGIN, wordmark } from "../src/core/html";

describe("wordmark", () => {
  it("sets each dot of the name in its own span", () => {
    expect(wordmark("photos.example.com")).toBe(
      '<span class="wordmark">photos<span class="wm-dot">.</span>example<span class="wm-dot">.</span>com</span>',
    );
  });

  it("names the brand wherever the site is served from", () => {
    expect(new URL(SHARE_ORIGIN).hostname).toBe("localhost");
    expect(wordmark()).toBe('<span class="wordmark">everyone<span class="wm-dot">.</span>camera</span>');
  });

  it("escapes the name", () => {
    expect(wordmark("<b>.x")).toBe('<span class="wordmark">&#60;b&#62;<span class="wm-dot">.</span>x</span>');
  });
});
