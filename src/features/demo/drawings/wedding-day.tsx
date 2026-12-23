import { AMBER, CREAM, PINK, WINE, backdrop, backdropShade, band, blurredLights, box, circle, confetti, ellipse, glow, leaf, line, pick, put, repeat, rose, seeded, shade, shadowOnGround, shape, short, words, type Drawings, type Rose } from "./brush";
import { bride, groom } from "./people";

const DARK = "#2a1430";

function coupleAtSunset() {
  const random = seeded(7);
  const blades = repeat(120, () => {
    const x = -235 + random() * 1070;
    const height = 26 + random() * 60;
    return `M${short(x)} 606q${short((random() - 0.5) * 20)} ${short(-height * 0.6)} ${short((random() - 0.5) * 34)} ${short(-height)}`;
  });
  const clouds = shape("M-240 162Q-150 162 -100 150q213 -30 400 0t400 -10q90 -8 140 -4v24q-60 -2 -140 4q-200 10 -400 6t-400 6l-140 8Z", "#fff", 'opacity="0.14"') + shape("M7 90q160 -20 320 0t320 -4v16q-160 6 -320 4t-320 2Z", "#fff", 'opacity="0.12"');
  const hills = shape("M-240 484Q-150 446 -100 420q187 -70 427 -30t373 -20q70 6 140 -20v350H-240Z", "#9c3f5e") + shape("M-240 505Q-150 485 -100 470q267 -60 480 -10t320 -10l140 -20v270H-240Z", "#632a4f") + shape("M-240 552Q80 495 840 540v160H-240Z", "#3a1a3e");
  return {
    defs: backdropShade([0, "#5b3a78"], [0.35, "#d85a6d"], [0.68, "#ff9d5c"], [1, "#ffd993"]) + glow("sun", "#fff0c4"),
    body: backdrop() + clouds + circle(330, 370, 190, "url(#sun)") + circle(330, 370, 62, "#fff4d6") + hills + groom(368, 556, 1.08, DARK) + bride(276, 556, 1.08, DARK, "#f6d9cf") + line("M300 392q28 12 52 2", DARK, 13) + line(blades, DARK, 3),
  };
}

function archBySea() {
  const random = seeded(5);
  const colors: Rose[] = [PINK, CREAM, AMBER];
  const along = Array.from({ length: 31 }, (_, i) => {
    const angle = Math.PI + (i * Math.PI) / 30;
    return { x: 300 + Math.cos(angle) * 132, y: 262 + Math.sin(angle) * 148 };
  });
  const leaves = along.map(({ x, y }, i) => leaf(x, y, 34, i * 47, i % 2 ? "#6f9a72" : "#8fb58c")).join("");
  const roses = along.map(({ x, y }, i) => (i % 2 ? "" : rose(x + (random() - 0.5) * 12, y + (random() - 0.5) * 12, 15 + random() * 8, pick(colors, i % 3)))).join("");
  const chair = (x: number, size: number) => put(x, 590, line("M-30 0V-112M30 0V-112M-30 -52H30M-30 -112H30M-30 -84H30", "#fffaf2", 9), size);
  const sea = band("url(#water)", 270, 400) + line("M-80 300h230M210 322h180M430 296h230M-40 352h220M380 360h250", "#fff", 4, 'opacity="0.5"');
  const sand = shape("M-100 392q200 -22 400 0t400 -6v314H-100Z", "url(#sand)");
  const frame = shape("M256 420h88l70 190H186Z", "#fff", 'opacity="0.75"') + line("M168 470V262a132 148 0 0 1 264 0v208", "#b98a5a", 12) + shape("M174 262q50 60 60 200q-40 0 -62 -6ZM426 262q-50 60 -60 200q40 0 62 -6Z", "#fff", 'opacity="0.75"');
  return {
    defs: backdropShade([0, "#8fd0ee"], [1, "#e4f5fb"]) + shade("water", "down", [0, "#2f94b8"], [1, "#7fcbd6"]) + shade("sand", "down", [0, "#f6e3bd"], [1, "#e6c892"]),
    body: backdrop() + circle(470, 90, 40, "#fffbe8") + shape("M40 120q20 -30 50 -12q20 -30 54 -4q34 -4 34 18H40Z", "#fff", 'opacity="0.8"') + sea + sand + frame + leaves + roses + chair(-20, 1.1) + chair(620, 1.1) + chair(70, 1) + chair(152, 0.86) + chair(530, 1) + chair(448, 0.86),
  };
}

