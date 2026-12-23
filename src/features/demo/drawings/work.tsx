import { backdrop, backdropShade, band, blurredLights, box, bunting, circle, confetti, ellipse, glow, leaf, line, pick, put, repeat, shade, shadowOnGround, shape, sparkle, words, type Drawings } from "./brush";
import { HAIRS, SKINS, partyHat, person, plate, rowOfHeads } from "./people";

const FRONT: [number, number][] = [[-190, 530], [-60, 548], [80, 526], [520, 530], [660, 548], [790, 528]];

function balloon(x: number, y: number, color: string): string {
  return line(`M${x} ${y + 60}Q${x - 12} ${y + 130} ${x + 4} ${y + 190}`, "#fff", 3, 'opacity="0.7"') + ellipse(x, y, 46, 58, color) + ellipse(x - 17, y - 22, 8, 15, "#fff", 'opacity="0.45"');
}

function theSpeech() {
  const boss = person({ x: 300, y: 560, size: 2, coat: "#1f6b4a", skin: SKINS[0], hair: HAIRS[3], hairstyle: "bun", left: [-16, -132], right: [60, -168], mood: "laugh" });
  const glass = put(422, 214, shape("M-13 -44h26q2 34 -13 40q-15 -6 -13 -40Z", "#fff3c9") + line("M0 -4V26M-12 28H12", "#fff", 4));
  const banner = box(20, 20, 560, 96, "#fffdf8", 8) + words("GOOD YEAR!", 300, 46, "#1f6b4a", 1.9);
  return {
    defs: backdropShade([0, "#f3e3c3"], [1, "#e4c48f"]),
    body: backdrop() + banner + balloon(-150, 170, "#1f6b4a") + balloon(-60, 110, "#e0a63a") + balloon(660, 110, "#e0a63a") + balloon(750, 180, "#1f6b4a") + confetti(301, 60, [-240, 840], [-10, 460]) + band("#c99a5f", 540) + boss + line("M268 296l-8 -34", "#33343c", 16) + circle(258, 254, 14, "#5a5b66") + glass + rowOfHeads(FRONT, "#5a4632"),
  };
}

function theBuffet() {
  const pizza = (x: number, y: number) => put(x, y, box(-88, -52, 176, 104, "#e8d2ac", 5) + ellipse(0, 0, 76, 42, "#d98a3d") + ellipse(0, -2, 66, 35, "#f6c85a") + line("M-66 -2H66M-46 -26L46 22M46 -26L-46 22", "#d98a3d", 3) + [[-34, -12], [22, -18], [36, 8], [-10, 14], [-44, 8]].map(([dx = 0, dy = 0]) => ellipse(dx, dy, 9, 6, "#c23b2f")).join(""));
  const punch = shape("M372 330H532Q528 420 452 424Q376 420 372 330Z", "#fff", 'opacity="0.55"') + shape("M377 356H527Q518 416 452 418Q386 416 377 356Z", "#e2725b") + ellipse(452, 356, 75, 12, "#f0937e") + circle(430, 352, 14, "#f6c344") + circle(476, 358, 13, "#f6c344") + line("M498 350L540 280", "#c9c9cc", 8);
  const colleagues = person({ x: 60, y: 480, size: 1.55, coat: "#5f7fb0", skin: SKINS[2], hair: HAIRS[1], right: [50, -108], mood: "laugh" }) + person({ x: 290, y: 474, size: 1.5, coat: "#e0a458", skin: SKINS[0], hair: HAIRS[2], hairstyle: "long" }) + person({ x: 620, y: 480, size: 1.55, coat: "#8a4a58", skin: SKINS[1], hair: HAIRS[1], left: [-46, -116] }) + person({ x: -120, y: 480, size: 1.5, coat: "#4f7f6a", skin: SKINS[3], hair: HAIRS[4] });
  return {
    defs: backdropShade([0, "#d6e8f2"], [1, "#eff6fa"]),
    body: backdrop() + bunting([-240, 40], [300, 30], 40, 12, ["#f6c344", "#fff", "#8fb57c", "#5f7fb0"]) + bunting([300, 30], [840, 40], 40, 12, ["#e2725b", "#fff", "#f6c344", "#8fb57c"]) + colleagues + shape("M-240 420H840V710H-240Z", "#fffdf8") + shape("M-240 420H840V440H-240Z", "#e4e9ec") + pizza(-90, 480) + pizza(110, 500) + punch + pizza(640, 490) + repeat(4, (i) => put(290 + i * 34, 500 + (i % 2) * 22, shape("M-13 -30H13L9 0H-9Z", "#5f7fb0"))) + plate(300, 560, 50),
  };
}

