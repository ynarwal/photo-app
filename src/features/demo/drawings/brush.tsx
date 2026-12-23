// A drawing's subject lies in the square from 0 to 600. Its scenery runs on past that, as far as the photo's shape needs.
export type Drawing = { defs: string; body: string };
export type Drawings = Record<number, () => Drawing>;
type Stop = [offset: number, color: string, opacity?: number];

export const LEFT = -240;
export const RIGHT = 840;
export const TOP = -100;
export const BOTTOM = 700;

export const short = (value: number): number => Math.round(value * 10) / 10;

export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

export function pick<T>(list: readonly T[], index: number): T {
  const found = list[index % list.length];
  if (found === undefined) throw new Error("There is nothing to pick from");
  return found;
}

export function repeat(count: number, draw: (index: number) => string): string {
  return Array.from({ length: count }, (_, index) => draw(index)).join("");
}

function stopList(stops: Stop[]): string {
  return stops.map(([offset, color, opacity = 1]) => `<stop offset="${offset}" stop-color="${color}"${opacity === 1 ? "" : ` stop-opacity="${opacity}"`}/>`).join("");
}

export function backdropShade(...stops: Stop[]): string {
  return `<linearGradient id="back" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="600">${stopList(stops)}</linearGradient>`;
}

export function shade(id: string, direction: "down" | "across" | "slanted", ...stops: Stop[]): string {
  const [x2, y2] = { down: [0, 1], across: [1, 0], slanted: [1, 1] }[direction];
  return `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stopList(stops)}</linearGradient>`;
}

export function glow(id: string, color: string, opacity = 0.9): string {
  return `<radialGradient id="${id}">${stopList([[0, color, opacity], [1, color, 0]])}</radialGradient>`;
}

export function band(fill: string, from: number, to = BOTTOM): string {
  return `<rect x="${LEFT}" y="${from}" width="${RIGHT - LEFT}" height="${to - from}" fill="${fill}"/>`;
}

export const backdrop = (): string => band("url(#back)", TOP);

export function circle(x: number, y: number, radius: number, fill: string, more = ""): string {
  return `<circle cx="${short(x)}" cy="${short(y)}" r="${short(radius)}" fill="${fill}"${more && ` ${more}`}/>`;
}

export function ellipse(x: number, y: number, rx: number, ry: number, fill: string, more = ""): string {
  return `<ellipse cx="${short(x)}" cy="${short(y)}" rx="${short(rx)}" ry="${short(ry)}" fill="${fill}"${more && ` ${more}`}/>`;
}

export function box(x: number, y: number, width: number, height: number, fill: string, corner = 0): string {
  return `<rect x="${short(x)}" y="${short(y)}" width="${short(width)}" height="${short(height)}"${corner ? ` rx="${corner}"` : ""} fill="${fill}"/>`;
}

export function shape(path: string, fill: string, more = ""): string {
  return `<path d="${path}" fill="${fill}"${more && ` ${more}`}/>`;
}

export function line(path: string, stroke: string, width: number, more = ""): string {
  return `<path d="${path}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${more && ` ${more}`}/>`;
}

export function put(x: number, y: number, inside: string, scale: number | string = 1, turn = 0): string {
  return `<g transform="translate(${short(x)} ${short(y)})${turn ? ` rotate(${short(turn)})` : ""}${scale === 1 ? "" : ` scale(${scale})`}">${inside}</g>`;
}

export const soften = (inside: string): string => `<g filter="url(#soft)">${inside}</g>`;

export function shadowOnGround(x: number, y: number, width: number, height = 12, opacity = 0.25): string {
  return ellipse(x, y, width, height, "#000", `opacity="${opacity}" filter="url(#soft)"`);
}

