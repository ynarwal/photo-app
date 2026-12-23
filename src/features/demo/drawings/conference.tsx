import { backdrop, backdropShade, band, blurredLights, box, circle, ellipse, glow, leaf, line, pick, put, repeat, seeded, shade, shadowOnGround, shape, short, words, type Drawings } from "./brush";
import { HAIRS, SKINS, person, rowOfHeads } from "./people";

const FRONT_ROW: [number, number][] = [[-170, 520], [-20, 540], [130, 516], [300, 536], [470, 516], [620, 540], [770, 520]];

function rowTwo() {
  const slide = box(-60, 40, 480, 280, "#f2f5ff", 6) + words("HI!", 60, 76, "#2f5fb3", 2) + circle(320, 170, 74, "#ffc94d") + shape("M320 170V96a74 74 0 0 1 70 98Z", "#e85d4a") + line("M-26 170h170M-26 206h210M-26 242h140", "#9fb4d8", 12);
  const speaker = person({ x: 530, y: 456, size: 1.45, coat: "#7fb2ff", skin: SKINS[2], hair: HAIRS[1], hairstyle: "bun", left: [-60, -138], right: [40, -90], mood: "laugh" });
  return {
    defs: backdropShade([0, "#0c1730"], [1, "#24365e"]) + shade("beam", "down", [0, "#dfeaff", 0.55], [1, "#dfeaff", 0]) + glow("stage", "#7fb2ff", 0.5),
    body: backdrop() + ellipse(300, 440, 560, 200, "url(#stage)") + shape("M500 -20L400 470H660Z", "url(#beam)") + slide + band("#1a2747", 456) + band("#33477a", 456, 466) + speaker + rowOfHeads(FRONT_ROW, "#0a1122"),
  };
}

function latte() {
  const heart = shape("M300 396c-96 -62 -104 -152 -44 -160q34 0 44 38q10 -38 44 -38c60 8 52 98 -44 160Z", "#fff1dc") + line("M300 356c-52 -34 -56 -84 -26 -88q18 0 26 24q8 -24 26 -24c30 4 26 54 -26 88Z", "#d9a878", 8);
  const badge = put(596, 440, line("M-20 -190Q40 -120 0 -70", "#2f5fb3", 16) + box(-70, -70, 140, 180, "#fff", 10) + box(-70, -70, 140, 48, "#2f5fb3", 10) + words("JUNE", 0, -8, "#23304a", 1.2) + line("M-40 50h80M-28 74h56", "#b4b4b4", 8), 1, 12);
  return {
    defs: backdropShade([0, "#c9a27c"], [1, "#b08660"]),
    body: backdrop() + line(repeat(7, (i) => `M-100 ${40 + i * 92}H700`), "#8a6444", 5, 'opacity="0.35"') + shadowOnGround(310, 330, 220, 214, 0.25) + circle(300, 310, 214, "#fffdf8") + circle(300, 310, 206, "#f0ebe2") + line("M440 210L520 130", "#fffdf8", 40) + circle(300, 310, 158, "#fffdf8") + circle(300, 310, 140, "#a86f42") + heart + badge + put(20, 500, box(-90, -24, 180, 44, "#e2b07a", 22) + line("M-60 -4h20M-20 -6h20M24 -4h20", "#8a5429", 9), 1, -28),
  };
}

function badgesAtTheDesk() {
  const names = ["SAM", "RUTH", "DAN", "GRETA", "TOM", "ANN"];
  const colors = ["#2b4c8c", "#d9a441", "#2b4c8c", "#5a8f7a", "#d9a441", "#2b4c8c"];
  const badge = (i: number) => {
    const [x, y] = [70 + (i % 3) * 230, 190 + Math.floor(i / 3) * 250];
    return put(x, y, line("M-24 -92Q-50 -150 0 -164T24 -92", pick(colors, i), 13) + ellipse(6, 94, 80, 10, "#000", 'opacity="0.16"') + box(-84, -92, 168, 182, "#fff", 12) + shape("M-84 -80a12 12 0 0 1 12 -12H72a12 12 0 0 1 12 12v34H-84Z", pick(colors, i)) + words(pick(names, i), 0, -16, "#23304a", pick(names, i).length > 4 ? 1.15 : 1.35) + line("M-50 50h100M-34 70h68", "#c9ccd4", 8), 1, pick([-5, 3, -2, 4, -4, 5], i));
  };
  return { defs: backdropShade([0, "#e4e9f2"], [1, "#c9d3e4"]), body: backdrop() + repeat(6, badge) };
}

