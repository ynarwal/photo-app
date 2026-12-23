import { backdrop, backdropShade, band, blurredLights, box, bunting, circle, confetti, ellipse, glow, line, pick, put, repeat, seeded, shade, shadowOnGround, shape, short, sparkle, words, type Drawings } from "./brush";
import { HAIRS, SKINS, partyHat, person, plate } from "./people";

function candle(x: number, y: number, color: string): string {
  return circle(x, y - 62, 30, "url(#flame)") + box(x - 4, y - 44, 8, 44, color) + shape(`M${x} ${y - 46}q-9 -11 0 -28q9 17 0 28Z`, "#ffb43c") + shape(`M${x} ${y - 47}q-4 -6 0 -15q4 9 0 15Z`, "#fff2c0");
}

function thirtyCandles() {
  const faces = [[20, SKINS[1], HAIRS[1], "long"], [150, SKINS[0], HAIRS[0], "short"], [300, SKINS[3], HAIRS[2], "short"], [450, SKINS[2], HAIRS[1], "bun"], [590, SKINS[0], HAIRS[3], "short"], [-130, SKINS[3], HAIRS[4], "short"], [730, SKINS[1], HAIRS[1], "long"]] as const;
  const guests = faces.map(([x, skin, hair, hairstyle], i) => person({ x, y: 470 + (i % 2) * 24, size: 1.75, coat: pick(["#5d4a7a", "#8a4a58", "#c9455a", "#3f6f78", "#7a5a3c", "#4f6a4a", "#5b5f8a"], i), skin, hair, hairstyle, mood: "laugh" })).join("");
  const candles = repeat(10, (i) => candle(120 + i * 40, 352 - (i % 2) * 6, i % 2 ? "#fff" : "#f2b7c6")) + repeat(11, (i) => candle(100 + i * 40, 372 + (i % 2) * 5, i % 2 ? "#8fd3f4" : "#fff")) + repeat(9, (i) => candle(140 + i * 40, 390, i % 2 ? "#fff" : "#f6c344"));
  const icing = `M66 372q234 -40 468 0v34${repeat(13, () => "a18 18 0 0 1 -36 0")}Z`;
  const cake = ellipse(300, 556, 290, 26, "#e4d8c8") + box(66, 372, 468, 178, "url(#cake)", 18) + shape(icing, "#fff8f0") + ellipse(300, 374, 234, 22, "#fff8f0");
  return {
    defs: backdropShade([0, "#1c0f1c"], [1, "#4a2330"]) + shade("cake", "across", [0, "#d98aa0"], [0.5, "#f2b7c6"], [1, "#cf7f96"]) + glow("flame", "#ffd27a", 0.8) + glow("room", "#ffb45c", 0.55),
    body: backdrop() + ellipse(300, 330, 480, 300, "url(#room)") + guests + band("#3a1c22", 540) + cake + candles + words("30", 300, 440, "#b8434f", 3),
  };
}

function balloon(x: number, y: number, size: number, color: string, hasString = true): string {
  const string = hasString ? line("M0 74q-14 60 6 120t-4 130", "#fff", 2.4, 'opacity="0.7"') : "";
  return put(x, y, string + shape("M-9 82L0 70L9 82Z", color) + ellipse(0, 0, 60, 73, color) + ellipse(-22, -28, 11, 20, "#fff", 'opacity="0.45" transform="rotate(24 -22 -28)"'), size);
}

function balloonBunch() {
  const places: [number, number, number, string][] = [[130, 130, 1, "#f6c344"], [300, 40, 1.05, "#5b6fc4"], [470, 120, 1, "#e88aa0"], [210, 240, 1.12, "#e8604c"], [400, 250, 1.1, "#5aa9a3"], [300, 180, 1.2, "#fff4e2"], [90, 330, 0.9, "#5aa9a3"], [510, 340, 0.9, "#f6c344"], [300, 370, 1.02, "#e88aa0"]];
  return {
    defs: backdropShade([0, "#9fd0ee"], [1, "#e4f3fb"]),
    body: backdrop() + shape("M20 20q24 -34 60 -14q26 -36 66 -6q42 -4 42 24H20ZM380 480q24 -34 60 -14q26 -36 66 -6q42 -4 42 24H380Z", "#fff", 'opacity="0.85"') + line(places.map(([x, y, size]) => `M${x} ${y + 74 * size}Q${300 + (x - 300) * 0.4} ${y + 260} 300 720`).join(""), "#fff", 3) + places.map(([x, y, size, color]) => balloon(x, y, size, color, false)).join(""),
  };
}

function present(x: number, y: number, width: number, height: number, paper: string, ribbon: string): string {
  return box(x, y, width, height, paper, 5) + box(x + width / 2 - 9, y, 18, height, ribbon) + box(x, y + height / 2 - 9, width, 18, ribbon) + shape(`M${x + width / 2} ${y}q-44 -40 -50 -10q4 16 50 10q44 -40 50 -10q-4 16 -50 10Z`, ribbon);
}

