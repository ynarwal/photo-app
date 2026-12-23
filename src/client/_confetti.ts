const PIECES = 26;
const COLOURS = ["#f4b942", "#e85d4a", "#9fd8ff", "#ff9ecf", "#9cc59a", "#f6a35b"];

// Where each piece of confetti flies, as inline styles: up and outwards, spread evenly over the top half.
export function confettiStyles(): string[] {
  return Array.from({ length: PIECES }, (_, i) => {
    const angle = Math.PI * (1.08 + (0.84 * i) / (PIECES - 1));
    const reach = 26 + ((i * 7) % 20);
    const turn = (i % 2 ? 1 : -1) * (240 + i * 20);
    return `--x:${(Math.cos(angle) * reach).toFixed(1)}cqw;--y:${(Math.sin(angle) * reach).toFixed(1)}cqw;--r:${turn}deg;--d:${80 + (i % 6) * 35}ms;background:${COLOURS[i % COLOURS.length]}`;
  });
}
