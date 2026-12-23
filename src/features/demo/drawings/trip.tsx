import { backdrop, backdropShade, band, blurredLights, box, circle, ellipse, glow, leaf, line, put, repeat, shade, shape, shadowOnGround, short, stringOfLights, type Drawings } from "./brush";
import { HAIRS, SKINS, person, plate } from "./people";

type House = { x: number; width: number; top: number; wall: string };

function house({ x, width, top, wall }: House, isOurs = false): string {
  const roof = shape(`M${x - 8} ${top}L${x + width / 2} ${top - 58}L${x + width + 8} ${top}Z`, "#d9694a") + line(repeat(4, (i) => `M${short(x + width * (0.2 + i * 0.2))} ${top - 4}l${(1.5 - i) * 5} -22`), "#b8512f", 4);
  const windows = repeat(9, (i) => {
    const left = x + width * (0.12 + (i % 3) * 0.29);
    const y = top + 34 + Math.floor(i / 3) * 128;
    return box(left - 5, y - 5, width * 0.2 + 10, 82, "#fff", 3) + box(left, y, width * 0.2, 72, isOurs && i === 2 ? "#ffd27a" : "#5f7f92", 2) + line(`M${short(left - 6)} ${y + 80}h${short(width * 0.2 + 12)}`, "#3f4f4a", 4);
  });
  return box(x, top, width, 700 - top, wall) + roof + windows;
}

function ourWindow() {
  const row: House[] = [{ x: -240, width: 170, top: 190, wall: "#f4d58a" }, { x: -70, width: 160, top: 150, wall: "#e9a3a0" }, { x: 90, width: 190, top: 190, wall: "#a9cfd6" }, { x: 480, width: 170, top: 170, wall: "#f0c08a" }, { x: 650, width: 190, top: 200, wall: "#c9b8d8" }];
  const washing = line("M284 396Q380 420 476 396", "#fff", 3) + shape("M310 402h34v40h-34ZM360 408h22v46h-22Z", "#fff") + shape("M398 407h38v32h-38Z", "#e85d4a");
  const wave = person({ x: 440, y: 300, size: 0.52, coat: "#e85d4a", hair: HAIRS[0], hairstyle: "long", legs: null, left: [-50, -190], mood: "laugh" });
  return {
    defs: backdropShade([0, "#7fc4e4"], [1, "#ffe9cf"]),
    body: backdrop() + circle(470, 40, 34, "#fffbe8") + row.map((each) => house(each)).join("") + house({ x: 280, width: 200, top: 150, wall: "#fbeedd" }, true) + wave + box(410, 262, 60, 16, "#d9694a", 3) + washing,
  };
}

function coldSwim() {
  const swimmer = (x: number, y: number, size: number, skin: string, hair: string, cap?: string) => {
    const face = circle(0, -30, 34, skin) + shape("M-37 -30q-2 -40 37 -40t37 40q-32 -18 -74 0Z", cap ?? hair) + circle(-11, -28, 3.6, "#2a1b14") + circle(11, -28, 3.6, "#2a1b14") + shape("M-13 -14h26q-2 17 -13 17t-13 -17Z", "#7a2f2a");
    const arms = line("M-30 14L-62 -56M30 14L64 -46", skin, 17);
    return put(x, y, arms + face + ellipse(0, 12, 74, 15, "#fff", 'opacity="0.9"') + line("M-54 26h30M10 28h44", "#fff", 5, 'opacity="0.6"'), size);
  };
  const waves = line(repeat(16, (i) => `M${-230 + ((i * 173) % 1040)} ${300 + i * 20}q16 -10 32 0t32 0`), "#fff", 5, 'opacity="0.55"');
  const cliffs = shape("M840 270L700 236L660 170L590 176L560 226L500 244L470 280H840Z", "#d9a86a") + shape("M590 176L660 170L700 236L840 270V244L720 190L680 140L600 146Z", "#7fa06a");
  return {
    defs: backdropShade([0, "#8fd6ee"], [1, "#e8f7f4"]) + shade("sea", "down", [0, "#1f87a8"], [1, "#4fb8bf"]),
    body: backdrop() + circle(60, 90, 44, "#fffbe8") + cliffs + band("url(#sea)", 270) + waves + swimmer(140, 420, 1.15, SKINS[0], HAIRS[0]) + swimmer(450, 410, 1.1, SKINS[2], HAIRS[1], "#e85d4a") + swimmer(300, 500, 1.45, SKINS[3], HAIRS[2]),
  };
}

