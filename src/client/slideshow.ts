const SLIDE_MS = 6000;
const POLL_MS = 20000;
const HIDE_MS = 4000;

const BASE = document.documentElement.dataset.base!;
const imgs = document.querySelectorAll<HTMLImageElement>("#stage img");
const controls = document.getElementById("controls")!;
const emptyNote = document.getElementById("empty")!;
const pauseButton = document.getElementById("pause")!;
const nextButton = document.getElementById("next")!;
const known = new Set<string>();
let loop: string[] = [];
let fresh: string[] = [];
let pos = 0;
let front = 0;
let paused = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let started = false;

async function poll() {
  try {
    const res = await fetch(BASE + "/slideshow/photos", { cache: "no-store" });
    if (!res.ok) return;
    const { ids } = (await res.json()) as { ids: string[] };
    for (const id of ids) {
      if (known.has(id)) continue;
      known.add(id);
      loop.push(id);
      if (started) fresh.push(id);
    }
    if (!started && loop.length) {
      started = true;
      emptyNote.hidden = true;
      advance();
    }
  } catch {}
}

function advance() {
  clearTimeout(timer);
  const id = fresh.length ? fresh.shift() : loop[pos++ % loop.length];
  const back = imgs[1 - front]!;
  back.onload = () => {
    back.classList.add("on");
    imgs[front]!.classList.remove("on");
    front = 1 - front;
  };
  back.src = BASE + "/photos/" + id + "/original";
  if (!paused) timer = setTimeout(advance, SLIDE_MS);
}

function showControls() {
  controls.hidden = false;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    controls.hidden = true;
  }, HIDE_MS);
}

function togglePause() {
  paused = !paused;
  pauseButton.textContent = paused ? "Play" : "Pause";
  if (paused) clearTimeout(timer);
  else if (started) timer = setTimeout(advance, SLIDE_MS);
}

document.addEventListener("click", (e) => {
  if (!controls.contains(e.target as Node)) showControls();
});
document.addEventListener("keydown", (e) => {
  showControls();
  if (e.key === "ArrowRight" && started) advance();
  if (e.key === " ") togglePause();
});
pauseButton.onclick = () => {
  togglePause();
  showControls();
};
nextButton.onclick = () => {
  if (started) advance();
  showControls();
};

async function keepAwake() {
  try {
    if (navigator.wakeLock && document.visibilityState === "visible") await navigator.wakeLock.request("screen");
  } catch {}
}
document.addEventListener("visibilitychange", keepAwake);
document.addEventListener(
  "click",
  () => {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
  },
  { once: true },
);
keepAwake();
poll();
setInterval(poll, POLL_MS);
