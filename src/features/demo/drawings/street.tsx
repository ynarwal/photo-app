import { backdrop, backdropShade, band, blurredLights, box, bunting, circle, ellipse, glow, line, pick, put, repeat, shadowOnGround, shape, short, stringOfLights, words, type Drawings } from "./brush";
import { HAIRS, SKINS, person, plate } from "./people";

const FLAGS = ["#e2574c", "#fff", "#3f8f8a", "#f2c14e"];

function terrace(x: number, wall: string, door: string, night = false): string {
  const pane = night ? "#ffd99a" : "#dcecf4";
  const window = (left: number, top: number) => box(x + left - 6, top - 6, 72, 92, "#fff", 3) + box(x + left, top, 60, 80, pane, 2) + line(`M${x + left + 30} ${top}v80M${x + left} ${top + 40}h60`, "#fff", 5);
  const roof = shape(`M${x - 6} 130L${x + 20} 50H${x + 184}L${x + 210} 130Z`, night ? "#3a3448" : "#8a5a4a") + box(x + 140, 14, 34, 60, night ? "#4a4058" : "#a86a52");
  return roof + box(x, 128, 204, 332, wall) + window(26, 170) + window(116, 170) + window(26, 320) + box(x + 118, 310, 60, 150, door, 4) + circle(x + 168, 390, 4, "#f2c14e") + box(x + 110, 456, 76, 12, "#d9d0c4");
}

function fourLadders() {
  const ladder = (x: number, top: number, turn: number) => put(x, 520, line(`M-17 0V${top}M17 0V${top}`, "#c98a4b", 9) + line(repeat(Math.floor(-top / 34), (i) => `M-17 ${-20 - i * 34}H17`), "#c98a4b", 6), 1, turn);
  return {
    defs: backdropShade([0, "#a9d8f0"], [1, "#e6f4fa"]),
    body: backdrop() + [[-250, "#d98a6a", "#2f5a6a"], [-46, "#f0d9a8", "#c23b4c"], [158, "#c9785a", "#3f6b55"], [362, "#e9c9b0", "#33507a"], [566, "#d98a6a", "#8a3f5a"], [770, "#f0d9a8", "#3f6b55"]].map(([x, wall, door]) => terrace(Number(x), String(wall), String(door))).join("") + band("#c9c0b4", 466) + band("#9a9a9c", 510) + ladder(30, -290, 5) + ladder(300, -320, -3) + ladder(560, -290, 4) + ladder(-170, -270, -4) + bunting([-240, 200], [60, 226], 34, 8, FLAGS) + bunting([60, 226], [292, 196], 34, 6, FLAGS) + bunting([292, 196], [580, 226], 34, 8, FLAGS) + bunting([580, 226], [840, 200], 34, 7, FLAGS) + person({ x: 46, y: 390, size: 0.95, coat: "#5b6fc4", skin: SKINS[2], hair: HAIRS[1], right: [30, -190], mood: "behind" }) + person({ x: 292, y: 372, size: 0.95, coat: "#e2574c", hair: HAIRS[2], hairstyle: "long", left: [-26, -192], mood: "behind" }) + person({ x: 420, y: 560, size: 1.25, coat: "#f2c14e", skin: SKINS[1], hair: HAIRS[3], left: [-46, -176], right: [48, -172], mood: "laugh" }) + person({ x: 180, y: 570, size: 1.25, coat: "#3f8f8a", skin: SKINS[0], hair: HAIRS[0], hairstyle: "bun", right: [44, -180] }),
  };
}