function tramUphill() {
  const side = (x: number, wall: string, isLeft: boolean) => shape(isLeft ? `M${x} -110H${x + 170}L${x + 130} 700H${x}Z` : `M${x} -110H${x + 180}V700H${x + 50}Z`, wall);
  const panes = repeat(5, (i) => box(18 + (i % 2) * 58, -60 + i * 112, 38, 66, "#5f7f92", 3) + box(500 + (i % 2) * 54, -40 + i * 112, 36, 66, "#fff4e2", 3));
  const street = shape("M120 700L230 330H370L490 700Z", "#a89a92") + line("M206 700L268 330M400 700L332 330", "#5f5552", 7);
  const tram = shadowOnGround(300, 560, 150, 14, 0.35) + box(176, 210, 248, 340, "#f6c344", 22) + box(176, 210, 248, 146, "#fffaf0", 22) + box(176, 330, 248, 36, "#f6c344") + box(192, 246, 64, 90, "#4a6a7a", 8) + box(268, 246, 64, 90, "#4a6a7a", 8) + box(344, 246, 64, 90, "#4a6a7a", 8) + circle(300, 432, 30, "#fff6d0", 'stroke="#c4902f" stroke-width="7"') + box(252, 190, 96, 34, "#33343c", 6) + line("M176 500h248", "#c23b2f", 12) + circle(224, 552, 15, "#33343c") + circle(376, 552, 15, "#33343c") + line("M300 190L260 110M300 -100V120M240 110h70", "#33343c", 5);
  const driver = circle(300, 296, 19, SKINS[1]) + shape("M279 294q0 -24 21 -24t21 24Z", "#23304a") + shape("M276 336q0 -22 24 -22t24 22Z", "#23304a");
  return {
    defs: backdropShade([0, "#f8b195"], [1, "#ffe3c8"]),
    body: backdrop() + circle(300, 90, 60, "#fff3d1") + shape("M160 330L300 250L450 330Z", "#d98a6a") + side(-10, "#e9a3a0", true) + side(430, "#a9cfd6", false) + panes + street + tram + driver,
  };
}

function bridgeAtSunset() {
  const bridge = line("M-240 330H840", "#8a2f3a", 13) + line("M20 180V420M580 180V420M-240 250Q-120 330 20 186Q300 470 580 186Q700 330 840 250", "#8a2f3a", 9) + line(repeat(21, (i) => `M${60 + i * 24} ${short(330 - 128 * ((i - 10) / 10) ** 2)}V330`), "#8a2f3a", 3);
  const wall = band("#3a2b4f", 540) + band("#4a3860", 530, 552);
  const sitter = (x: number, coat: string, hair: string, hairstyle: "long" | "short" | "bun") => person({ x, y: 616, size: 1.35, coat, skin: "#8a5a50", hair, hairstyle, legs: null, mood: "behind" });
  return {
    defs: backdropShade([0, "#5b4a8a"], [0.4, "#e5695a"], [1, "#ffc98b"]) + glow("sun", "#fff0c4") + shade("water", "down", [0, "#e58a6a"], [1, "#6a4a78"]),
    body: backdrop() + circle(300, 330, 230, "url(#sun)") + circle(300, 340, 58, "#fff4d6") + shape("M-240 400Q-60 350 120 392T500 380T840 400V430H-240Z", "#7a4468") + band("url(#water)", 420) + line("M250 440h100M220 464h160M262 490h90M-120 460h90M600 470h120", "#ffe2b0", 5, 'opacity="0.6"') + bridge + sitter(236, "#5a3f6a", "#241a2e", "bun") + sitter(352, "#4a3458", "#30202a", "short") + wall,
  };
}

function tilesAndLemons() {
  const tile = (x: number, y: number) => put(x, y, box(2, 2, 96, 96, "#f8fbff") + line("M50 10Q58 42 90 50Q58 58 50 90Q42 58 10 50Q42 42 50 10ZM2 2q26 4 26 26q-22 0 -26 -26ZM98 2q-26 4 -26 26q22 0 26 -26ZM2 98q26 -4 26 -26q-22 0 -26 26ZM98 98q-26 -4 -26 -26q22 0 26 26Z", "#3f72a8", 5) + circle(50, 50, 9, "#f6c344"));
  const wall = repeat(48, (i) => tile(-100 + (i % 8) * 100, Math.floor(i / 8) * 100 - 20));
  const lemon = (x: number, y: number, turn: number) => put(x, y, shape("M-44 0q8 -30 40 -30t44 24l12 6l-12 6q-10 24 -44 24t-40 -30Z", "#f6c93f") + ellipse(-8, -12, 14, 6, "#fff", 'opacity="0.5"'), 1, turn);
  const bowl = shape("M130 430H470q-10 116 -110 124H240q-100 -8 -110 -124Z", "#e8604c") + line("M136 456h328", "#fff4e2", 9);
  return {
    defs: backdropShade([0, "#c5e3f0"], [1, "#dfeef5"]),
    body: backdrop() + wall + band("#c98a5a", 510) + band("#d99b6a", 510, 526) + shadowOnGround(300, 560, 180, 14) + leaf(230, 360, 90, -140, "#5f8a4a") + leaf(400, 350, 96, -36, "#6f9a52") + lemon(210, 412, -14) + lemon(390, 412, 160) + lemon(300, 392, 6) + lemon(252, 356, 40) + lemon(350, 350, -30) + leaf(330, 320, 70, -70, "#5f8a4a") + bowl,
  };
}