function theFirstQuestion() {
  const random = seeded(504);
  const rows = repeat(3, (row) => repeat(9 - row, (i) => {
    const x = -200 + row * 60 + i * (128 + row * 10);
    return person({ x, y: 420 + row * 110, size: 1.15 + row * 0.25, coat: pick(["#54628f", "#7a8ab8", "#3f4f78", "#8a7a9a"], Math.floor(random() * 4)), skin: SKINS[Math.floor(random() * 5)], hair: HAIRS[Math.floor(random() * 5)], hairstyle: random() < 0.4 ? "long" : "short", legs: null });
  }));
  const asker = person({ x: 300, y: 500, size: 1.75, coat: "#ffba00", skin: SKINS[1], hair: HAIRS[1], legs: null, right: [44, -236], mood: "laugh" });
  return {
    defs: backdropShade([0, "#c7d3ea"], [1, "#8f9fc8"]),
    body: backdrop() + repeat(6, (i) => box(-210 + i * 190, 0, 120, 230, "#e9effa", 4)) + rows + asker + shape("M-240 620H840V710H-240Z", "#3f4f78") + repeat(9, (i) => box(-226 + i * 122, 570, 104, 60, "#4a5a86", 14)),
  };
}

function thePanel() {
  const bars = [60, 96, 82, 140, 176].map((height, i) => box(150 + i * 62, 250 - height, 40, height, i === 4 ? "#ffc94d" : "#66d1c4", 4)).join("");
  const seat = (x: number, coat: string, skin: string, hair: string, hairstyle: "short" | "long" | "bun", hand: [number, number]) => box(x - 52, 354, 104, 82, "#e58a5a", 18) + person({ x, y: 456, size: 1.15, coat, skin, hair, hairstyle, right: hand }) + line(`M${x - 34} 436v26M${x + 34} 436v26`, "#c9c9cc", 6);
  return {
    defs: backdropShade([0, "#0d1c26"], [1, "#1f4a52"]) + glow("stage", "#66d1c4", 0.45),
    body: backdrop() + ellipse(300, 420, 520, 190, "url(#stage)") + box(110, 40, 380, 230, "#f5fbfa", 6) + bars + line("M140 252h330", "#9ab8b4", 5) + band("#16343c", 460) + band("#2f6a70", 460, 470) + seat(120, "#c9675a", SKINS[3], HAIRS[4], "long", [44, -100]) + seat(300, "#f2f5ff", SKINS[2], HAIRS[1], "short", [16, -142]) + seat(480, "#e0b04a", SKINS[0], HAIRS[3], "bun", [44, -96]) + line("M318 288l-6 -16", "#33343c", 13) + rowOfHeads(FRONT_ROW, "#081418"),
  };
}

function stickyNotes() {
  const random = seeded(506);
  const colors = ["#f7b23d", "#f7b23d", "#f7b23d", "#8fc4f2", "#f49ac1", "#b8dd8a"];
  const notes = repeat(24, (i) => {
    const color = pick(colors, Math.floor(random() * colors.length));
    const note = box(-46, -46, 92, 92, color) + shape("M46 24v22H24Z", "#000", 'opacity="0.14"') + line(`M-30 -20h${short(34 + random() * 26)}M-30 0h${short(26 + random() * 34)}M-30 20h${short(20 + random() * 24)}`, "#3a3a3a", 5, 'opacity="0.65"');
    return put(-50 + (i % 6) * 126, 86 + Math.floor(i / 6) * 118 + random() * 10, note, 1, (random() - 0.5) * 14);
  });
  const hand = line("M520 620Q470 560 420 510", SKINS[1], 54) + line("M420 510L384 480M404 526l-36 -14", SKINS[1], 20) + line("M640 710L520 620", "#5b8def", 76);
  return { defs: backdropShade([0, "#fdfaf0"], [1, "#efe8d6"]), body: backdrop() + line("M-100 530H700", "#d9d0ba", 10) + notes + hand };
}