function weddingBouquet() {
  const roses: [number, number, number, Rose][] = [[300, 210, 58, PINK], [214, 244, 50, CREAM], [386, 240, 52, WINE], [258, 140, 44, WINE], [344, 136, 46, CREAM], [300, 306, 50, AMBER], [212, 330, 42, PINK], [392, 326, 44, PINK], [168, 176, 36, AMBER], [434, 172, 36, AMBER], [302, 82, 34, PINK]];
  const greens = repeat(16, (i) => leaf(300, 220, 214 + (i % 3) * 22, 160 + i * 14.6, i % 2 ? "#5f8a66" : "#7ea57c"));
  const stems = shape("M262 380L228 640h144L338 380Z", "#6d9470") + line("M280 380L264 636M300 380v258M320 380L338 636", "#547a5a", 7);
  const ribbon = shape("M244 420h112l8 58h-128Z", "#fffaf2") + line("M300 448c-60 -40 -96 0 -64 22q24 12 64 -22c60 -40 96 0 64 22q-24 12 -64 -22M290 452L262 560M310 452L346 552", "#fffaf2", 13) + line("M240 440h120", "#e6d9c8", 4);
  return {
    defs: backdropShade([0, "#f3ece2"], [1, "#dccfbf"]),
    body: backdrop() + line("M-100 -70L700 490M-100 130L700 690M100 -60L700 300M-100 330L500 750", "#fff", 34, 'opacity="0.3"') + shadowOnGround(330, 330, 210, 210, 0.16) + greens + stems + roses.map(([x, y, r, color]) => rose(x, y, r, color)).join("") + ribbon,
  };
}

function justMarried() {
  const can = (x: number, y: number, turn: number, fill: string) => put(x, y, box(-15, -19, 30, 38, fill, 5) + line("M-15 -9h30M-15 9h30", "#fff", 4, 'opacity="0.6"'), 1, turn);
  const land = shape("M-240 300Q-160 300 -100 280q120 -70 267 -20t293 -30t240 20l140 20v150H-240Z", "#c98a6b", 'opacity="0.55"') + shape("M-240 345Q-160 345 -100 330q213 -40 440 0t360 -10l140 -10v110H-240Z", "#7f9a6a");
  const road = band("#8d7a74", 390) + line("M300 420v24M300 480v30M300 548v40", "#fff", 10, 'opacity="0.6"');
  const wheels = box(126, 410, 52, 52, "#2a2a30", 12) + box(422, 410, 52, 52, "#2a2a30", 12);
  const cabin = shape("M176 250q16 -96 60 -100h128q44 4 60 100Z", "url(#car)") + shape("M204 246q12 -66 42 -70h108q30 4 42 70Z", "#dff1f2") + shape("M228 246q-4 -34 22 -38q26 4 24 38ZM318 246q-2 -40 26 -42q28 2 24 42Z", "#3b2a3a") + circle(250, 196, 16, "#3b2a3a") + circle(342, 192, 16, "#3b2a3a");
  const body = box(112, 244, 376, 180, "url(#car)", 44) + line("M130 392h340", "#e8f2f2", 16) + circle(152, 316, 24, "#e85d4a") + circle(448, 316, 24, "#e85d4a");
  const sign = box(196, 282, 208, 76, "#fffaf2", 6) + words("JUST", 300, 291, "#b8434f") + words("MARRIED", 300, 325, "#b8434f") + shape("M300 268q-52 -36 -74 -8q14 26 74 8q52 -36 74 -8q-14 26 -74 8Z", "#fff");
  const strings = line("M230 410q-20 60 -46 98M270 410q0 70 -14 120M330 410q4 60 26 112M372 410q20 50 52 84", "#fff", 4);
  return {
    defs: backdropShade([0, "#ffd9a0"], [1, "#ffb385"]) + shade("car", "down", [0, "#79c2c4"], [1, "#3f8f98"]),
    body: backdrop() + land + road + shadowOnGround(300, 462, 214, 20) + wheels + cabin + body + sign + strings + can(182, 520, 24, "#e85d4a") + can(256, 544, -14, "#f4c04e") + can(358, 536, 18, "#7fb7e0") + can(428, 506, -28, "#e85d4a"),
  };
}