function theLongTable() {
  const cloth = shape("M236 250H364L560 710H40Z", "#fffdf8") + shape("M282 250H318L352 710H248Z", "#e2574c", 'opacity="0.85"');
  const seats: [number, number, number, string, string, string, "short" | "long" | "bun"][] = [[190, 372, 0.8, "#5b6fc4", SKINS[1], HAIRS[1], "short"], [412, 372, 0.8, "#e88aa0", SKINS[0], HAIRS[2], "long"], [140, 480, 1.1, "#f2c14e", SKINS[2], HAIRS[1], "bun"], [464, 480, 1.1, "#3f8f8a", SKINS[3], HAIRS[3], "short"], [70, 640, 1.5, "#c9675a", SKINS[0], HAIRS[4], "long"], [534, 640, 1.5, "#7a5a9a", SKINS[1], HAIRS[1], "short"]];
  const dishes = plate(262, 300, 22, "#7ea55f") + plate(338, 306, 22, "#e2a45c") + plate(248, 380, 34, "#e2a45c") + plate(354, 390, 34, "#c23b2f") + plate(216, 494, 48, "#7ea55f") + plate(390, 504, 48, "#f6c85a") + plate(300, 616, 72, "#e2a45c") + repeat(5, (i) => circle(262 + i * 19, 606 - (i % 2) * 9, 13, "#c98a4b")) + put(300, 452, shape("M-18 -50H18L14 0H-14Z", "#8fc9e4") + circle(-10, -62, 13, "#f2c14e") + circle(10, -66, 13, "#e88aa0") + circle(0, -80, 12, "#fff"));
  return {
    defs: backdropShade([0, "#bfe0f2"], [1, "#fbeecb"]),
    body: backdrop() + shape("M-10 -20L190 130V340L-10 560Z", "#d98a6a") + shape("M610 -20L410 130V340L610 560Z", "#c9785a") + shape("M190 250H410L610 560V710H-10V560Z", "#a8a4a0") + repeat(3, (i) => box(26 + i * 58, 130 + i * 34, 34 - i * 5, 74 - i * 14, "#fff4e2", 2) + box(536 - i * 54, 130 + i * 34, 34 - i * 5, 74 - i * 14, "#fff4e2", 2)) + bunting([-10, 10], [610, 10], 40, 10, FLAGS) + bunting([90, 96], [510, 96], 26, 9, FLAGS) + seats.map(([x, y, size, coat, skin, hair, hairstyle]) => person({ x, y, size, coat, skin, hair, hairstyle, legs: null, mood: "laugh" })).join("") + cloth + dishes,
  };
}

function bigPot() {
  const rice = repeat(46, (i) => ellipse(300 + Math.cos(i * 2.4) * (24 + i * 3.6), 300 + Math.sin(i * 2.4) * (4 + i * 0.86), 13, 6, pick(["#f08a3c", "#f7a955", "#e2701f"], i % 3), `transform="rotate(${(i * 47) % 180} ${short(300 + Math.cos(i * 2.4) * (24 + i * 3.6))} ${short(300 + Math.sin(i * 2.4) * (4 + i * 0.86))})"`));
  const pot = shape("M88 300H512V470Q506 556 410 562H190Q94 556 88 470Z", "#4a5560") + line("M88 372H40M512 372h48", "#33404a", 26) + ellipse(300, 300, 212, 56, "#33404a") + ellipse(300, 302, 194, 46, "#d9631e") + rice + repeat(5, (i) => ellipse(190 + i * 54, 292 + (i % 2) * 22, 15, 7, "#5f9a4a"));
  const ladle = line("M400 292L520 90", "#c9c9cc", 15) + ellipse(394, 300, 44, 18, "#e2e2e4") + ellipse(394, 296, 34, 12, "#f08a3c");
  return {
    defs: backdropShade([0, "#5a3a22"], [1, "#a8743f"]) + glow("lamp", "#ffdf9e", 0.55),
    body: backdrop() + ellipse(300, 220, 480, 280, "url(#lamp)") + line("M230 240q-34 -50 4 -100t-10 -110M320 230q40 -60 0 -120t10 -110", "#fff", 28, 'opacity="0.3" filter="url(#soft)"') + band("#fbeecb", 520) + shape(repeat(18, (i) => `M${-240 + i * 120} 520h60v190h-60Z`), "#f4c95d", 'opacity="0.55"') + shadowOnGround(300, 562, 230, 16) + pot + ladle + plate(-90, 570, 96, "#f08a3c") + plate(690, 570, 96, "#f08a3c") + circle(-110, 562, 14, "#5f9a4a") + circle(670, 562, 14, "#5f9a4a"),
  };
}

