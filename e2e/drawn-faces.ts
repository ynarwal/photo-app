import { type Browser } from "@playwright/test";

// Two computer-drawn people for running the real face models. The models find both faces, score Ana against herself at about 0.98 and Ana against Ben at about 0.26.
type Person = { skin: string; hair: string; iris: string; lips: string; eyeGap: number; eyeY: number; nose: number; mouth: number; jaw: number; brow: number; glasses: boolean };

export const ANA: Person = { skin: "#f5d5c5", hair: "#d0a040", iris: "#3a8a4a", lips: "#d07080", eyeGap: 60, eyeY: 200, nose: 0, mouth: 18, jaw: -40, brow: -6, glasses: false };
export const BEN: Person = { skin: "#8a5a3a", hair: "#111111", iris: "#3a2210", lips: "#7a3a3a", eyeGap: 40, eyeY: 230, nose: 30, mouth: 45, jaw: 40, brow: 8, glasses: true };

type Shot = { size: number; background: string; shiftX: number };

function eye(p: Person, x: number): string {
  const y = p.eyeY;
  return `
    <ellipse cx="${x}" cy="${y}" rx="22" ry="11" fill="#f4f1ec"/>
    <circle cx="${x}" cy="${y}" r="9" fill="${p.iris}"/>
    <circle cx="${x}" cy="${y}" r="4" fill="#111"/>
    <circle cx="${x + 3}" cy="${y - 3}" r="2" fill="#fff"/>
    <path d="M${x - 24} ${y} Q${x} ${y - 16} ${x + 24} ${y}" stroke="#3a2a20" stroke-width="2.5" fill="none"/>
    <path d="M${x - 26} ${y - 24 - p.brow} Q${x} ${y - 36 - p.brow} ${x + 26} ${y - 22 - p.brow}" stroke="${p.hair}" stroke-width="7" fill="none" stroke-linecap="round"/>`;
}

function glasses(p: Person): string {
  const [y, g] = [p.eyeY, p.eyeGap];
  return `<g fill="none" stroke="#111" stroke-width="7">
    <rect x="${240 - g - 34}" y="${y - 24}" width="68" height="48" rx="10"/>
    <rect x="${240 + g - 34}" y="${y - 24}" width="68" height="48" rx="10"/>
    <path d="M${240 - g + 34} ${y - 4} L${240 + g - 34} ${y - 4}"/>
  </g>`;
}

function svg(p: Person, shot: Shot): string {
  const [y, j] = [p.eyeY, p.jaw];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${shot.size}" height="${shot.size}" viewBox="0 0 480 480">
  <defs>
    <radialGradient id="skin" cx="50%" cy="40%" r="60%"><stop offset="80%" stop-color="${p.skin}"/><stop offset="100%" stop-color="#000" stop-opacity="0.5"/></radialGradient>
    <linearGradient id="nose" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity="0.25"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="480" height="480" fill="${shot.background}"/>
  <g transform="translate(${shot.shiftX} 0)">
    <rect x="200" y="330" width="80" height="120" fill="${p.skin}"/>
    <ellipse cx="240" cy="215" rx="${120 + j / 2}" ry="150" fill="${p.hair}"/>
    <ellipse cx="240" cy="240" rx="${100 + j / 3}" ry="130" fill="url(#skin)"/>
    ${eye(p, 240 - p.eyeGap)}${eye(p, 240 + p.eyeGap)}
    <path d="M236 ${y + 10} L${230 - p.nose / 4} ${y + 50 + p.nose} Q240 ${y + 60 + p.nose} ${250 + p.nose / 4} ${y + 50 + p.nose}" fill="url(#nose)" stroke="#5a3a2a" stroke-opacity="0.5" stroke-width="2"/>
    <path d="M${240 - p.mouth} ${y + 95} Q240 ${y + 85} ${240 + p.mouth} ${y + 95} Q240 ${y + 115} ${240 - p.mouth} ${y + 95}" fill="${p.lips}"/>
    <path d="M${240 - p.mouth} ${y + 95} L${240 + p.mouth} ${y + 95}" stroke="#5a1a20" stroke-width="2"/>
    ${p.glasses ? glasses(p) : ""}
    <path d="M${140 - j / 3} 200 Q240 60 ${340 + j / 3} 200 Q300 120 240 125 Q180 120 ${140 - j / 3} 200" fill="${p.hair}"/>
  </g>
</svg>`;
}

// A PNG of the person, drawn by the browser on a page of its own.
export async function drawFace(browser: Browser, person: Person, shot: Shot): Promise<Buffer> {
  const page = await browser.newPage();
  try {
    await page.setContent(`<body style="margin:0">${svg(person, shot)}</body>`);
    return await page.locator("svg").screenshot();
  } finally {
    await page.close();
  }
}
