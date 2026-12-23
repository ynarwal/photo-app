import { codeProgress, emailProgress, photosDeveloped } from "./_sign-in-wall";

const wall = document.querySelector<HTMLElement>(".wall");
const email = document.querySelector<HTMLInputElement>('.signin input[type="email"]');
const code = document.querySelector<HTMLInputElement>('.signin input[name="code"]');

if (!wall) throw new Error("The sign-in page has no wall of photos");
const tiles = [...wall.querySelectorAll<HTMLElement>("[data-turn]")];
const from = Number(wall.dataset.from);
const to = Number(wall.dataset.to);

function develop(progress: number): void {
  const count = photosDeveloped(from, to, progress);
  for (const tile of tiles) tile.classList.toggle("developed", Number(tile.dataset.turn) < count);
}

function follow(field: HTMLInputElement | null, progressOf: (field: HTMLInputElement) => number): void {
  if (!field) return;
  const update = () => develop(progressOf(field));
  field.addEventListener("input", update);
  update();
}

follow(email, (field) => emailProgress(field.value, field.validity.valid));
follow(code, (field) => codeProgress(field.value));
