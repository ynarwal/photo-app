import { backdrop, backdropShade, band, box, bunting, circle, ellipse, glow, line, pick, put, repeat, seeded, shade, shadowOnGround, shape, words, type Drawings } from "./brush";
import { HAIRS, SKINS, person, rowOfHeads } from "./people";

type Runner = { x: number; y: number; size: number; vest: string; skin: string; hair: string; bib: string };

function runner({ x, y, size, vest, skin, hair, bib }: Runner): string {
  const legs = line("M4 -118L34 -84L20 -44M-4 -118L-26 -78L-62 -84", skin, 17) + line("M20 -44l18 6M-62 -84l-4 -16", "#e85d4a", 14) + shape("M-20 -138h42l14 34l-22 10l-14 -20l-12 22l-22 -8Z", "#23304a");
  const arms = line("M18 -190L42 -166L62 -190M-18 -190L-44 -172L-36 -146", skin, 13);
  const body = shape("M-24 -204q24 -12 48 0l-4 72q-20 8 -40 0Z", vest) + box(-15, -182, 30, 24, "#fff", 3) + put(0, -178, words(bib, 0, 0, "#23304a", 0.55));
  const head = circle(4, -232, 24, skin) + shape("M-22 -232q-2 -30 28 -30t24 28q-22 -14 -52 2Z", hair) + circle(12, -230, 2.5, "#2a1b14") + line("M8 -220q6 5 12 0", "#2a1b14", 2.6);
  return shadowOnGround(x, y - 6, 48 * size, 7) + put(x, y - 10, legs + arms + body + head, size);
}

const HARBOUR = band("#7fb3cc", 330, 400) + line("M-220 352h120M-20 366h160M300 350h130M560 368h180", "#fff", 4, 'opacity="0.5"');

function crane(x: number, y: number, size: number, color: string): string {
  return put(x, y, line("M-30 0L-10 -190M30 0L10 -190M-22 -70H22M-16 -130H16M0 -190V-240M-70 -196L170 -250M0 -240L170 -250M130 -241V-180", color, 9) + box(-24, -212, 48, 30, color, 3) + box(118, -182, 24, 18, color, 2), size);
}

function startLine() {
  const field: Runner[] = [
    { x: -90, y: 560, size: 1.05, vest: "#5aa9a3", skin: SKINS[1], hair: HAIRS[1], bib: "71" }, { x: 60, y: 540, size: 1, vest: "#f2c14e", skin: SKINS[3], hair: HAIRS[4], bib: "30" }, { x: 540, y: 542, size: 1, vest: "#7a5a9a", skin: SKINS[0], hair: HAIRS[2], bib: "12" }, { x: 680, y: 560, size: 1.05, vest: "#e88aa0", skin: SKINS[2], hair: HAIRS[1], bib: "47" },
    { x: 180, y: 588, size: 1.3, vest: "#f25f4c", skin: SKINS[2], hair: HAIRS[1], bib: "10" }, { x: 420, y: 590, size: 1.3, vest: "#3f6fb3", skin: SKINS[0], hair: HAIRS[0], bib: "24" }, { x: 300, y: 604, size: 1.45, vest: "#fff4e2", skin: SKINS[1], hair: HAIRS[1], bib: "31" },
  ];
  const arch = shape("M60 470V120q0 -50 50 -50h380q50 0 50 50v350h-54V146q0 -22 -22 -22H136q-22 0 -22 22v324Z", "#f25f4c") + words("START", 300, 76, "#fff", 1.7);
  return {
    defs: backdropShade([0, "#bcd9ee"], [1, "#eaf4fa"]),
    body: backdrop() + HARBOUR + crane(-120, 334, 0.9, "#8fa3b0") + crane(690, 334, 0.8, "#8fa3b0") + band("#9aa5ac", 396) + shape("M200 396h200l260 304H-60Z", "#87929a") + line("M300 420v24M300 480v40M300 560v60", "#fff", 9, 'opacity="0.8"') + bunting([-240, 180], [84, 130], 30, 9, ["#f2c14e", "#fff", "#3f6fb3"]) + bunting([516, 130], [840, 180], 30, 9, ["#f2c14e", "#fff", "#3f6fb3"]) + arch + field.map(runner).join(""),
  };
}

