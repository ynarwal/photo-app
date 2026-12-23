// Every part is markup that is ready to print. The letter is ordinary text outside the button, so a screen reader always reads it.
type Present = { shots: string; from: string; title: string; note: string };

const BOW = `<img class="bow" src="/e/demo/scenes/bow.svg" alt="">`;

// A wrapped box that opens on photos and a letter. Without a script it stands open.
export function present({ shots, from, title, note }: Present): string {
  return `<div class="present">
<div class="shots" aria-hidden="true">${shots}</div>
<div class="pack" aria-hidden="true"><span class="floor"></span><span class="box"></span><span class="lid">${BOW}</span><span class="tag"><span>From <b>${from}</b></span></span></div>
<div class="letter"><p class="letter-title">${title}</p><p class="letter-note">${note}</p></div>
<button type="button" class="wrapping" data-needs-script hidden aria-label="Open the present"></button>
</div>`;
}
