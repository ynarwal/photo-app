import { backdrop, backdropShade, band, blurredLights, box, circle, ellipse, glow, line, pick, put, repeat, seeded, shade, shape, short, sparkle, stringOfLights, type Drawings } from "./brush";
import { bride, groom, rowOfHeads } from "./people";

function underTheLights() {
  const dancer = (x: number, size: number, isArmsUp: boolean, color: string) => put(x, 620, circle(0, -212, 27, color) + shape("M-34 90q-10 -210 -26 -240q30 -36 60 -36t60 36q-18 40 -24 240Z", color) + line(`M-48 -146L${isArmsUp ? "-86 -236" : "-96 -110"}M48 -146L${isArmsUp ? "74 -262" : "90 -196"}`, color, 19), size);
  const back = dancer(150, 1.25, true, "#2b1636") + dancer(440, 1.3, true, "#2b1636") + dancer(300, 1.45, false, "#1d0f28") + dancer(-60, 1.4, true, "#2b1636") + dancer(660, 1.3, false, "#2b1636");
  return {
    defs: backdropShade([0, "#0d1030"], [0.6, "#34204e"], [1, "#8c3f56"]) + glow("bulb", "#ffc86b", 0.75) + glow("floor", "#ff9d5c", 0.7),
    body: backdrop() + blurredLights(3, 32, ["#ffcf7a", "#ff8a5c", "#ff6f91"], [210, 420], [8, 26]) + ellipse(300, 560, 380, 170, "url(#floor)") + stringOfLights([-120, 70], [310, 24], 70, 10) + stringOfLights([310, 24], [720, 90], 70, 10) + stringOfLights([-120, 170], [720, 150], 70, 14) + back + dancer(40, 1.5, false, "#150a1e") + dancer(560, 1.6, true, "#150a1e"),
  };
}

export const DOG_EYES = { left: 236, right: 364, y: 254 };

// The couple is reflected in the dog's eyes, for whoever looks closely at the landing page.
function dogInBowTie() {
  const reflection = (x: number) => shape(`M${x - 14} 262a15 15 0 0 0 28 0Z`, "#7fae6a") + groom(x + 1.6, 266.5, 0.055, "#0d0a12", "#f0c9a8") + bride(x - 5, 266.5, 0.055, "#4a2a1a", "#ffffff", "#f0c9a8");
  const eye = (x: number) => circle(x, DOG_EYES.y, 19, "#2a1b14") + circle(x + 7, 246, 6, "#fff") + reflection(x);
  const ears = shape("M190 196q-70 -10 -78 96q0 70 40 74q34 -4 52 -80ZM410 196q70 -10 78 96q0 70 -40 74q-34 -4 -52 -80Z", "#8a5429");
  const chest = shape("M178 710q-24 -290 122 -300q146 10 122 300Z", "#c98a4b") + shape("M246 710q-14 -220 54 -230q68 10 54 230Z", "#fff4e2");
  const head = shape("M300 130q-124 0 -126 134q0 136 126 140q126 -4 126 -140q-2 -134 -126 -134Z", "#d99b59") + shape("M300 134q-34 60 -36 130q-50 30 -40 82q20 54 76 58q56 -4 76 -58q10 -52 -40 -82q-2 -70 -36 -130Z", "#fff4e2");
  const muzzle = shape("M268 300q32 -20 64 0q-4 30 -32 32q-28 -2 -32 -32Z", "#2a1b14") + line("M300 332v16M300 348q-22 22 -46 6M300 348q22 22 46 6", "#2a1b14", 7) + shape("M282 362q18 12 36 0q4 42 -18 44q-22 -2 -18 -44Z", "#ef8a8a");
  const tie = shape("M300 446L212 408q-14 40 0 80ZM300 446L388 408q14 40 0 80Z", "#c23b4c") + box(280, 426, 40, 42, "#9c2a3b", 10);
  return {
    defs: backdropShade([0, "#cfe3b8"], [1, "#8fb978"]),
    body: backdrop() + blurredLights(12, 26, ["#fffbe0", "#e9f5c9"], [-80, 340], [18, 44]) + shape("M-100 470q400 -40 800 0v240H-100Z", "#6d9a58") + chest + ears + head + eye(DOG_EYES.left) + eye(DOG_EYES.right) + muzzle + tie,
  };
}

