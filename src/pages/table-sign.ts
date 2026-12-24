// The sign guests scan. `name`, `code` and `frame`, which is drawn around the code, are HTML.
export function tableSign(name: string, code: string, frame = ""): string {
  return `<div class="sign">${name}<div class="sign-code"><div data-code>${code}</div>${frame}</div><p>Scan to add your photos</p></div>`;
}

export const TABLE_SIGN_CSS = `
.sign { position: absolute; left: 50%; bottom: 84px; box-sizing: border-box; width: 190px; padding: 22px 16px 16px; border-radius: var(--radius-button); background: var(--print-white); box-shadow: 0 22px 26px -12px rgba(60, 30, 15, 0.5); color: #1b1b1b; text-align: center; transform: translateX(-50%); }
.sign b { display: block; font: 300 28px/1.04 var(--font-display); overflow-wrap: anywhere; text-wrap: balance; }
.sign-code { width: 112px; margin: 14px auto 12px; line-height: 0; }
.sign-code :is(svg, img) { width: 100%; height: auto; shape-rendering: crispEdges; }
.sign p { margin: 0; font: 600 13px/1.3 var(--font); }`;