function gardenTable() {
  const cloth = shape("M-60 400H660L700 560H-100Z", "#fff8f0") + repeat(20, (i) => shape(`M${-60 + i * 36} 400h18l${short((i - 10) * 0.55 + 1)} 160h-20Z`, "#f0b1bc", 'opacity="0.55"'));
  const guests = person({ x: 60, y: 480, size: 1.35, coat: "#5b6fc4", skin: SKINS[1], hair: HAIRS[1], right: [58, -170], mood: "laugh" }) + partyHat(60, 224, 1.3, "#f6c344", -6) + person({ x: 210, y: 470, size: 1.35, coat: "#e88aa0", hair: HAIRS[2], hairstyle: "long" }) + person({ x: 390, y: 474, size: 1.35, coat: "#5aa9a3", skin: SKINS[2], hair: HAIRS[1], hairstyle: "bun", mood: "laugh" }) + person({ x: 540, y: 478, size: 1.35, coat: "#e0a458", hair: HAIRS[3], left: [-58, -168] }) + partyHat(540, 222, 1.3, "#e8604c", 8);
  const food = plate(110, 430, 62) + circle(90, 418, 13, "#c98a4b") + circle(114, 414, 13, "#d99b59") + circle(134, 420, 13, "#c98a4b") + box(262, 366, 76, 64, "#ffd9e0", 8) + shape("M256 370q44 -26 88 0v14q-44 16 -88 0Z", "#fff") + circle(300, 356, 9, "#e8604c") + plate(470, 432, 58) + shape("M436 426l34 -30l34 30Z", "#f6c344");
  return {
    defs: backdropShade([0, "#bfe0f2"], [1, "#eef7e4"]),
    body: backdrop() + circle(-60, 330, 150, "#8fbf86") + circle(160, 350, 120, "#9cc98f") + circle(660, 320, 170, "#8fbf86") + circle(470, 360, 110, "#a5d098") + band("#7fae6a", 390) + guests + cloth + food + bunting([-240, 40], [300, 20], 44, 12, ["#e8604c", "#fff", "#f6c344", "#5b6fc4"]) + bunting([300, 20], [840, 60], 44, 12, ["#5aa9a3", "#fff", "#e88aa0", "#f6c344"]),
  };
}

function theWorm() {
  const wormer = shadowOnGround(310, 540, 210, 16, 0.4) + line("M160 512Q230 536 300 500T440 448", "#5b6fc4", 56) + line("M440 448Q490 420 532 356M432 462Q500 446 552 396", "#23304a", 30) + line("M532 356l16 -20M552 396l22 -10", "#fff", 20) + line("M178 500L206 548L248 552", "#5b6fc4", 22) + circle(252, 552, 11, SKINS[0]);
  const head = put(116, 494, circle(0, 0, 36, SKINS[0]) + shape("M-36 4q-10 -44 32 -44q38 2 40 34q-34 -14 -72 10Z", HAIRS[0]) + circle(-16, 2, 3.4, "#2a1b14") + circle(6, 6, 3.4, "#2a1b14") + shape("M-18 14q12 6 24 4q-6 14 -16 12q-8 -4 -8 -16Z", "#7a2f2a"), 1, -8);
  const tiles = repeat(8, (i) => shape(`M${short(300 + (i - 4) * 150)} 460h150l${short((i - 3) * 60)} 240h-${short(210)}Z`, i % 2 ? "#ff9ecf" : "#8fd3f4", 'opacity="0.16"'));
  const lookers: [number, string, string, string][] = [[-150, "#8a4a78", SKINS[1], HAIRS[1]], [-30, "#3f6f78", SKINS[0], HAIRS[2]], [90, "#c9675a", SKINS[2], HAIRS[1]], [500, "#5a7a4a", SKINS[3], HAIRS[4]], [620, "#7a5a9a", SKINS[1], HAIRS[1]], [740, "#c9852f", SKINS[0], HAIRS[3]]];
  return {
    defs: backdropShade([0, "#150f28"], [1, "#4a2358"]) + shade("beam", "down", [0, "#ff9ecf", 0.6], [1, "#ff9ecf", 0]) + shade("other", "down", [0, "#8fd3f4", 0.6], [1, "#8fd3f4", 0]),
    body: backdrop() + shape("M120 -20L-120 520H220Z", "url(#beam)") + shape("M500 -20L420 520H780Z", "url(#other)") + blurredLights(104, 34, ["#ff9ecf", "#8fd3f4", "#ffd27a"], [0, 300], [8, 24]) + band("#2a1838", 460) + tiles + lookers.map(([x, coat, skin, hair], i) => person({ x, y: 486, size: 1.15, coat, skin, hair, hairstyle: i % 2 ? "long" : "short", mood: "laugh", left: [-52, -168], right: i % 3 ? [52, -172] : [44, -90] })).join("") + wormer + head,
  };
}