function toast() {
  const bubbles = [[-14, -40], [8, -70], [-6, -96], [16, -110], [2, -26], [-20, -112]].map(([x = 0, y = 0]) => circle(x, y, 4, "#fff", 'opacity="0.85"')).join("");
  const bowl = shape("M-42 -190h84q8 110 -20 166q-10 20 -22 20t-22 -20q-28 -56 -20 -166Z", "#fff", 'opacity="0.22"') + shape("M-43 -130h86q0 70 -21 108q-10 18 -22 18t-22 -18q-21 -38 -21 -108Z", "url(#fizz)") + ellipse(0, -130, 43, 9, "#ffe9ad");
  const flute = (x: number, turn: number) => put(x, 382, bowl + line("M0 -4v170M-46 172q46 -16 92 0", "#fff", 7, 'opacity="0.85"') + line("M-30 -178q-4 80 10 130", "#fff", 6, 'opacity="0.7"') + bubbles, 1, turn);
  const clink = repeat(9, (i) => {
    const angle = (Math.PI * (200 + i * 17.5)) / 180;
    const at = (reach: number) => `${short(300 + Math.cos(angle) * reach)} ${short(176 + Math.sin(angle) * reach)}`;
    return `M${at(34)}L${at(62 + (i % 2) * 22)}`;
  });
  return {
    defs: backdropShade([0, "#3a1d2e"], [1, "#8a4636"]) + shade("fizz", "down", [0, "#ffd773"], [1, "#e79a34"]),
    body: backdrop() + blurredLights(21, 56, ["#ffcf7a", "#ff9d5c", "#ffe6b0"], [-100, 700], [14, 46]) + flute(222, 14) + flute(378, -14) + line(clink, "#fff1c4", 6),
  };
}

function fireworks() {
  const burst = (x: number, y: number, reach: number, color: string, count: number) => {
    const rays = Array.from({ length: count }, (_, i) => ({ angle: (i / count) * Math.PI * 2, long: i % 2 ? reach * 0.72 : reach }));
    const at = (angle: number, far: number, drop = 0) => `${short(x + Math.cos(angle) * far)} ${short(y + Math.sin(angle) * far + drop)}`;
    const trails = rays.map(({ angle, long }) => `M${at(angle, reach * 0.24)}Q${at(angle, long * 0.7)} ${at(angle, long, reach * 0.1)}`).join("");
    const tips = rays.map(({ angle, long }) => `M${at(angle, long, reach * 0.12)}h0`).join("");
    return line(trails, color, 5) + line(tips, "#fff", 10);
  };
  const ink = "#050614";
  const watchers = [[262, 604, 0.72], [420, 612, 0.62], [480, 612, 0.68], [90, 612, 0.64], [-20, 616, 0.7], [596, 612, 0.62], [-150, 612, 0.66], [720, 614, 0.7]].map(([x = 0, y = 0, size = 1]) => groom(x, y, size, ink)).join("");
  return {
    defs: backdropShade([0, "#0a1030"], [1, "#2d2c62"]) + glow("amber", "#ffb45c", 0.5) + glow("pink", "#ff6f91", 0.45) + glow("blue", "#7fc8ff", 0.45),
    body: backdrop() + circle(200, 190, 230, "url(#amber)") + circle(430, 150, 190, "url(#pink)") + circle(380, 330, 170, "url(#blue)") + burst(200, 190, 140, "#ffcf7a", 22) + burst(436, 146, 108, "#ff8fae", 18) + burst(376, 322, 76, "#8fd3ff", 14) + shape("M-240 505Q-160 498 -100 470q173 -60 373 -20t427 -30l140 -20v300H-240Z", "#11132e") + watchers + bride(202, 604, 0.72, ink, "#cfd3ee"),
  };
}

function mirrorBall() {
  const random = seeded(31);
  const radius = 150;
  const colors = ["#8f7bd6", "#c9b8ff", "#ff9ecf", "#6fb4ea", "#eef3ff", "#5a4a9a"];
  const spots = repeat(90, () => {
    const [x, y] = [-235 + random() * 1070, random() * 600];
    return ellipse(x, y, 7 + random() * 12, 5 + random() * 7, pick(["#ff9ecf", "#9fd8ff", "#ffe9a8"], Math.floor(random() * 3)), `transform="rotate(${Math.round(random() * 90)} ${short(x)} ${short(y)})" opacity="${(0.3 + random() * 0.5).toFixed(2)}"`);
  });
  const tiles = colors.map(() => "");
  for (let row = 0; row < 11; row++) {
    const latitude = -Math.PI / 2 + ((row + 0.5) * Math.PI) / 11;
    const height = Math.cos(latitude) * ((Math.PI * radius) / 11);
    const top = 270 + Math.sin(latitude) * radius - height / 2 - 2;
    const across = (step: number) => 300 + Math.sin(-Math.PI / 2 + (step * Math.PI) / 13) * Math.cos(latitude) * radius;
    for (let column = 0; column < 13; column++) {
      const isLit = column < 6 && row < 5 && random() < 0.45;
      const color = isLit ? 4 : Math.floor(random() * 6);
      const width = short(Math.max(0, across(column + 1) - across(column) - 2));
      tiles[color] += `M${short(across(column) + 1)} ${short(top)}h${width}v${short(height + 3)}h${-width}Z`;
    }
  }
  const ball = circle(300, 270, radius, "#2f2260") + `<g clip-path="url(#ball)">${colors.map((color, i) => shape(pick(tiles, i), color)).join("")}</g>`;
  return {
    defs: backdropShade([0, "#1c1040"], [1, "#5b2460"]) + glow("halo", "#c9b8ff", 0.6) + `<clipPath id="ball"><circle cx="300" cy="270" r="${radius}"/></clipPath>`,
    body: backdrop() + shape("M300 270L-60 600h180ZM300 270L660 600H470ZM300 270L230 660h130Z", "#fff", 'opacity="0.08"') + spots + circle(300, 270, 270, "url(#halo)") + line("M300 -10v134", "#d8d0f0", 5) + ball + sparkle(226, 220, 40) + sparkle(376, 356, 27),
  };
}