function cheering() {
  const board = put(300, 150, box(-150, -96, 300, 176, "#fffdf8", 6) + words("GO", 0, -64, "#c2335f", 3) + words("IRIS!", 0, 26, "#3f6fb3", 1.5) + line("M0 80V230", "#b98a5a", 16), 1, -4);
  const houses = [["#e8a37a", 0], ["#f2cf9a", 1], ["#d98a7a", 2], ["#ecc0a0", 3]].map(([color, i]) => box(Number(i) * 160 - 20, -30 + (Number(i) % 2) * 40, 150, 560, String(color)) + repeat(6, (n) => box(Number(i) * 160 + 8 + (n % 2) * 60, 20 + Math.floor(n / 2) * 110 + (Number(i) % 2) * 40, 38, 58, "#fff4e2", 3))).join("");
  return {
    defs: backdropShade([0, "#ffe3c2"], [1, "#fff4e2"]),
    body: backdrop() + houses + band("#9aa5ac", 560) + board + person({ x: 300, y: 690, size: 1.9, coat: "#c2335f", skin: SKINS[2], hair: HAIRS[1], hairstyle: "bun", left: [-10, -206], right: [10, -192], mood: "laugh" }) + person({ x: 90, y: 700, size: 1.7, coat: "#5aa9a3", skin: SKINS[0], hair: HAIRS[2], hairstyle: "long", left: [-46, -176], mood: "laugh" }) + person({ x: 512, y: 700, size: 1.7, coat: "#e0a458", skin: SKINS[1], hair: HAIRS[1], right: [48, -176], mood: "laugh" }) + put(594, 392, shape("M-18 0q0 -34 18 -34t18 34l8 10h-52Z", "#f2c14e") + circle(0, 14, 7, "#cc7f21"), 1.2, 16),
  };
}

function throughThePuddle() {
  const random = seeded(403);
  const drops = repeat(52, () => {
    const angle = Math.PI * (1.04 + random() * 0.92);
    const reach = 90 + random() * 330;
    return circle(300 + Math.cos(angle) * reach, 500 + Math.sin(angle) * reach * 0.72, 3 + random() * 9, random() < 0.5 ? "#e9f6fc" : "#9fcfe6");
  });
  const splash = shape("M60 520Q20 400 -40 340Q70 380 130 470Q130 340 90 230Q190 330 220 460M380 460Q420 320 520 220Q480 340 480 470Q540 380 650 330Q590 410 540 520Z", "#bfe3f3", 'opacity="0.9"');
  const shoe = shape("M168 470q-14 -84 10 -120l70 -12q22 50 78 66q86 18 108 62q10 34 -18 40H190q-22 -4 -22 -36Z", "#f25f4c") + shape("M166 484h270q6 28 -26 30H192q-26 -4 -26 -30Z", "#fff") + line("M262 372l36 -22M286 392l34 -24M314 406l30 -24", "#fff", 9) + shape("M190 440q60 -40 100 6q40 30 130 22q-80 30 -140 0t-90 -28Z", "#fff", 'opacity="0.85"');
  const leg = line("M212 352Q190 200 250 -40", SKINS[1], 78) + line("M206 330q32 12 62 -2", "#fff", 34);
  return {
    defs: backdropShade([0, "#a9c4a0"], [1, "#6f8f74"]) + shade("water", "down", [0, "#7fb3cc"], [1, "#4a7f9c"]),
    body: backdrop() + repeat(9, (i) => circle(-200 + i * 130, 150 + (i % 3) * 30, 110, i % 2 ? "#8fb58c" : "#7fa87c")) + band("#8a7560", 380) + ellipse(300, 540, 420, 74, "url(#water)") + ellipse(300, 530, 300, 34, "#cfe9f5", 'opacity="0.5"') + leg + shoe + splash + drops,
  };
}

