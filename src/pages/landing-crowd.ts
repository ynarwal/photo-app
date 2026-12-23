const SIZES = [1, 0.86, 1.1, 0.94, 1.04];
const WIDTH = 1000;

// The people in front of a screen, seen from behind. Their arms show while the section has the class "cheer".
export function crowd(people: number): string {
  const fans = Array.from({ length: people }, (_, i) => {
    const arms = i % 3 === 1 ? "M34 -74L52 -126" : "M-34 -74L-64 -128M34 -74L58 -132";
    const x = Math.round((i * WIDTH) / (people - 1));
    return `<g transform="translate(${x} 176) scale(${SIZES[i % SIZES.length]})"><g class="fan" style="--i:${i}"><path class="arms" d="${arms}"/><circle cy="-112" r="25"/><path d="M-46 30v-74q0 -42 46 -44t46 44v74Z"/></g></g>`;
  });
  return `<svg class="crowd" viewBox="0 0 ${WIDTH} 170" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${fans.join("")}</svg>`;
}