function meetingRoomTwo() {
  const colors = ["#e2725b", "#f4c95d", "#fff", "#5aa9a3", "#e88aa0"];
  const inside = `<g clip-path="url(#door)">` + band("#fff6e2", -100) + repeat(16, (i) => ellipse(150 + ((i * 97) % 320), 560 - Math.floor(i / 4) * 116 + ((i * 53) % 50), 52, 62, pick(colors, i % 5)) + ellipse(134 + ((i * 97) % 320), 536 - Math.floor(i / 4) * 116 + ((i * 53) % 50), 9, 16, "#fff", 'opacity="0.5"')) + line("M130 -20Q200 120 300 0T470 20", "#e88aa0", 10) + line("M130 30Q220 170 320 50T470 90", "#5aa9a3", 10) + `</g>`;
  const frame = `<rect x="122" y="-40" width="356" height="690" rx="8" fill="none" stroke="#5a6b66" stroke-width="26"/>` + line("M452 330V410", "#c9c9cc", 14);
  return {
    defs: backdropShade([0, "#dcebe6"], [1, "#c2d8d0"]) + `<clipPath id="door"><rect x="124" y="-38" width="352" height="686"/></clipPath>`,
    body: backdrop() + band("#8a9a94", 650) + inside + shape("M124 -38H250L124 300Z", "#fff", 'opacity="0.35"') + frame + box(512, 200, 72, 84, "#5a6b66", 8) + words("2", 548, 218, "#fff", 2.2),
  };
}

function financeCanDance() {
  const tie = (x: number, y: number, size: number, color: string) => put(x, y, line("M-27 -2Q0 -12 27 -2", color, 9) + shape("M24 -4l26 40l-14 8l-20 -40Z", color), size);
  const dancers = person({ x: 90, y: 560, size: 1.8, coat: "#8ed3cc", skin: SKINS[1], hair: HAIRS[1], left: [-58, -176], right: [54, -150], mood: "laugh", lean: -8 }) + person({ x: 520, y: 560, size: 1.8, coat: "#e0a458", skin: SKINS[3], hair: HAIRS[4], hairstyle: "long", left: [-54, -152], right: [58, -178], mood: "laugh", lean: 8 }) + person({ x: 300, y: 580, size: 2.05, coat: "#fff", skin: SKINS[0], hair: HAIRS[0], left: [-62, -160], right: [62, -186], mood: "laugh" });
  return {
    defs: backdropShade([0, "#12201b"], [1, "#2f5a4c"]) + shade("beam", "down", [0, "#ffe08a", 0.55], [1, "#ffe08a", 0]),
    body: backdrop() + shape("M80 -20L-160 600H260Z", "url(#beam)") + shape("M520 -20L340 600H760Z", "url(#beam)") + blurredLights(304, 40, ["#ffe08a", "#8ed3cc", "#ff9ecf"], [0, 330], [8, 28]) + band("#1c3a30", 540) + ellipse(300, 580, 340, 34, "#8ed3cc", 'opacity="0.25"') + person({ x: -140, y: 560, size: 1.5, coat: "#4f6a8a", skin: SKINS[2], hair: HAIRS[1], left: [-50, -170], mood: "laugh" }) + person({ x: 740, y: 560, size: 1.5, coat: "#8a4a58", skin: SKINS[0], hair: HAIRS[3], hairstyle: "bun", right: [50, -170], mood: "laugh" }) + dancers + tie(300, 226, 2.05, "#c23b4c") + tie(60, 262, 1.7, "#5b6fc4"),
  };
}

function roofTerrace() {
  const skyline = [[-100, 260, 90], [0, 200, 70], [80, 300, 110], [200, 160, 80], [290, 270, 90], [390, 210, 76], [476, 290, 100], [590, 180, 110]].map(([x = 0, top = 0, width = 0]) => box(x, top, width, 400, "#5a4a68") + repeat(8, (i) => ((i * 7 + x) % 3 ? box(x + 14 + (i % 2) * (width / 2 - 4), top + 22 + Math.floor(i / 2) * 46, width / 5, 22, "#ffd99a") : ""))).join("");
  return {
    defs: backdropShade([0, "#6a5a8a"], [0.5, "#e88a7a"], [1, "#ffd3a0"]) + glow("sun", "#fff0c4"),
    body: backdrop() + circle(330, 300, 200, "url(#sun)") + circle(330, 310, 52, "#fff4d6") + skyline + person({ x: 220, y: 640, size: 1.7, coat: "#2f5a6a", skin: SKINS[2], hair: HAIRS[1], legs: null, right: [40, -140] }) + person({ x: 390, y: 640, size: 1.7, coat: "#c9675a", skin: SKINS[0], hair: HAIRS[2], hairstyle: "long", legs: null, left: [-40, -140], mood: "laugh" }) + shape("M286 380h20l-4 34h-12ZM304 380h20l-4 34h-12Z", "#ffc94d") + line("M-100 500H700M-100 560H700", "#2a3550", 12) + line(repeat(9, (i) => `M${-80 + i * 100} 500V620`), "#2a3550", 9),
  };
}