function fiddler() {
  const violin = put(352, 300, shape("M-52 -16q26 -20 46 0q22 -22 52 0q14 16 0 32q-30 22 -52 0q-20 20 -46 0q-12 -16 0 -32Z", "#b8652f") + line("M46 0H128", "#5a3020", 9) + line("M-40 0H120", "#fff4e2", 3), 1.1, -14);
  const player = person({ x: 280, y: 640, size: 2.4, coat: "#3f8f8a", skin: SKINS[0], hair: HAIRS[4], left: [-44, -112], right: [76, -140], mood: "smile", lean: -3 });
  return {
    defs: backdropShade([0, "#1a1726"], [0.7, "#4a3050"], [1, "#a8604a"]) + glow("bulb", "#ff9f6b", 0.7),
    body: backdrop() + box(-10, 60, 150, 640, "#332a40") + box(470, 20, 150, 680, "#3a2f48") + repeat(4, (i) => box(30, 110 + i * 120, 50, 70, "#ffd9a0", 2) + box(520, 80 + i * 120, 50, 70, i % 2 ? "#ffd9a0" : "#5a4a68", 2)) + stringOfLights([-20, 10], [620, -10], 60, 11) + stringOfLights([-20, 110], [620, 130], 56, 11) + blurredLights(604, 16, ["#ff9f6b", "#ffd9a0"], [200, 420], [8, 20]) + band("#3a2a38", 620) + ellipse(290, 644, 190, 24, "#ffd9a0", 'opacity="0.35"') + person({ x: 90, y: 600, size: 1.3, coat: "#c9675a", skin: SKINS[2], hair: HAIRS[1], hairstyle: "bun", left: [-46, -160], mood: "laugh" }) + person({ x: 520, y: 600, size: 1.3, coat: "#e0a458", skin: SKINS[1], hair: HAIRS[1], right: [46, -160], mood: "laugh" }) + player + violin + line("M182 366L426 226", "#fff4e2", 6),
  };
}

function hopscotch() {
  const square = (x: number, y: number, digit: string, color: string) => put(x, y, `<path d="M-52 -34H52L60 34H-60Z" fill="${color}" fill-opacity="0.35" stroke="#fff" stroke-width="7" stroke-linejoin="round"/>` + words(digit, 0, -15, "#fff", 1.4));
  const chalk = line("M-190 560q40 -60 90 0t90 0M620 610q30 -40 60 0t60 0", "#f2c14e", 9, 'opacity="0.9"') + circle(690, 510, 34, "none", 'stroke="#fff" stroke-width="8"') + line(repeat(8, (i) => `M${short(690 + Math.cos(i * 0.785) * 48)} ${short(510 + Math.sin(i * 0.785) * 48)}L${short(690 + Math.cos(i * 0.785) * 66)} ${short(510 + Math.sin(i * 0.785) * 66)}`), "#fff", 7);
  return {
    defs: backdropShade([0, "#f9c98f"], [1, "#ffe9c4"]),
    body: backdrop() + [[-250, "#c9785a", "#2f5a6a"], [-46, "#8b4a3c", "#f2c14e"], [158, "#d98a6a", "#3f6b55"], [362, "#a85a48", "#33507a"], [566, "#c9785a", "#c23b4c"], [770, "#8b4a3c", "#3f8f8a"]].map(([x, wall, door]) => put(0, -120, terrace(Number(x), String(wall), String(door)))).join("") + band("#d9c4a8", 340) + band("#8a8078", 384) + chalk + square(300, 420, "4", "#8fd3f4") + square(238, 496, "2", "#f2c14e") + square(362, 496, "3", "#e88aa0") + square(300, 572, "1", "#8fd3f4") + shadowOnGround(300, 440, 50, 7) + person({ x: 300, y: 400, size: 1.35, coat: "#e2574c", skin: SKINS[2], hair: HAIRS[1], hairstyle: "bun", left: [-58, -140], right: [58, -140], mood: "laugh", legs: "#33507a" }) + person({ x: 90, y: 480, size: 1.2, coat: "#3f8f8a", skin: SKINS[0], hair: HAIRS[2], right: [46, -170], mood: "laugh" }) + person({ x: 500, y: 480, size: 1.2, coat: "#5b6fc4", skin: SKINS[1], hair: HAIRS[1], hairstyle: "long", left: [-42, -80] }),
  };
}

function lightsUp() {
  return {
    defs: backdropShade([0, "#0e1b24"], [0.7, "#24405a"], [1, "#5a5a78"]) + glow("bulb", "#ffd166", 0.8),
    body: backdrop() + repeat(26, (i) => circle(-230 + ((i * 211) % 1060), 10 + ((i * 67) % 130), 2 + (i % 3), "#fff", 'opacity="0.8"')) + circle(500, 60, 34, "#f4f0dc") + circle(486, 52, 30, "#12222e") + [[-250, "#4a3a4a", "#2f5a6a"], [-46, "#5a4450", "#8a3f5a"], [158, "#4a3a4a", "#3f6b55"], [362, "#5a4450", "#33507a"], [566, "#4a3a4a", "#8a3f5a"], [770, "#5a4450", "#3f6b55"]].map(([x, wall, door]) => terrace(Number(x), String(wall), String(door), true)).join("") + band("#3a3440", 466) + band("#2a2832", 506) + ellipse(300, 580, 420, 60, "#ffd166", 'opacity="0.16"') + stringOfLights([-240, 130], [60, 160], 60, 9) + stringOfLights([60, 160], [540, 160], 74, 12) + stringOfLights([540, 160], [840, 130], 60, 9) + person({ x: 230, y: 590, size: 1.35, coat: "#ef8fa8", skin: SKINS[0], hair: HAIRS[2], hairstyle: "long", mood: "behind", right: [40, -180] }) + person({ x: 340, y: 590, size: 1.4, coat: "#5b8fae", skin: SKINS[2], hair: HAIRS[1], mood: "behind" }) + person({ x: 430, y: 594, size: 0.95, coat: "#f2c14e", skin: SKINS[1], hair: HAIRS[1], mood: "behind", left: [-34, -100] }),
  };
}