function medals() {
  const medal = (x: number, top: number, ribbon: string, other: string) => shape(`M${x - 40} -20h34l24 ${top + 20}h-34Z`, ribbon) + shape(`M${x + 40} -20h-34l-24 ${top + 20}h34Z`, other) + circle(x, top + 58, 66, "#b8862f") + circle(x, top + 54, 64, "url(#gold)") + circle(x, top + 54, 50, "none", 'stroke="#fff3c4" stroke-width="4"') + words("10", x - 14, top + 38, "#8a5c14", 1.35) + line(`M${x + 24} ${top + 38}v30M${x + 40} ${top + 38}l-15 15l15 15`, "#8a5c14", 5);
  return {
    defs: backdropShade([0, "#dfeafc"], [1, "#b9cfee"]) + shade("gold", "slanted", [0, "#ffe9a8"], [0.5, "#e8b53c"], [1, "#b8862f"]),
    body: backdrop() + band("#c9d9f2", 470) + medal(-150, 300, "#2f5fb3", "#fff") + medal(10, 360, "#c2335f", "#fff") + medal(590, 360, "#c2335f", "#fff") + medal(750, 300, "#2f5fb3", "#fff") + medal(160, 250, "#2f5fb3", "#fff") + medal(440, 250, "#2f5fb3", "#fff") + medal(300, 360, "#f25f4c", "#f2c14e"),
  };
}

function theDog() {
  const ears = shape("M196 210q-40 -110 -4 -150q56 24 74 108ZM404 210q40 -110 4 -150q-56 24 -74 108Z", "#4a4a55");
  const head = shape("M300 140q-116 0 -118 126q4 130 118 134q114 -4 118 -134q-2 -126 -118 -126Z", "#5d5d6a") + shape("M300 150q-26 50 -28 112q-54 24 -46 80q18 52 74 56q56 -4 74 -56q8 -56 -46 -80q-2 -62 -28 -112Z", "#fff");
  const face = circle(240, 250, 17, "#2a1b14") + circle(360, 250, 17, "#2a1b14") + circle(246, 243, 6, "#fff") + circle(366, 243, 6, "#fff") + shape("M270 304q30 -18 60 0q-4 28 -30 30q-26 -2 -30 -30Z", "#2a1b14") + shape("M250 346q50 30 100 0q-8 28 -30 32q4 46 -20 46t-20 -46q-22 -4 -30 -32Z", "#7a2f2a") + shape("M284 372q16 8 32 0q4 50 -16 50t-16 -50Z", "#ef8a8a");
  const headband = shape("M186 196q114 -56 228 0l-4 34q-110 -50 -220 0Z", "#f25f4c") + line("M200 206q100 -40 200 0", "#fff", 5);
  const chest = shape("M170 710q-14 -270 130 -310q144 40 130 310Z", "#5d5d6a") + shape("M236 710q-12 -210 64 -240q76 30 64 240Z", "#fff") + shape("M196 440q104 60 208 0l8 30q-112 64 -224 0Z", "#3f6fb3") + box(236, 500, 128, 92, "#fff", 6) + words("214", 300, 520, "#23304a", 2);
  return {
    defs: backdropShade([0, "#dcebf5"], [1, "#e8f3dc"]),
    body: backdrop() + band("#6fa05c", 430) + bunting([0, 0], [600, 0], 40, 11, ["#f25f4c", "#fff", "#f2c14e", "#3f6fb3"]) + rowOfHeads([[30, 380], [120, 350], [500, 350], [580, 384]], "#8fb58c") + chest + ears + head + face + headband,
  };
}

function waterStation() {
  const cup = (x: number, y: number, size: number) => put(x, y, shape("M-24 -56H24L16 0H-16Z", "#e9f6fc") + ellipse(0, -56, 24, 7, "#8fc9e4") + shape("M-22 -40H22L20 -24H-20Z", "#3f6fb3"), size);
  const table = shape("M-240 420H840V470H-240Z", "#fffdf8") + shape("M-240 470H840V640H-240Z", "#3f6fb3");
  const cups = repeat(13, (i) => cup(-210 + i * 86, 420, 1.1)) + repeat(12, (i) => cup(-168 + i * 86, 444, 1.25));
  const helpers = person({ x: 60, y: 520, size: 1.75, coat: "#f2c14e", skin: SKINS[2], hair: HAIRS[1], right: [66, -110], mood: "laugh" }) + person({ x: 480, y: 520, size: 1.75, coat: "#f2c14e", skin: SKINS[0], hair: HAIRS[3], hairstyle: "bun", left: [-60, -120] }) + person({ x: 690, y: 516, size: 1.7, coat: "#f2c14e", skin: SKINS[1], hair: HAIRS[1] }) + person({ x: -120, y: 516, size: 1.7, coat: "#f2c14e", skin: SKINS[3], hair: HAIRS[4], hairstyle: "long" });
  return {
    defs: backdropShade([0, "#ffd9a0"], [1, "#fff0d6"]) + glow("sun", "#fff8dc"),
    body: backdrop() + circle(300, 200, 260, "url(#sun)") + circle(300, 220, 60, "#fffbe8") + band("#9fc3cf", 330) + crane(-150, 334, 0.9, "#c99a78") + crane(740, 334, 0.8, "#c99a78") + helpers + cup(178, 330, 1.2) + cup(378, 312, 1.2) + table + cups + band("#9aa5ac", 640),
  };
}