export function blurredLights(seed: number, count: number, colors: string[], [top, bottom]: [number, number], [least, most]: [number, number]): string {
  const random = seeded(seed);
  const lights = repeat(count, (i) => circle(LEFT + random() * (RIGHT - LEFT), top + random() * (bottom - top), least + random() * (most - least), pick(colors, i % colors.length), `opacity="${(0.25 + random() * 0.5).toFixed(2)}"`));
  return soften(lights);
}

// Needs glow("bulb", ...) in the drawing's defs.
export function stringOfLights([x0, y0]: [number, number], [x1, y1]: [number, number], sag: number, count: number, wire = "#0b0a12"): string {
  const bulbs = repeat(count - 1, (i) => {
    const t = (i + 1) / count;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t + sag * 4 * t * (1 - t);
    return circle(x, y + 10, 26, "url(#bulb)") + circle(x, y + 9, 6, "#fff4d2");
  });
  return line(`M${x0} ${y0}Q${(x0 + x1) / 2} ${(y0 + y1) / 2 + sag * 2} ${x1} ${y1}`, wire, 3) + bulbs;
}

export function bunting([x0, y0]: [number, number], [x1, y1]: [number, number], sag: number, count: number, colors: string[]): string {
  const at = (t: number) => ({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t + sag * 4 * t * (1 - t) });
  const half = ((x1 - x0) / count) * 0.36;
  const flags = repeat(count, (i) => {
    const { x, y } = at((i + 0.5) / count);
    return shape(`M${short(x - half)} ${short(y)}h${short(half * 2)}l${short(-half)} ${short(half * 2.3)}Z`, pick(colors, i % colors.length));
  });
  return line(`M${x0} ${y0}Q${(x0 + x1) / 2} ${(y0 + y1) / 2 + sag * 2} ${x1} ${y1}`, "#fff", 4) + flags;
}

// One path for each colour, so a hundred pieces stay small.
export function confetti(seed: number, count: number, [left, right]: [number, number], [top, bottom]: [number, number]): string {
  const colors = ["#f4b942", "#e85d4a", "#7fb7e0", "#ff9ecf", "#ffffff", "#7ea57c"];
  const paths = colors.map(() => "");
  const random = seeded(seed);
  for (let i = 0; i < count; i++) {
    const [x, y, width, height, turn] = [left + random() * (right - left), top + random() * (bottom - top), 8 + random() * 9, 5 + random() * 7, random() * Math.PI];
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const along = `${short(width * cos)} ${short(width * sin)}`;
    const down = `${short(-height * sin)} ${short(height * cos)}`;
    const back = `${short(-width * cos)} ${short(-width * sin)}`;
    paths[i % colors.length] += `M${short(x)} ${short(y)}l${along}l${down}l${back}Z`;
  }
  return colors.map((color, i) => shape(pick(paths, i), color)).join("");
}

export type Rose = [petal: string, fold: string, heart: string];
export const PINK: Rose = ["#f3a3ab", "#dd7682", "#c75868"];
export const CREAM: Rose = ["#fff3e6", "#f1d2bd", "#e2b498"];
export const AMBER: Rose = ["#f7c36c", "#e39c3b", "#cc7f21"];
export const WINE: Rose = ["#c95d74", "#a63f58", "#862b43"];

export function rose(x: number, y: number, r: number, [petal, fold, heart]: Rose): string {
  const outer = `M${short(x - r * 0.62)} ${short(y)}a${short(r * 0.62)} ${short(r * 0.62)} 0 1 1 ${short(r * 1.1)} ${short(r * 0.34)}`;
  const inner = `M${short(x + r * 0.34)} ${short(y + r * 0.1)}a${short(r * 0.34)} ${short(r * 0.34)} 0 1 1 ${short(-r * 0.4)} ${short(-r * 0.32)}`;
  return circle(x, y, r, petal) + line(outer, fold, short(r * 0.2)) + line(inner, heart, short(r * 0.18));
}

export function leaf(x: number, y: number, length: number, angle: number, fill: string): string {
  const half = short(length * 0.5);
  const belly = short(length * 0.34);
  return `<path transform="translate(${short(x)} ${short(y)}) rotate(${short(angle)})" d="M0 0Q${half} ${-belly} ${short(length)} 0Q${half} ${belly} 0 0Z" fill="${fill}"/>`;
}