function confettiOnTheWayOut() {
  const guest = (x: number, size: number, coat: string, side = 1) => {
    const head = circle(0, -222, 29, "#d9a07a") + shape("M-30 -230q-2 -32 30 -32q34 0 32 34q-20 -16 -62 -2Z", "#3d2a24");
    const body = shape("M-56 40v-160q0 -66 56 -68t56 68V40Z", coat) + line("M30 -150q46 -24 58 -92", coat, 22) + circle(90, -250, 15, "#d9a07a");
    return put(x, 620, body + head, `${size * side} ${size}`);
  };
  const doorway = shape("M150 700V230a150 150 0 0 1 300 0v470Z", "#8c5a45") + shape("M178 700V236a122 122 0 0 1 244 0v464Z", "#fff0d6") + line("M300 114v586", "#eed3a8", 5);
  const couple = groom(338, 572, 1.12, "#33415c", "#c98a63") + bride(250, 572, 1.12, "#5a3524", "#ffffff", "#e2ab84") + line("M276 400q18 16 34 2", "#c98a63", 14);
  return {
    defs: backdropShade([0, "#fbe6cf"], [1, "#f3c9a5"]),
    body: backdrop() + band("#e7b58f", 596) + doorway + couple + guest(-160, 1.2, "#7f9a6a") + guest(760, 1.25, "#c9675a", -1) + guest(-40, 1.15, "#e0a458") + guest(640, 1.15, "#8a6aa0", -1) + guest(52, 1.25, "#c9675a") + guest(552, 1.3, "#4f7f86", -1) + confetti(77, 170, [-240, 840], [-20, 520]),
  };
}

function placeAtTheTable() {
  const weave = line(repeat(17, (i) => `M${-100 + i * 50} 0V600M-100 ${i * 50}H700`), "#fff", 3, 'opacity="0.1"');
  const dish = circle(300, 306, 188, "#fffdf8") + circle(300, 306, 188, "none", 'stroke="#d9b873" stroke-width="6"') + circle(300, 306, 130, "#f4eee4");
  const cutlery = line("M78 170v250M60 170v64q0 22 18 22t18 -22v-64", "#e8cd8d", 10) + shape("M516 440V300h-14q-8 -104 18 -136q8 0 8 14v262a6 6 0 0 1 -12 0Z", "#e8cd8d");
  const glass = circle(470, 90, 62, "#fff", 'opacity="0.28"') + circle(470, 90, 46, "#f0c869", 'opacity="0.75"') + circle(456, 76, 12, "#fff", 'opacity="0.7"');
  const napkin = shape("M214 214h172v196l-86 -30l-86 30Z", "#c9d8cc") + line("M300 214v166", "#a9beae", 4);
  const card = put(320, 268, box(-76, -36, 152, 70, "#fff", 4) + line("M-48 2q10 -26 18 0t16 -4t16 4t14 -6t16 6t18 -4", "#3a3a3a", 5), 1, -6);
  return {
    defs: backdropShade([0, "#7f9a86"], [1, "#64806c"]),
    body: backdrop() + weave + shadowOnGround(308, 322, 200, 200, 0.18) + dish + cutlery + glass + napkin + leaf(246, 380, 130, -58, "#5f8a66") + leaf(262, 356, 66, -10, "#7ea57c") + leaf(280, 320, 66, -112, "#7ea57c") + rose(264, 376, 28, PINK) + card,
  };
}