function coffeeBreak() {
  const cup = (x: number, y: number) => put(x, y, shape("M-16 -40H16L11 0H-11Z", "#fffdf8") + box(-15, -28, 30, 16, "#d98a5a") + box(-18, -46, 36, 9, "#6a4a3a", 3));
  const table = shadowOnGround(300, 600, 170, 14, 0.4) + box(288, 420, 24, 176, "#5a4038") + ellipse(300, 416, 200, 30, "#e8d2b0") + ellipse(300, 410, 200, 30, "#fbe9cd");
  const people = person({ x: 60, y: 600, size: 1.7, coat: "#5b8def", skin: SKINS[1], hair: HAIRS[1], right: [58, -132], mood: "laugh" }) + person({ x: 540, y: 600, size: 1.7, coat: "#7a5a9a", skin: SKINS[0], hair: HAIRS[2], hairstyle: "long", left: [-58, -134], mood: "laugh" }) + person({ x: 210, y: 560, size: 1.6, coat: "#e0a458", skin: SKINS[3], hair: HAIRS[4], hairstyle: "bun" }) + person({ x: 390, y: 560, size: 1.6, coat: "#5aa9a3", skin: SKINS[2], hair: HAIRS[1], mood: "laugh" }) + person({ x: -130, y: 570, size: 1.5, coat: "#8a4a58", skin: SKINS[0], hair: HAIRS[3] }) + person({ x: 730, y: 570, size: 1.5, coat: "#4f6a4a", skin: SKINS[2], hair: HAIRS[1], hairstyle: "long" });
  return {
    defs: backdropShade([0, "#3a2432"], [1, "#a8654a"]),
    body: backdrop() + blurredLights(507, 34, ["#ffb27a", "#f7e6c8", "#ffd27a"], [0, 340], [12, 34]) + band("#6a3f38", 540) + people + table + cup(160, 384) + cup(444, 380) + cup(270, 412) + cup(340, 416) + ellipse(212, 412, 40, 9, "#fff") + circle(200, 402, 11, "#c98a4b") + circle(222, 402, 11, "#d99b59"),
  };
}

function workshopDesk() {
  const towers = [[-90, 170, 90], [20, 90, 100], [140, 200, 80], [250, 130, 90], [370, 60, 110], [500, 180, 90], [610, 120, 90]].map(([x = 0, top = 0, width = 0]) => box(x, top, width, 400, "#8fa6b8") + repeat(8, (i) => box(x + 14 + (i % 2) * (width / 2 - 6), top + 20 + Math.floor(i / 2) * 56, width / 4, 30, "#dfe9f2"))).join("");
  const laptop = shape("M160 300h280a14 14 0 0 1 14 14v186H146V314a14 14 0 0 1 14 -14Z", "#4a5a68") + box(162, 318, 276, 168, "#f5fbff", 3) + line("M190 350h110M190 380h160M190 410h90M190 440h130", "#7fb2ff", 11) + circle(382, 400, 34, "#f2a03d") + shape("M104 500H496l30 34H74Z", "#c9d3dc") + box(258, 506, 84, 10, "#9aa8b4", 4);
  return {
    defs: backdropShade([0, "#cfe3f2"], [1, "#eef4f8"]),
    body: backdrop() + towers + line("M160 -100V440M440 -100V440M-100 200H700", "#fff", 14) + band("#b98a5a", 440) + band("#cc9c6a", 440, 452) + laptop + put(566, 520, shape("M-34 -70H34L24 10H-24Z", "#e8604c") + leaf(0, -66, 90, -110, "#5f8a66") + leaf(0, -66, 90, -60, "#7ea57c") + leaf(0, -66, 70, -90, "#6f9a72")) + put(30, 540, shape("M-34 -60H34V0q0 20 -20 20h-28q-20 0 -20 -20Z", "#fff") + line("M34 -44q30 0 26 26t-28 20", "#fff", 10)),
  };
}

export const CONFERENCE: Drawings = { 501: rowTwo, 502: latte, 503: badgesAtTheDesk, 504: theFirstQuestion, 505: thePanel, 506: stickyNotes, 507: coffeeBreak, 508: workshopDesk };