function oldMrFinch() {
  const chair = line("M150 660L430 400M440 660L170 440", "#b98a5a", 17) + shape("M176 330q-10 -30 20 -34h210q30 4 22 34l-24 250H200Z", "#e2574c") + shape("M230 296h44l6 284h-44ZM326 296h44l-10 284h-44Z", "#fff");
  const finch = person({ x: 300, y: 620, size: 2.1, coat: "#5a7a6a", skin: SKINS[3], hair: "#d9d6d0", legs: "#6a5a48", left: [-30, -92], right: [38, -108] });
  const cap = put(300, 262, shape("M-62 0q4 -58 62 -60q60 2 62 58l22 6q-40 14 -146 -4Z", "#7a6a5a"));
  return {
    defs: backdropShade([0, "#d3ecf5"], [1, "#eef7f0"]),
    body: backdrop() + box(-10, -40, 620, 480, "#d98a6a") + line(repeat(9, (i) => `M0 ${-10 + i * 52}H600`), "#c9785a", 5) + box(50, 20, 130, 170, "#fff", 4) + box(62, 32, 106, 146, "#a9cbe0", 2) + box(430, -40, 140, 490, "#3f8f8a", 4) + circle(452, 220, 8, "#f2c14e") + band("#c9c0b4", 440) + bunting([-10, 0], [610, 0], 30, 10, FLAGS) + shadowOnGround(300, 664, 200, 18) + chair + finch + cap + shape("M284 316q16 10 32 0q2 10 -16 12q-18 -2 -16 -12Z", "#d9d6d0") + put(382, 394, shape("M-24 -30H24V0q0 14 -14 14h-20q-14 0 -14 -14Z", "#fff") + line("M24 -20q20 0 18 16t-20 12", "#fff", 7)) + put(520, 560, shape("M-40 60q-8 -70 30 -74q40 0 46 74Z", "#c98f4a") + circle(4, -34, 28, "#c98f4a") + shape("M-20 -50l-4 -30l24 14ZM12 -62l22 -20l4 34Z", "#a96f2a") + circle(-6, -36, 3.4, "#2a1b14") + circle(14, -36, 3.4, "#2a1b14") + line("M34 50q34 0 30 -34", "#c98f4a", 11)),
  };
}

function tugOfWar() {
  const team = (from: number, side: number, coats: string[]) => coats.map((coat, i) => person({ x: from + side * i * 96, y: 580 - (i % 2) * 10, size: 1.45, coat, skin: SKINS[(i * 2 + (side > 0 ? 1 : 0)) % 5], hair: HAIRS[(i + (side > 0 ? 1 : 3)) % 5], hairstyle: (["short", "long", "bun"] as const)[i % 3], left: [side > 0 ? -40 : -20, -98], right: [side > 0 ? 20 : 40, -98], mood: "laugh", lean: side * 17 })).join("");
  return {
    defs: backdropShade([0, "#ee9a6a"], [1, "#ffe3b0"]) + glow("sun", "#fff6dc", 0.8),
    body: backdrop() + circle(300, 200, 240, "url(#sun)") + circle(300, 210, 58, "#fff8e4") + shape("M-100 330L-20 270L60 330H140L220 262L300 330H380L460 276L540 330L620 268L700 330V460H-100Z", "#b8705a") + band("#7a8a58", 440) + line("M-100 600H700", "#64744a", 60) + team(190, -1, ["#5b6fc4", "#e2574c", "#f2c14e"]) + team(410, 1, ["#3f8f8a", "#7a5a9a", "#e88aa0"]) + line("M-110 446H710", "#e9d3a8", 13) + shape("M286 446h28v56l-14 -12l-14 12Z", "#e2574c"),
  };
}

export const STREET: Drawings = { 601: fourLadders, 602: theLongTable, 603: bigPot, 604: fiddler, 605: hopscotch, 606: lightsUp, 607: oldMrFinch, 608: tugOfWar };