function weddingCake() {
  const tier = (y: number, width: number, height: number) => {
    const drip = short(width / 16 + 0.5);
    const icing = `M${300 - width / 2 - 4} ${y + 6}q0 -10 10 -10h${width - 12}q10 0 10 10${`v8a${drip} ${drip} 0 0 1 ${short(-(width / 8 + 1))} 0v-8`.repeat(8)}Z`;
    return box(300 - width / 2, y, width, height, "url(#cake)", 10) + shape(icing, "#fff");
  };
  const stand = box(286, 470, 28, 26, "#c9a86a") + ellipse(300, 474, 176, 15, "#e4c98f") + ellipse(300, 499, 70, 9, "#c9a86a");
  const greens = leaf(196, 356, 54, 200, "#6f9a72") + leaf(228, 360, 60, 24, "#6f9a72") + leaf(388, 252, 52, -28, "#6f9a72") + leaf(376, 262, 50, 150, "#86ad84") + leaf(420, 462, 56, -16, "#6f9a72");
  const flowers = rose(204, 352, 30, PINK) + rose(248, 360, 22, CREAM) + rose(384, 252, 26, PINK) + rose(352, 260, 19, AMBER) + rose(412, 458, 24, CREAM);
  return {
    defs: backdropShade([0, "#cfe0d6"], [1, "#a9c4b6"]) + shade("cake", "across", [0, "#efe2d6"], [0.3, "#fffaf4"], [0.75, "#fff5ea"], [1, "#dccabb"]) + shade("table", "down", [0, "#8a5a44"], [1, "#6a402f"]),
    body: backdrop() + blurredLights(9, 22, ["#ffffff", "#ffe9b0"], [-60, 380], [14, 34]) + band("url(#table)", 500) + shadowOnGround(300, 506, 196, 20) + stand + tier(356, 296, 114) + tier(254, 210, 104) + tier(166, 130, 90) + shape("M300 158c-34 -26 -30 -58 -8 -58q8 0 8 12q0 -12 10 -12c22 0 24 32 -10 58Z", "#c9a86a") + greens + flowers,
  };
}

function weddingRings() {
  const cushion = shadowOnGround(300, 500, 300, 56) + shape("M70 420q0 -70 230 -70t230 70q24 100 -230 104T70 420Z", "#fffaf4") + shape("M70 420q0 -70 230 -70t230 70q-20 54 -230 54T70 420Z", "#fff") + line("M96 428q204 70 408 0", "#e6d3cf", 5, 'stroke-dasharray="2 12"') + line("M-100 470q180 60 340 -46t230 -10t230 30", "#dc7480", 16, 'opacity="0.9"');
  const bands = `<g fill="none" stroke="url(#gold)"><ellipse cx="248" cy="318" rx="92" ry="98" stroke-width="22"/><ellipse cx="366" cy="330" rx="80" ry="86" stroke-width="17"/><path d="M322 262q18 26 18 58" stroke-width="22"/></g>`;
  const diamond = shape("M248 158l34 26l-34 42l-34 -42Z", "#dff4ff") + line("M214 184h68M248 158l-14 26l14 42l14 -42Z", "#9cc9e0", 3) + shape("M306 128l7 20l20 7l-20 7l-7 20l-7 -20l-20 -7l20 -7Z", "#fff");
  return {
    defs: backdropShade([0, "#e9d9e2"], [1, "#cdb2c4"]) + shade("gold", "slanted", [0, "#ffe9a8"], [0.45, "#e2ae45"], [1, "#a8741c"]),
    body: backdrop() + blurredLights(44, 24, ["#ffffff", "#ffd9e6"], [-80, 260], [16, 44]) + cushion + bands + line("M178 268q18 -36 54 -42M306 280q14 -24 40 -30", "#fff", 6, 'opacity="0.85"') + diamond + leaf(120, 470, 70, 200, "#6f9a72") + leaf(110, 462, 60, 160, "#86ad84") + rose(140, 462, 32, PINK),
  };
}

export const WEDDING_DAY: Drawings = { 1: coupleAtSunset, 3: archBySea, 4: weddingBouquet, 7: justMarried, 8: confettiOnTheWayOut, 11: weddingRings, 12: placeAtTheTable, 13: weddingCake };