function barbecue() {
  const smoke = line("M250 330q-40 -50 0 -100t-6 -110M300 330q40 -60 -4 -120t14 -120", "#fff", 26, 'opacity="0.28" filter="url(#soft)"');
  const grill = line("M190 440L150 590M350 440L390 590M270 460V590", "#3a3a40", 12) + shape("M140 372h260q0 90 -130 90t-130 -90Z", "#33343c") + ellipse(270, 372, 130, 18, "#4a4b55") + ellipse(270, 370, 112, 12, "#ff8a5c") + line("M196 362h34M250 366h34M306 361h36", "#8a4429", 15);
  const cook = person({ x: 480, y: 600, size: 1.95, coat: "#4f6a8a", skin: SKINS[3], hair: HAIRS[4], left: [-84, -128], right: [38, -76] }) + shape("M444 372h72l12 116q-48 22 -96 0Z", "#fff4e2") + line("M316 350L292 344", "#c9c9cc", 8) + line("M450 352l18 -30M510 352l-18 -30", "#fff4e2", 6) + shape("M452 304q28 38 56 0q2 34 -28 34t-28 -34Z", HAIRS[4]);
  const lawn = shape("M-100 420Q300 380 700 420v290H-100Z", "#6d8a4f") + repeat(9, (i) => box(-90 + i * 92, 300, 74, 120, i % 2 ? "#b98a5a" : "#c4966a", 4));
  return {
    defs: backdropShade([0, "#f2a06b"], [0.6, "#ffd6a5"], [1, "#fff0d6"]),
    body: backdrop() + circle(120, 190, 56, "#fff3d1") + lawn + shadowOnGround(320, 596, 260, 16) + smoke + grill + cook,
  };
}

function presents() {
  return {
    defs: backdropShade([0, "#fdf1dc"], [1, "#f6d9b0"]),
    body: backdrop() + confetti(106, 90, [0, 600], [-90, 360]) + band("#d9a36a", 560) + shadowOnGround(300, 600, 230, 18) + present(100, 400, 230, 200, "#5aa9a3", "#fdf1dc") + present(330, 440, 180, 160, "#e8604c", "#f6c344") + present(160, 262, 170, 138, "#f29e4c", "#fff") + present(350, 330, 130, 110, "#5b6fc4", "#f2b7c6") + present(200, 170, 100, 92, "#e88aa0", "#fff4e2"),
  };
}

function partyHats() {
  const friends = [person({ x: 130, y: 640, size: 2.2, coat: "#5b6fc4", skin: SKINS[1], hair: HAIRS[1], left: [-54, -170], mood: "laugh", lean: -4 }), person({ x: 470, y: 640, size: 2.2, coat: "#f29e4c", skin: SKINS[2], hair: HAIRS[1], hairstyle: "long", right: [54, -170], mood: "laugh", lean: 4 }), person({ x: 300, y: 650, size: 2.35, coat: "#c9455a", hair: HAIRS[0], mood: "laugh" })];
  const flags = bunting([-240, 30], [840, 30], 34, 18, ["#5b6fc4", "#fff", "#f29e4c", "#e88aa0"]);
  return {
    defs: backdropShade([0, "#f7dfe3"], [1, "#f2c4cc"]),
    body: backdrop() + confetti(107, 70, [-240, 840], [-20, 430]) + flags + balloon(-120, 230, 1.1, "#5b6fc4") + balloon(-20, 160, 0.9, "#f29e4c") + balloon(710, 220, 1.1, "#5aa9a3") + balloon(620, 150, 0.9, "#e8604c") + friends.join("") + partyHat(103, 230, 1.9, "#f6c344", -10) + partyHat(300, 214, 2, "#5aa9a3") + partyHat(498, 230, 1.9, "#e88aa0", 10),
  };
}

function lastSlice() {
  const random = seeded(108);
  const crumbs = repeat(34, () => circle(110 + random() * 380, 430 + random() * 90, 3 + random() * 6, random() < 0.5 ? "#c98a4b" : "#e2b07a"));
  const slice = shape("M190 380L420 330L430 420L204 480Z", "#e2b07a") + shape("M194 412L424 362L426 384L198 436Z", "#fff1f3") + shape("M190 380L420 330Q350 270 270 300Q200 326 190 380Z", "#f2b7c6") + circle(330, 306, 20, "#e8604c") + line("M330 288q4 -20 20 -26", "#5a7a4a", 5);
  const dish = shadowOnGround(300, 486, 260, 74, 0.25) + ellipse(300, 470, 258, 104, "#fffdf8") + ellipse(300, 466, 194, 74, "#f0e6da");
  const fork = put(490, 560, line("M0 0L-110 -60", "#c9c9cc", 13) + line("M-110 -60l-34 -8M-104 -72l-34 -8M-116 -48l-34 -8", "#c9c9cc", 6), 1);
  return {
    defs: backdropShade([0, "#6a8f8a"], [1, "#8db0a6"]),
    body: backdrop() + line(repeat(11, (i) => `M${-20 + i * 64} -100V700`), "#fff", 14, 'opacity="0.09"') + line(repeat(13, (i) => `M0 ${-90 + i * 64}H600`), "#fff", 14, 'opacity="0.09"') + dish + crumbs + slice + sparkle(150, 180, 26) + sparkle(446, 130, 18) + fork,
  };
}

export const BIRTHDAY: Drawings = { 101: thirtyCandles, 102: balloonBunch, 103: gardenTable, 104: theWorm, 105: barbecue, 106: presents, 107: partyHats, 108: lastSlice };
