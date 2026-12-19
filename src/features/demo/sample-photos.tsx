import type { SamplePhoto } from "./sample-kinds";

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

function person(x: number, base: number, scale: number, fill: string): string {
  const head = `<circle cx="${x}" cy="${base - 170 * scale}" r="${38 * scale}" fill="${fill}"/>`;
  const body = `<path d="M${x - 70 * scale} ${base}Q${x - 70 * scale} ${base - 120 * scale} ${x} ${base - 120 * scale}Q${x + 70 * scale} ${base - 120 * scale} ${x + 70 * scale} ${base}Z" fill="${fill}"/>`;
  return head + body;
}

function crowd(count: number, width: number, height: number, fill: string, random: () => number): string {
  let out = "";
  for (let i = 0; i < count; i++) {
    const x = ((i + 0.5) / count) * width + (random() - 0.5) * 60;
    out += person(x, height + 10, 1.1 + random() * 0.6, fill);
  }
  return out;
}

function scene(photo: SamplePhoto, width: number, height: number): string {
  const [a, b, c] = photo.colors;
  const random = seeded(Number(photo.id.slice(-4)) * 7919);
  const backdrop = (top: string, bottom: string, blur: number) =>
    `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient><filter id="f"><feGaussianBlur stdDeviation="${blur}"/></filter></defs><rect width="${width}" height="${height}" fill="url(#g)"/>`;
  const sky = backdrop(a, b, width / 90);
  if (photo.scene === "dusk") {
    const hills = [0.62, 0.72, 0.84]
      .map((level, i) => `<path d="M0 ${height * level}Q${width * (0.3 + i * 0.1)} ${height * (level - 0.12)} ${width} ${height * (level + 0.02)}V${height}H0Z" fill="${c}" opacity="${0.55 + i * 0.2}"/>`)
      .join("");
    const sun = `<circle cx="${width * 0.68}" cy="${height * 0.5}" r="${width * 0.09}" fill="#fff3d1" opacity="0.9"/>`;
    const couple = photo.people ? person(width * 0.42, height + 10, height / 420, c) + person(width * 0.55, height + 10, height / 460, c) : "";
    return sky + sun + hills + couple;
  }
  if (photo.scene === "lights") {
    let bulbs = "";
    for (let i = 0; i < 46; i++) {
      const colour = i % 3 === 0 ? c : b;
      bulbs += `<circle cx="${random() * width}" cy="${random() * height * 0.7}" r="${10 + random() * width * 0.04}" fill="${colour}" opacity="${0.35 + random() * 0.5}"/>`;
    }
    return `${backdrop("#000000", a, width / 90)}<g filter="url(#f)">${bulbs}</g>${crowd(photo.people, width, height, "#07060a", random)}`;
  }
  if (photo.scene === "sea") {
    const horizon = height * 0.55;
    const sea = `<rect y="${horizon}" width="${width}" height="${height - horizon}" fill="${b}"/><rect y="${horizon}" width="${width}" height="6" fill="#ffffff" opacity="0.35"/>`;
    const glow = `<ellipse cx="${width * 0.5}" cy="${horizon + 60}" rx="${width * 0.05}" ry="${height * 0.12}" fill="#fff6dc" opacity="0.4" filter="url(#f)"/><circle cx="${width * 0.5}" cy="${horizon - height * 0.12}" r="${width * 0.07}" fill="#fff6dc" opacity="0.85"/>`;
    const sand = `<path d="M0 ${height * 0.82}Q${width * 0.5} ${height * 0.76} ${width} ${height * 0.86}V${height}H0Z" fill="${c}"/>`;
    const people = photo.people ? crowd(photo.people, width * 0.5, height, "#1d1a24", random).replace(/<(circle|path) /g, `<$1 transform="translate(${width * 0.25} 0)" `) : "";
    return `${backdrop(a, "#ffffff", width / 60)}${glow}${sea}${sand}${people}`;
  }
  if (photo.scene === "peaks") {
    const peak = (x: number, top: number, span: number, fill: string) =>
      `<path d="M${x - span} ${height}L${x} ${top}L${x + span} ${height}Z" fill="${fill}"/><path d="M${x - span * 0.22} ${top + (height - top) * 0.22}L${x} ${top}L${x + span * 0.22} ${top + (height - top) * 0.22}L${x + span * 0.08} ${top + (height - top) * 0.18}L${x - span * 0.06} ${top + (height - top) * 0.25}Z" fill="${c}"/>`;
    return sky + peak(width * 0.3, height * 0.32, width * 0.5, b) + peak(width * 0.75, height * 0.42, width * 0.45, b) + `<rect y="${height * 0.86}" width="${width}" height="${height * 0.14}" fill="#2f3b33"/>`;
  }
  if (photo.scene === "balloons") {
    const balloon = (i: number) => {
      const x = width * (0.1 + (0.8 * (i + 0.5)) / 9) + (random() - 0.5) * width * 0.08;
      const y = height * (0.14 + random() * 0.42);
      const radius = width * (0.05 + random() * 0.035);
      const string = `<path d="M${x} ${y + radius * 1.2}Q${x + radius} ${height * 0.8} ${width * 0.5} ${height * 1.02}" fill="none" stroke="#ffffff" stroke-width="3" opacity="0.6"/>`;
      const body = `<ellipse cx="${x}" cy="${y}" rx="${radius}" ry="${radius * 1.2}" fill="${[b, c, "#ffffff"][i % 3]}"/><ellipse cx="${x - radius * 0.35}" cy="${y - radius * 0.45}" rx="${radius * 0.16}" ry="${radius * 0.3}" fill="#ffffff" opacity="0.5"/>`;
      return { string, body };
    };
    const balloons = Array.from({ length: 9 }, (_, i) => balloon(i));
    const people = crowd(photo.people, width, height, "#2b2430", random);
    return `${backdrop(a, "#ffffff", width / 90)}${balloons.map((each) => each.string).join("")}${balloons.map((each) => each.body).join("")}${people}`;
  }
  if (photo.scene === "candles") {
    const top = height * 0.58;
    const left = width * 0.22;
    const cakeWidth = width * 0.56;
    const cake = `<rect x="${left}" y="${top}" width="${cakeWidth}" height="${height * 0.3}" rx="18" fill="${b}"/><rect x="${left}" y="${top + height * 0.13}" width="${cakeWidth}" height="${height * 0.03}" fill="#ffffff" opacity="0.7"/><ellipse cx="${width / 2}" cy="${height * 0.89}" rx="${width * 0.36}" ry="${height * 0.025}" fill="#ffffff" opacity="0.5"/>`;
    const candles = Array.from({ length: 7 }, (_, i) => {
      const x = left + (cakeWidth * (i + 0.5)) / 7;
      return `<circle cx="${x}" cy="${top - height * 0.13}" r="${width * 0.06}" fill="${c}" opacity="0.35" filter="url(#f)"/><rect x="${x - 6}" y="${top - height * 0.1}" width="12" height="${height * 0.1}" fill="#ffffff"/><ellipse cx="${x}" cy="${top - height * 0.13}" rx="9" ry="${height * 0.025}" fill="${c}"/>`;
    }).join("");
    return `${backdrop(a, "#000000", width / 40)}${crowd(photo.people, width, height * 0.66, "#0b0709", random)}${candles}${cake}`;
  }
  if (photo.scene === "rooftops") {
    const sun = `<circle cx="${width * 0.74}" cy="${height * 0.24}" r="${width * 0.07}" fill="#fff6dc" opacity="0.9"/>`;
    const row = (level: number, size: number, opacity: number) =>
      Array.from({ length: Math.ceil(width / size) + 1 }, (_, i) => {
        const x = i * size - size * random() * 0.3;
        const y = height * level + (random() - 0.5) * height * 0.09;
        const panes = [0.22, 0.6].map((at) => `<rect x="${x + size * at}" y="${y + size * 0.3}" width="${size * 0.16}" height="${size * 0.26}" fill="${b}" opacity="0.45"/>`).join("");
        return `<g opacity="${opacity}"><rect x="${x}" y="${y}" width="${size}" height="${height}" fill="${c}"/><path d="M${x - size * 0.06} ${y + 2}L${x + size * 0.5} ${y - size * 0.32}L${x + size * 1.06} ${y + 2}Z" fill="${b}"/>${panes}</g>`;
      }).join("");
    return `${backdrop(a, "#ffffff", width / 90)}${sun}${row(0.5, width * 0.12, 0.55)}${row(0.64, width * 0.16, 0.8)}${row(0.8, width * 0.22, 1)}`;
  }
  if (photo.scene === "bunting") {
    const line = (y: number) => {
      const dip = height * 0.1;
      const flags = Array.from({ length: 11 }, (_, i) => {
        const t = (i + 0.5) / 11;
        const x = width * t;
        const top = y + 4 * dip * t * (1 - t);
        const half = width * 0.032;
        return `<path d="M${x - half} ${top}H${x + half}L${x} ${top + half * 2.2}Z" fill="${[c, "#ffffff", b][i % 3]}"/>`;
      }).join("");
      return `<path d="M0 ${y}Q${width / 2} ${y + 2 * dip} ${width} ${y}" fill="none" stroke="#ffffff" stroke-width="4"/>${flags}`;
    };
    const lawn = `<path d="M0 ${height * 0.68}Q${width * 0.5} ${height * 0.62} ${width} ${height * 0.7}V${height}H0Z" fill="${b}"/>`;
    return `${backdrop(a, "#ffffff", width / 90)}${lawn}${line(height * 0.1)}${line(height * 0.27)}${crowd(photo.people, width, height, "#2f3a33", random)}`;
  }
  const petals: string[] = [];
  for (let i = 0; i < 38; i++) {
    const x = random() * width;
    const y = random() * height;
    const size = 18 + random() * width * 0.035;
    petals.push(`<ellipse cx="${x}" cy="${y}" rx="${size}" ry="${size * 0.55}" transform="rotate(${Math.round(random() * 180)} ${x} ${y})" fill="${i % 4 === 0 ? c : b}" opacity="${0.55 + random() * 0.4}"/>`);
  }
  const blurred = petals.slice(0, petals.length / 2).join("");
  return `${backdrop(a, a, width / 90)}<g filter="url(#f)" opacity="0.6">${blurred}</g>${petals.join("")}`;
}