function lastBend() {
  const water = shape("M0 330H600V470H0Z", "#c9707a") + line("M40 360h90M200 380h140M420 356h110M90 410h120M360 420h150", "#ffcf9e", 5, 'opacity="0.6"');
  const field: Runner[] = [{ x: 150, y: 500, size: 0.9, vest: "#5b4a6a", skin: "#6a4038", hair: "#2a1a22", bib: "12" }, { x: 330, y: 590, size: 1.5, vest: "#f2c14e", skin: SKINS[2], hair: HAIRS[1], bib: "47" }, { x: 500, y: 510, size: 0.95, vest: "#7a4058", skin: "#6a4038", hair: "#2a1a22", bib: "30" }];
  return {
    defs: backdropShade([0, "#e88a6a"], [0.7, "#ffcf9e"], [1, "#ffe3c2"]) + glow("sun", "#fff3d1"),
    body: backdrop() + circle(410, 250, 220, "url(#sun)") + circle(410, 260, 66, "#fff6dc") + crane(110, 334, 1.2, "#5a3a4a") + crane(520, 334, 0.7, "#8a5058") + water + shape("M0 470L600 440V700H0Z", "#4a3a4a") + line("M0 470L600 440", "#8a6a70", 10) + field.map(runner).join(""),
  };
}

function iceCream() {
  const hand = shape("M220 710q-20 -130 20 -200l120 0q40 70 20 200Z", SKINS[1]) + line("M238 540h120M236 580h126M240 618h118", "#a96f4a", 5) + line("M350 540q36 16 30 60", SKINS[1], 34);
  const cone = shape("M200 330H400L306 600Z", "#e2a45c") + line("M236 336L330 530M284 336L352 470M364 336L270 530M316 336L248 470", "#c4843c", 6);
  const scoops = circle(238, 280, 78, "#f7dfe3") + circle(362, 280, 78, "#fff1c9") + circle(300, 180, 84, "#c9e8d8") + shape("M164 300q20 40 48 24q26 34 58 10q30 26 60 0q34 22 58 -8q34 16 48 -26Z", "#f7dfe3") + circle(300, 84, 18, "#e85d4a") + line("M300 68q6 -26 26 -34", "#5a7a4a", 5);
  const sprinkles = [[270, 150, 30], [320, 160, -20], [296, 200, 60], [340, 200, 10], [256, 200, -40], [220, 270, 30], [380, 280, -30], [350, 250, 40]].map(([x = 0, y = 0, turn = 0], i) => put(x, y, box(-8, -3, 16, 6, pick(["#e85d4a", "#3f6fb3", "#f2c14e"], i % 3), 3), 1, turn)).join("");
  return {
    defs: backdropShade([0, "#a9d8ec"], [1, "#e3f2ee"]),
    body: backdrop() + band("#4fa39a", 440) + line("M40 470h110M420 480h140M20 540h90M460 560h120", "#fff", 5, 'opacity="0.5"') + crane(70, 444, 0.8, "#7fa3ae") + crane(520, 444, 0.6, "#7fa3ae") + cone + scoops + sprinkles + hand,
  };
}

export const RACE: Drawings = { 401: startLine, 402: cheering, 403: throughThePuddle, 404: medals, 405: theDog, 406: waterStation, 407: lastBend, 408: iceCream };
