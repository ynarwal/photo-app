import { AMBER, CREAM, PINK, bouquet, box, circle, confetti, ellipse, glow, leaf, line, pick, repeat, rose, seeded, shade, shadowOnGround, shape, stringOfLights, type Drawing } from "./brush";

type Scene = Drawing & { width: number; height: number };

function signOnATable(): Scene {
  const garland = line("M-10 70Q160 150 320 74T610 64", "#5f8a66", 5) + repeat(26, (i) => leaf(-10 + i * 24, 90 + Math.sin(i / 2.6) * 26, 44, i % 2 ? 60 : 116, i % 3 ? "#7ea57c" : "#5f8a66")) + rose(120, 116, 22, PINK) + rose(300, 84, 24, AMBER) + rose(470, 74, 20, CREAM);
  const table = box(0, 600, 600, 160, "url(#wood)") + box(0, 600, 600, 8, "#c08a6a") + line("M0 668h600M0 720h600", "#5d3724", 3, 'opacity="0.4"');
  const vase = shadowOnGround(104, 650, 86, 14) + bouquet(98, 520, 0.86, -4) + shape("M56 512h86q-12 26 -2 60q8 46 -6 78h-70q-14 -32 -6 -78q10 -34 -2 -60Z", "url(#vase)");
  const candle = shadowOnGround(520, 662, 60, 11) + circle(520, 520, 90, "url(#flame)") + box(492, 560, 56, 102, "#fffaf0", 7) + ellipse(520, 562, 28, 7, "#f3e2c4") + line("M520 560v-14", "#4a3a2a", 4) + shape("M520 550q-15 -18 0 -46q15 28 0 46Z", "#ffb43c") + shape("M520 548q-7 -10 0 -24q7 14 0 24Z", "#fff2c0");
  return {
    width: 600, height: 760,
    defs: shade("wall", "down", [0, "#dfe7dc"], [1, "#b9ccbb"]) + shade("wood", "down", [0, "#a9714f"], [1, "#7c4c34"]) + glow("flame", "#ffd58a") + shade("vase", "across", [0, "#cfe3e6"], [0.5, "#f2fafa"], [1, "#a9c9ce"]),
    body: box(0, 0, 600, 760, "url(#wall)") + shape("M0 0H420L120 560H0Z", "#fff", 'opacity="0.22"') + garland + table + vase + candle,
  };
}

function partyAtNight(): Scene {
  const random = seeded(5);
  const lights = repeat(34, (i) => circle(random() * 600, 220 + random() * 500, 10 + random() * 24, pick(["#ffcf7a", "#ff8a5c", "#ff6f91"], i % 3), `opacity="${(0.25 + random() * 0.5).toFixed(2)}"`));
  return {
    width: 600, height: 760,
    defs: shade("night", "down", [0, "#101338"], [0.6, "#43285a"], [1, "#a5505a"]) + glow("bulb", "#ffc86b", 0.75),
    body: box(0, 0, 600, 760, "url(#night)") + `<g filter="url(#soft)">${lights}</g>` + stringOfLights([-20, 60], [620, 60], 60, 15) + stringOfLights([-20, 190], [640, 140], 80, 13),
  };
}

function confettiInTheAir(): Scene {
  return {
    width: 600, height: 760,
    defs: shade("day", "down", [0, "#ffe3c9"], [1, "#f6b8a0"]),
    body: box(0, 0, 600, 760, "url(#day)") + circle(300, 380, 300, "#fff", 'opacity="0.2"') + circle(300, 380, 200, "#fff", 'opacity="0.2"') + confetti(90, 90, [0, 600], [0, 760]),
  };
}

const RIBBON = "#d9483b";
const RIBBON_FOLD = "#a8301f";

function wrappingPaper(): Scene {
  return {
    width: 600, height: 600,
    defs: shade("paper", "down", [0, "#fdf1e2"], [1, "#f7dfc8"]),
    body: box(0, 0, 600, 600, "url(#paper)") + confetti(91, 110, [0, 600], [0, 600]),
  };
}

function ribbon(): Scene {
  return { width: 54, height: 270, defs: "", body: box(0, 0, 54, 270, RIBBON) };
}

function bow(): Scene {
  const loops = shape("M60 50C40 52 6 46 5 24 4 4 34 2 60 46Z", RIBBON) + shape("M60 50c20 2 54-4 55-26C116 4 86 2 60 46Z", RIBBON);
  const folds = shape("M56 45C40 43 18 38 18 25c0-10 18-10 38 20Z", RIBBON_FOLD) + shape("M64 45c16-2 38-7 38-20 0-10-18-10-38 20Z", RIBBON_FOLD);
  return { width: 120, height: 55, defs: "", body: loops + folds + box(51, 38, 18, 17, RIBBON, 4) };
}

function guestbookTable(): Scene {
  const weave = line(repeat(19, (i) => `M${i * 50} 0V640M0 ${i * 50}H900`), "#fff", 3, 'opacity="0.1"');
  const pen = `<g transform="translate(700 560) rotate(-24)">${line("M0 10h190", "#000", 16, 'opacity="0.18"')}${line("M0 0h190", "#23304a", 16)}${box(118, -8, 18, 17, "#e8cd8d")}${shape("M-8 -7L-34 0L-8 7Z", "#e8cd8d")}</g>`;
  return {
    width: 900, height: 640,
    defs: shade("cloth", "down", [0, "#7f9a86"], [1, "#5f7b68"]),
    body: box(0, 0, 900, 640, "url(#cloth)") + weave + bouquet(850, 40, 1.1, 205) + bouquet(30, 620, 0.9, 30) + pen,
  };
}

export const SCENES = new Map<string, () => Scene>([["table", signOnATable], ["party", partyAtNight], ["confetti", confettiInTheAir], ["guestbook", guestbookTable], ["wrapping", wrappingPaper], ["ribbon", ribbon], ["bow", bow]]);