function lanterns() {
  const lantern = (x: number, y: number, size: number) => put(x, y, circle(0, 0, 95, "url(#lamp)") + shape("M-30 -40q30 -16 60 0l-8 72h-44Z", "#ffb65c") + shape("M-14 -44q14 -6 28 0l-4 76h-20Z", "#ffe2a0"), size);
  const water = band("url(#water)", 400) + shape("M-100 400q120 -56 253 -24t280 -22t267 40v8H-100Z", "#3a2f60") + line("M150 430h70M330 446h120M60 480h110M400 500h170M210 524h90M-60 456h80M560 440h90", "#ffd39a", 5, 'opacity="0.45"');
  const sky = [[140, 170, 1.05], [330, 110, 0.8], [440, 236, 1.25], [252, 268, 0.62], [560, 120, 0.7], [-30, 260, 0.8], [30, 90, 0.5], [640, 280, 0.6], [210, -10, 0.55], [460, -40, 0.7]].map(([x = 0, y = 0, size = 1]) => lantern(x, y, size)).join("");
  return {
    defs: backdropShade([0, "#182457"], [0.55, "#6d4f8c"], [1, "#e58b7b"]) + shade("water", "down", [0, "#b46a7c"], [1, "#2a2b5c"]) + glow("lamp", "#ffc777", 0.75),
    body: backdrop() + blurredLights(8, 18, ["#ffffff"], [-90, 190], [2, 4]) + water + sky + shape("M170 710v-138h260v138Z", "#17163a") + groom(330, 576, 0.62, "#0e0d28") + bride(280, 576, 0.62, "#0e0d28", "#e8d9ea"),
  };
}

function theoDancing() {
  const suit = "#23304a";
  const skin = "#c98a63";
  const limbs = line("M292 356L232 420L262 508M318 356L384 400L436 464", suit, 36) + line("M262 508h-34M436 464l24 -22", "#120c14", 24) + line("M272 236L206 196L166 122M338 238L410 262L446 204", suit, 30);
  const jacket = shape("M262 222q42 -22 84 0l-8 146q-34 14 -68 0Z", suit) + shape("M290 214h32l-16 60Z", "#fff") + shape("M306 226l-20 -11v22ZM306 226l20 -11v22Z", "#e85d4a");
  const head = circle(0, 0, 42, skin) + shape("M-44 -6q-4 -48 46 -48q46 2 40 46q-30 -20 -86 2Z", "#2b1a14") + shape("M-18 14q18 20 36 0Z", "#fff") + line("M-20 -4q6 -8 12 0M8 -4q6 -8 12 0", "#2b1a14", 4);
  return {
    defs: backdropShade([0, "#2a1038"], [1, "#6b2348"]) + shade("beam", "down", [0, "#ffe9b8", 0.75], [1, "#ffe9b8", 0.08]),
    body: backdrop() + blurredLights(18, 36, ["#ffcf7a", "#ff6f91", "#c58bff"], [0, 380], [10, 30]) + shape("M270 -10h60L520 520H80Z", "url(#beam)") + band("#3a1430", 470) + ellipse(300, 520, 230, 48, "#ffd99a", 'opacity="0.5"') + limbs + jacket + circle(162, 112, 17, skin) + circle(450, 194, 17, skin) + put(306, 166, head, 1, -10) + rowOfHeads([[-170, 420], [-60, 430], [20, 406], [560, 430], [650, 406], [770, 424]], "#170a1c"),
  };
}

export const WEDDING_PARTY: Drawings = { 2: underTheLights, 5: dogInBowTie, 6: toast, 9: fireworks, 10: mirrorBall, 14: lanterns, 15: theoDancing };
