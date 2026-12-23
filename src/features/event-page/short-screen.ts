export const SHORT_SCREEN = "(min-width: 560px) and (max-height: 480px)";
export const LAPTOP_SCREEN = "(min-width: 900px) and (min-height: 481px)";

// A sideways phone can be 900px wide, but never this tall.
export const COMPUTER_SCREEN = "(min-width: 900px) and (min-height: 500px)";

export const FLOATING_BAR_SCREEN = `(min-width: 900px), ${SHORT_SCREEN}`;
export const BOTTOM_BAR_SCREEN = "(max-width: 559px), (max-width: 899px) and (min-height: 481px)";
