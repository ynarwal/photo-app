import { readStored, writeStored } from "../../../../client/_stored";
import { byId } from "../../../../client/dom/find";
import { recentTime } from "../../../../core/comment-format";
import { formatSeconds } from "../_format-seconds";

export type Message =
  | { id: string; guest_name: string; created_at: number; kind: "note"; body: string }
  | { id: string; guest_name: string; created_at: number; kind: "voice"; duration_s: number };

const SPEEDS = [1, 1.5, 2];
const SPEED_KEY = "guestbook-voice-speed";

function savedSpeed(): number {
  const speed = Number(readStored(() => localStorage, SPEED_KEY));
  return SPEEDS.includes(speed) ? speed : 1;
}

type RowContext = { base: string; isHost: boolean; list: HTMLOListElement };

export function setUpRows({ base, isHost, list }: RowContext): (message: Message) => HTMLLIElement {
  let playbackSpeed = savedSpeed();

  function row(message: Message): HTMLLIElement {
    const item = document.createElement("li");
    item.dataset.id = message.id;
    const meta = document.createElement("div");
    meta.className = "meta";
    const who = document.createElement("span");
    who.className = "who";
    who.textContent = message.guest_name;
    const time = document.createElement("time");
    time.dateTime = new Date(message.created_at).toISOString();
    time.textContent = recentTime(message.created_at, Date.now());
    meta.append(who, time);
    if (isHost) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove";
      remove.setAttribute("aria-label", `Delete message from ${message.guest_name}`);
      remove.innerHTML = byId("gb-delete-icon", HTMLTemplateElement).innerHTML;
      meta.append(remove);
    }
    item.append(meta);
    if (message.kind === "note") {
      const body = document.createElement("p");
      body.className = "body";
      body.textContent = message.body;
      item.append(body);
      return item;
    }
    const voice = document.createElement("div");
    voice.className = "voice";
    const audio = document.createElement("audio");
    audio.controls = true;
    audio.preload = "none";
    audio.src = `${base}/${message.id}/audio`;
    audio.setAttribute("aria-label", `Voice message from ${message.guest_name}`);
    const length = document.createElement("span");
    length.className = "len";
    length.textContent = formatSeconds(message.duration_s);
    const speed = document.createElement("button");
    speed.type = "button";
    speed.className = "speed";
    const showSpeed = () => {
      audio.playbackRate = playbackSpeed;
      speed.textContent = `${playbackSpeed}x`;
      speed.setAttribute("aria-label", `Playback speed ${playbackSpeed}x. Change speed`);
    };
    showSpeed();
    speed.addEventListener("click", () => {
      const next = SPEEDS[(SPEEDS.indexOf(playbackSpeed) + 1) % SPEEDS.length] ?? 1;
      playbackSpeed = next;
      writeStored(() => localStorage, SPEED_KEY, String(next));
      for (const other of list.querySelectorAll<HTMLAudioElement>("audio")) other.playbackRate = next;
      for (const button of list.querySelectorAll<HTMLButtonElement>("button.speed")) {
        button.textContent = `${next}x`;
        button.setAttribute("aria-label", `Playback speed ${next}x. Change speed`);
      }
    });
    // Browsers reset the rate when the source loads.
    audio.addEventListener("loadedmetadata", showSpeed);
    voice.append(audio, speed, length);
    item.append(voice);
    return item;
  }
  return row;
}