export function bouquet(x: number, y: number, scale: number, turn: number): string {
  const leaves = repeat(11, (i) => leaf(0, 0, 150 + (i % 3) * 26, 180 + i * 18, i % 2 ? "#5f8a66" : "#7ea57c"));
  const roses: [number, number, number, Rose][] = [[0, -30, 44, PINK], [-66, -46, 36, CREAM], [64, -50, 38, WINE], [-26, -104, 32, AMBER], [36, -110, 30, PINK], [-104, -8, 26, WINE], [106, -10, 26, AMBER]];
  return put(x, y, leaves + roses.map(([rx, ry, r, color]) => rose(rx, ry, r, color)).join(""), scale, turn);
}

export function sparkle(x: number, y: number, size: number, fill = "#fff"): string {
  const thin = short(size * 0.26);
  const rest = short(size - size * 0.26);
  return shape(`M${x} ${y - size}l${thin} ${rest}l${rest} ${thin}l${-rest} ${thin}l${-thin} ${rest}l${-thin} ${-rest}l${-rest} ${-thin}l${rest} ${-thin}Z`, fill);
}

const LETTERS: Record<string, string> = {
  " ": "",
  C: "M15 4q-3 -4 -8 -4q-7 0 -7 11t7 11q5 0 8 -4", A: "M0 22L7.5 0L15 22M3 15H12", D: "M0 0V22H5q10 0 10 -11T5 0Z", E: "M13 0H0V22H13M0 11H10", F: "M13 0H0V22M0 11H10", G: "M15 4q-3 -4 -8 -4q-7 0 -7 11t8 11q7 0 7 -8h-6",
  H: "M0 0V22M15 0V22M0 11H15", I: "M2 0V22", J: "M4 0H14V14q0 8 -7 8t-7 -6", M: "M0 22V0L8 13L16 0V22", N: "M0 22V0L15 22V0", O: "M7.5 0q7.5 0 7.5 11t-7.5 11t-7.5 -11t7.5 -11Z",
  R: "M0 22V0H8q6 0 6 6t-6 6H0M8 12L14 22", S: "M14 4q-2 -4 -7 -4q-7 0 -7 6q0 5 7 5t7 5q0 6 -7 6q-6 0 -7 -4", K: "M0 0V22M14 0L0 13L14 22", T: "M0 0H15M7.5 0V22", Y: "M0 0L7.5 11L15 0M7.5 11V22", U: "M0 0V14q0 8 7 8t7 -8V0",
  "0": "M7.5 0q7.5 0 7.5 11t-7.5 11t-7.5 -11t7.5 -11Z", "1": "M1 5L7 0V22", "2": "M1 6q0 -6 7 -6t7 6q0 5 -15 16H15", "3": "M1 3q3 -3 7 -3q6 0 6 5.5t-7 5.5q8 0 8 5.5t-8 5.5q-5 0 -7 -4", "4": "M11 22V0L0 15H15", "7": "M0 0H15L5 22", "!": "M2 0V14M2 21.9V22",
};
const NARROW = new Set(["I", "!"]);

// A picture's file can't load a font, so its few words are drawn.
export function words(text: string, x: number, y: number, color: string, size = 1): string {
  const step = (letter: string) => (NARROW.has(letter) ? 11 : 24);
  const width = [...text].reduce((sum, letter) => sum + step(letter), -9);
  let from = -width / 2;
  const letters = [...text].map((letter) => {
    const path = LETTERS[letter];
    if (path === undefined) throw new Error(`Nobody has drawn the letter ${letter}`);
    const drawn = line(path, color, 4.4, `transform="translate(${short(from)} 0)"`);
    from += step(letter);
    return drawn;
  });
  return put(x, y, letters.join(""), size);
}