function longDinner() {
  const diners = person({ x: 110, y: 470, size: 1.5, coat: "#c9675a", skin: SKINS[0], hair: HAIRS[0], hairstyle: "long", right: [52, -150], mood: "laugh" }) + person({ x: 490, y: 470, size: 1.5, coat: "#4f7f9f", skin: SKINS[2], hair: HAIRS[1], left: [-52, -150], mood: "laugh" }) + person({ x: 240, y: 440, size: 1.4, coat: "#e0a458", skin: SKINS[1], hair: HAIRS[1] }) + person({ x: 366, y: 440, size: 1.4, coat: "#7a8f5a", skin: SKINS[3], hair: HAIRS[3], hairstyle: "bun" });
  const glass = (x: number, y: number) => put(x, y, shape("M-15 -50h30q0 34 -15 34t-15 -34Z", "#c23b4c") + line("M0 -16V6M-12 6H12", "#fff", 4));
  const table = shape("M20 420H580L640 710H-40Z", "#fff4e2") + shape("M20 420H580L584 440H16Z", "#fff");
  return {
    defs: backdropShade([0, "#101a2c"], [0.6, "#2c2a4a"], [1, "#7a4a3a"]) + glow("bulb", "#ffc56b", 0.75),
    body: backdrop() + blurredLights(206, 22, ["#ffc56b", "#ff8a5c"], [40, 330], [8, 22]) + stringOfLights([-20, -40], [620, -20], 66, 11) + stringOfLights([-20, 70], [620, 50], 60, 11) + diners + table + plate(130, 520, 70) + plate(470, 520, 70) + plate(300, 480, 60) + plate(300, 620, 92, "#e2a45c") + line("M250 616q26 -30 62 -14t42 6", "#8fa3b0", 20) + glass(210, 480) + glass(392, 480) + glass(200, 590) + glass(412, 594) + circle(110, 512, 13, "#e2a45c") + circle(140, 514, 13, "#e2a45c") + circle(470, 514, 15, "#e2a45c"),
  };
}

function lastWave() {
  const board = put(392, 470, shape("M0 -300q52 90 44 240q-6 110 -44 150q-38 -40 -44 -150q-8 -150 44 -240Z", "#fff4e2") + line("M0 -270V60", "#e85d4a", 9), 1, 8);
  return {
    defs: backdropShade([0, "#f2937a"], [1, "#ffd0a6"]) + shade("sea", "down", [0, "#476a94"], [1, "#8a9ab0"]) + glow("sun", "#fff3d1"),
    body: backdrop() + circle(180, 220, 200, "url(#sun)") + circle(180, 230, 58, "#fff6dc") + band("url(#sea)", 300) + line("M0 330h120M200 350h140M420 330h150M60 380h150M340 396h200", "#ffd9b0", 5, 'opacity="0.6"') + shape("M0 450Q80 420 170 446T340 440T600 436V710H0Z", "#fff", 'opacity="0.7"') + shape("M0 470Q80 440 170 466T340 460T600 456V710H0Z", "#e2bd8c") + shadowOnGround(300, 652, 170, 14) + board + person({ x: 278, y: 654, size: 1.85, coat: "#2f4a6a", skin: SKINS[1], hair: HAIRS[1], right: [48, -96], left: [-46, -70], legs: SKINS[1] }),
  };
}

function theHill() {
  const walkers: [number, number, string, string, string, "short" | "long" | "bun"][] = [[-110, 596, "#e8604c", SKINS[0], HAIRS[0], "long"], [70, 520, "#4f7f9f", SKINS[2], HAIRS[1], "short"], [230, 440, "#f2c14e", SKINS[1], HAIRS[1], "short"], [380, 366, "#7a5a9a", SKINS[3], HAIRS[3], "bun"], [530, 292, "#5aa9a3", SKINS[0], HAIRS[2], "short"]];
  const steps = repeat(16, (i) => box(-240 + i * 68, 620 - i * 33, 700, 700, i % 2 ? "#d9c8a8" : "#cdbb98"));
  const chapel = put(720, 180, box(-70, -120, 140, 130, "#fffaf0") + shape("M-84 -120L0 -186L84 -120Z", "#d9694a") + box(-18, -60, 36, 70, "#5f7f92", 16) + line("M0 -186v-40M-14 -210h28", "#5a4a3a", 7), 1);
  return {
    defs: backdropShade([0, "#9fd3ea"], [1, "#f5f1e4"]),
    body: backdrop() + circle(60, 110, 46, "#fffbe8") + shape("M190 90q22 -32 56 -12q24 -34 62 -6q40 -4 40 20H190Z", "#fff", 'opacity="0.85"') + shape("M-240 420Q-40 300 160 380T560 300L840 240V700H-240Z", "#a9c48f") + chapel + steps + walkers.map(([x, y, coat, skin, hair, hairstyle], i) => person({ x, y, size: 1.05, coat, skin, hair, hairstyle, lean: 7, right: i % 2 ? [40, -80] : undefined, left: i === 4 ? [-48, -176] : [-40, -76], mood: i === 4 ? "laugh" : "smile" })).join(""),
  };
}

export const TRIP: Drawings = { 201: ourWindow, 202: coldSwim, 203: tramUphill, 204: bridgeAtSunset, 205: tilesAndLemons, 206: longDinner, 207: lastWave, 208: theHill };