export function samplePhotoSvg(photo: SamplePhoto): string {
  const width = photo.portrait ? 900 : 1200;
  const height = photo.portrait ? 1200 : 900;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${scene(photo, width, height)}</svg>`;
}

const MARBLE = "#ece7dd";
const SHADE = "#cdc5b7";
const CREASE = "#a79f90";

function curls(): string {
  const spots = [[560, 150, 17], [568, 124, 18], [590, 108, 19], [616, 108, 19], [636, 124, 18], [643, 150, 17], [603, 126, 22]];
  return spots.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join("");
}

function grapes(x: number, y: number): string {
  const spots = [[-16, 0], [0, 0], [16, 0], [-8, 14], [8, 14], [0, 28]];
  return spots.map(([dx = 0, dy = 0]) => `<circle cx="${x + dx}" cy="${y + dy}" r="10"/>`).join("");
}

const GARDEN = `<rect width="1200" height="900" fill="#f6cf9f"/><circle cx="930" cy="250" r="78" fill="#fff3d1"/>
<path d="M0 470Q150 380 300 450T620 440T930 450T1200 420V900H0Z" fill="#5d8a6c"/>
<path d="M0 610Q170 520 350 600T720 590T1200 570V900H0Z" fill="#3f6b55"/>
<path d="M0 800H1200V900H0Z" fill="#2c4d3e"/>`;

const PLINTH = `<path d="M478 772H722V800H700V900H500V800H478Z" fill="${SHADE}"/><path d="M478 772H722V786H478Z" fill="${MARBLE}"/>`;

const FIGURE = `<g stroke-linecap="round" stroke-linejoin="round" fill="none">
<path d="M520 290Q462 238 452 168" stroke="${SHADE}" stroke-width="42"/>
<path d="M684 296Q738 372 702 452" stroke="${SHADE}" stroke-width="42"/>
<path d="M638 520Q660 590 654 640Q650 690 662 742" stroke="${SHADE}" stroke-width="60"/>
<path d="M566 520Q558 640 564 750" stroke="${MARBLE}" stroke-width="64"/>
</g>
<path d="M534 738Q528 760 504 772H596V738Z" fill="${MARBLE}"/><path d="M632 738V772H722Q700 758 691 738Z" fill="${SHADE}"/>
<path d="M582 205H624V262H582Z" fill="${SHADE}"/>
<path d="M584 250Q520 256 500 292Q512 350 538 400Q546 440 530 500Q530 546 600 552Q670 546 670 500Q654 440 666 400Q694 350 704 292Q686 256 622 250Z" fill="${MARBLE}"/>
<path d="M666 400Q694 350 704 292Q690 264 660 255Q672 330 640 400Q626 460 640 542Q670 530 670 500Q654 440 666 400Z" fill="${SHADE}"/>
<path d="M532 336Q566 358 598 336Q632 358 662 334M600 350V452M572 470Q600 484 628 470" fill="none" stroke="${CREASE}" stroke-width="4" stroke-linecap="round"/>
<circle cx="600" cy="436" r="4" fill="${CREASE}"/>
<ellipse cx="602" cy="168" rx="38" ry="48" fill="${MARBLE}"/><path d="M614 121Q640 132 640 168Q638 206 606 216Q626 170 614 121Z" fill="${SHADE}"/>
<path d="M582 168h10M610 168h10M588 192Q602 202 616 190" fill="none" stroke="${CREASE}" stroke-width="4" stroke-linecap="round"/>
<g fill="${SHADE}">${curls()}</g>
<path d="M420 96H486Q484 138 453 142Q422 138 420 96Z" fill="${MARBLE}"/><path d="M448 140H458V164H448Z" fill="${MARBLE}"/>
<g fill="${MARBLE}" stroke="${CREASE}" stroke-width="2">${grapes(702, 464)}</g>
<path d="M600 496C580 486 560 496 566 516C552 526 566 546 580 542C586 556 600 566 600 572C600 566 614 556 620 542C634 546 648 526 634 516C640 496 620 486 600 496Z" fill="#8fbf6a"/>
<path d="M600 504V562M600 524L582 516M600 524L618 516M600 542L588 536M600 542L612 536" fill="none" stroke="#2c4d3e" stroke-width="3" stroke-linecap="round"/>`;

// Drawn once as a symbol, so each picture of the statue is only a reference to it.
export const STATUE_SYMBOL = `<svg width="0" height="0" aria-hidden="true" style="position: absolute"><symbol id="statue" viewBox="0 0 1200 900">${GARDEN}${PLINTH}${FIGURE}</symbol></svg>`;

export function statue(fit: "cropped" | "whole"): string {
  return `<svg class="statue" viewBox="0 0 1200 900" preserveAspectRatio="xMidYMid ${fit === "cropped" ? "slice" : "meet"}" aria-hidden="true"><use href="#statue"/></svg>`;
}
