export const NO_NAME = "you";

// The first words of the letter. The number of guests follows, in the page's own markup.
export function letterIntro(name: string): string {
  return name ? `${name} gave you a photo event` : "A photo event";
}

export function tidyName(typed: string): string {
  return typed.replace(/\s+/g, " ").trim();
}