function deskPlant() {
  const fronds = repeat(13, (i) => leaf(300, 420, 190 + (i % 3) * 44, 188 + i * 13.6, i % 2 ? "#5f8a4f" : "#7ea55f"));
  const tinsel = line("M150 300Q240 370 300 300T450 280M180 210Q260 290 340 210T440 190", "#d7b23c", 11, 'stroke-dasharray="1 17"') + line("M150 300Q240 370 300 300T450 280M180 210Q260 290 340 210T440 190", "#fff3c4", 4);
  return {
    defs: backdropShade([0, "#eef3df"], [1, "#d8e2c0"]),
    body: backdrop() + box(40, 40, 520, 300, "#dfe8ee", 10) + box(60, 60, 480, 260, "#a9cbe0", 6) + band("#c9a27c", 560) + shadowOnGround(300, 640, 150, 16) + fronds + tinsel + shape("M200 420H400L374 640H226Z", "#e2725b") + box(188, 404, 224, 40, "#f0937e", 6) + circle(262, 520, 8, "#2a1b14") + circle(338, 520, 8, "#2a1b14") + line("M276 546q24 22 48 0", "#2a1b14", 6) + partyHat(300, 200, 2.4, "#5b6fc4", 6) + sparkle(120, 120, 24) + sparkle(480, 420, 20, "#d7b23c"),
  };
}

function karaoke() {
  const singer = person({ x: 300, y: 640, size: 2.5, coat: "#e58fb1", skin: SKINS[1], hair: HAIRS[1], hairstyle: "long", left: [-14, -138], right: [56, -204], mood: "laugh" });
  return {
    defs: backdropShade([0, "#1b1a33"], [1, "#6a3560"]) + shade("beam", "down", [0, "#f6b36b", 0.7], [1, "#f6b36b", 0.05]),
    body: backdrop() + blurredLights(307, 44, ["#f6b36b", "#e58fb1", "#8fd3f4"], [-90, 420], [10, 30]) + shape("M260 -110h80L560 640H40Z", "url(#beam)") + band("#2a1838", 620) + ellipse(300, 640, 230, 30, "#ffd99a", 'opacity="0.45"') + singer + line("M266 292l-14 -34", "#23242c", 20) + circle(248, 246, 19, "#8a8c98") + put(110, 190, circle(0, 40, 17, "#fff") + circle(60, 26, 17, "#fff") + line("M16 38V-30L76 -44V24", "#fff", 8), 1, -8) + put(476, 110, circle(0, 40, 15, "#ffd99a") + line("M14 38V-30q26 6 22 32", "#ffd99a", 8)) + rowOfHeads([[70, 600], [180, 622], [430, 622], [540, 598]], "#120f22"),
  };
}

function fourMinuteCake() {
  const cupcake = (x: number, y: number, icing: string, isEaten = false) => put(x, y, shape("M-40 0H40L30 52H-30Z", "#d9a86a") + line("M-22 6l4 42M0 6v42M22 6l-4 42", "#b8843f", 4) + (isEaten ? ellipse(0, 0, 40, 9, "#8a5a3a") : shape("M-46 2q-8 -34 24 -36q0 -30 24 -34q22 6 22 34q34 2 24 36Z", icing) + circle(0, -72, 9, "#e8604c")));
  const colors = ["#ffd9e0", "#fff1c9", "#c9e8d8", "#cfe0f8"];
  const row = (y: number, from: number, count: number, eaten: number[]) => repeat(count, (i) => cupcake(from + i * 116, y, pick(colors, (i + eaten.length) % 4), eaten.includes(i)));
  const reach = line("M840 560Q700 520 594 470", "#4f6a8a", 64) + line("M600 474L548 452", SKINS[2], 40) + line("M548 452l-26 -14M552 466l-32 2", SKINS[2], 15);
  const other = line("M-240 380Q-110 400 -30 410", "#c9675a", 62) + line("M-36 410L10 412", SKINS[3], 38) + line("M10 412l28 -10M8 422l30 8", SKINS[3], 14);
  return {
    defs: backdropShade([0, "#24403c"], [1, "#4a7a6c"]) + glow("lamp", "#ffcf7a", 0.6),
    body: backdrop() + ellipse(300, 200, 460, 300, "url(#lamp)") + box(-10, 60, 620, 84, "#fff8ea", 8) + words("CAKE!", 300, 82, "#e2725b", 1.9) + band("#8a5a3a", 330) + band("#a06c48", 330, 344) + ellipse(300, 510, 400, 74, "#e9d8b4") + row(380, 70, 5, [0, 3]) + row(490, 12, 6, [1, 4]) + reach + other,
  };
}

export const WORK: Drawings = { 301: theSpeech, 302: theBuffet, 303: meetingRoomTwo, 304: financeCanDance, 305: roofTerrace, 306: deskPlant, 307: karaoke, 308: fourMinuteCake };
