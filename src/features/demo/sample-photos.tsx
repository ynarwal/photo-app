type SceneKind = "dusk" | "lights" | "sea" | "peaks" | "petals";
export type SamplePhoto = {
  id: string;
  guest: string;
  album: number | null;
  likes: number;
  starred: boolean;
  scene: SceneKind;
  colors: [string, string, string];
  portrait: boolean;
  people: number;
  comments: { guest_name: string; body: string }[];
};

function sampleId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

export const SAMPLE_PHOTOS: [SamplePhoto, ...SamplePhoto[]] = [
  { id: sampleId(1), guest: "Priya", album: 1, likes: 12, starred: true, scene: "dusk", colors: ["#f6a35b", "#e0566b", "#3b1d4a"], portrait: false, people: 2, comments: [{ guest_name: "Nana Rose", body: "My favourite of the whole day" }, { guest_name: "Leo", body: "Frame this one!" }] },
  { id: sampleId(2), guest: "Sam", album: 2, likes: 8, starred: true, scene: "lights", colors: ["#1a1430", "#ffcf7a", "#ff8a5c"], portrait: false, people: 5, comments: [{ guest_name: "Jordan", body: "Best dance floor ever" }] },
  { id: sampleId(3), guest: "Jordan", album: null, likes: 3, starred: false, scene: "sea", colors: ["#8fd3f4", "#2a7fb8", "#f1d9a7"], portrait: false, people: 0, comments: [] },
  { id: sampleId(4), guest: "Nana Rose", album: 1, likes: 9, starred: false, scene: "petals", colors: ["#f7e4e8", "#e88aa0", "#ffffff"], portrait: true, people: 0, comments: [{ guest_name: "Priya", body: "So pretty" }] },
  { id: sampleId(5), guest: "Leo", album: null, likes: 2, starred: false, scene: "peaks", colors: ["#bcd7f2", "#4f6d8f", "#ffffff"], portrait: true, people: 0, comments: [] },
  { id: sampleId(6), guest: "Priya", album: 2, likes: 5, starred: false, scene: "lights", colors: ["#0f1a2e", "#9fd8ff", "#ffe9a8"], portrait: true, people: 3, comments: [] },
  { id: sampleId(7), guest: "Ana", album: null, likes: 1, starred: false, scene: "dusk", colors: ["#ffd9a0", "#f08a4b", "#2e4a3a"], portrait: false, people: 0, comments: [] },
  { id: sampleId(8), guest: "Sam", album: 1, likes: 4, starred: false, scene: "petals", colors: ["#e9f1e4", "#9cc59a", "#fdf3c4"], portrait: false, people: 0, comments: [] },
  { id: sampleId(9), guest: "Jordan", album: null, likes: 6, starred: true, scene: "sea", colors: ["#ffb38a", "#5a4a8a", "#d9b48f"], portrait: false, people: 2, comments: [{ guest_name: "Ana", body: "That sky!" }] },
  { id: sampleId(10), guest: "Leo", album: 2, likes: 2, starred: false, scene: "lights", colors: ["#20112a", "#ff9ecf", "#ffd27a"], portrait: false, people: 4, comments: [] },
  { id: sampleId(11), guest: "Nana Rose", album: 1, likes: 7, starred: false, scene: "dusk", colors: ["#fbc2a4", "#c45d7c", "#2a2340"], portrait: true, people: 2, comments: [] },
  { id: sampleId(12), guest: "Ana", album: null, likes: 0, starred: false, scene: "peaks", colors: ["#ffcfa8", "#7a5c7e", "#fff4e6"], portrait: false, people: 0, comments: [] },
  { id: sampleId(13), guest: "Priya", album: 2, likes: 3, starred: false, scene: "petals", colors: ["#fff1d6", "#f4b942", "#e85d4a"], portrait: true, people: 0, comments: [] },
  { id: sampleId(14), guest: "Sam", album: null, likes: 1, starred: false, scene: "sea", colors: ["#cbe9f7", "#3e9cc4", "#efe1c0"], portrait: true, people: 1, comments: [] },
  { id: sampleId(15), guest: "Jordan", album: 2, likes: 10, starred: false, scene: "lights", colors: ["#1c1020", "#ffb45c", "#fff0c2"], portrait: false, people: 6, comments: [{ guest_name: "Sam", body: "Who taught Theo to dance?" }, { guest_name: "Priya", body: "Nobody, clearly" }] },
];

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
