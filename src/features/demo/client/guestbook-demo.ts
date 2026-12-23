import { dragged, heardSoFar } from "./_guestbook-demo";
import { find } from "./dom/find";

const section = find<HTMLElement>(document, "section.guestbook");
const desk = find<HTMLElement>(section, ".desk");
const pen = find<HTMLFormElement>(section, ".pen");
const field = find<HTMLInputElement>(pen, "input");
const voice = find<HTMLElement>(section, ".voice");
const seek = find<HTMLInputElement>(voice, "input");

let topmost = 1;

function raise(card: HTMLElement): void {
  topmost += 1;
  card.style.zIndex = String(topmost);
  pen.style.zIndex = String(topmost + 1);
}

function letDrag(card: HTMLElement): void {
  let offset = { x: 0, y: 0 };
  card.addEventListener("pointerdown", (down) => {
    const isOnVoice = down.target instanceof HTMLInputElement;
    if (isOnVoice || down.button !== 0) return;
    card.setPointerCapture(down.pointerId);
    card.classList.add("held");
    raise(card);
    const from = offset;
    const cardEdges = card.getBoundingClientRect();
    const deskEdges = desk.getBoundingClientRect();
    const drag = (move: PointerEvent) => {
      offset = dragged(from, { x: move.clientX - down.clientX, y: move.clientY - down.clientY }, cardEdges, deskEdges);
      card.style.setProperty("--x", `${offset.x}px`);
      card.style.setProperty("--y", `${offset.y}px`);
    };
    card.addEventListener("pointermove", drag);
    card.addEventListener("lostpointercapture", () => {
      card.classList.remove("held");
      card.removeEventListener("pointermove", drag);
    }, { once: true });
  });
}

function pinNote(words: string): void {
  section.querySelector(".yours")?.remove();
  const card = document.createElement("blockquote");
  card.className = "card yours new";
  const note = document.createElement("p");
  note.textContent = words;
  const by = document.createElement("footer");
  by.textContent = "You";
  card.append(note, by);
  pen.before(card);
  raise(card);
  letDrag(card);
}

function listen(): void {
  const { time, share, spoken } = heardSoFar(seek.valueAsNumber, Number(seek.max));
  voice.style.setProperty("--heard", String(share));
  find(voice, ".voice-time").textContent = time;
  seek.setAttribute("aria-valuetext", spoken);
}

pen.addEventListener("submit", (event) => {
  event.preventDefault();
  const words = field.value.trim();
  if (!words) return field.focus();
  pinNote(words);
  field.value = "";
  find(section, ".demo-news").textContent = "Your note is in the guestbook.";
});
seek.addEventListener("input", listen);
// The slider may have been moved before this script loaded.
listen();
for (const card of section.querySelectorAll<HTMLElement>(".card")) letDrag(card);
