import { clientScriptUrl } from "../../core/client-scripts";
import { photoCount, trusted } from "../../core/html";
import type { EventRow } from "../../core/event";
import type { Book } from "../photo-book";
import type { Card, Shelf as ShelfCards } from "./shelf";

export const PEOPLE_AT_FIRST = 12;

export const ALBUMS_CSS = `
#albums { display: none; }
body.albums-open #albums { display: block; max-width: calc(var(--photos) + 2 * var(--space-md)); margin: 0 auto; padding: 0 var(--space-md) var(--space-xl); }
body.albums-open :is(#grid, #empty, #empty-mine, #chips, #highlights-note, #new-photos, #digest, #filter-btn, #select-toggle, .welcome, .event-cover) { display: none; }
#albums .shelf-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); min-height: 44px; }
#albums h2 { margin: 0; font: 600 20px/1.25 var(--font); }
#albums .shelf-head button { width: auto; margin: 0; }
#albums ul { list-style: none; margin: var(--space-sm) 0 var(--space-xl); padding: 0; display: grid; }
#albums .stacks { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-lg) var(--space-md); }
#albums .people { grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: var(--space-md) var(--space-sm); }
#albums .people:not(.all) li:nth-child(n + ${PEOPLE_AT_FIRST + 1}) { display: none; }
#albums .card { display: block; width: 100%; min-height: 44px; margin: 0; padding: 0; border: 0; border-radius: var(--radius-control); background: none; color: var(--fg); text-align: left; -webkit-tap-highlight-color: transparent; }
#albums .stacks :is(.name, .n) { padding: 0 7%; }
#albums .people .card { text-align: center; }
#albums .card:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
#albums .card .name { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 600 15px/1.4 var(--font); }
#albums .people .name { font-size: 13px; }
#albums .card .n { display: block; color: var(--faint); font: 500 12px/1.4 var(--mono); font-variant-numeric: tabular-nums; }
#albums .stack { display: block; position: relative; aspect-ratio: 1; margin-bottom: var(--space-sm); }
#albums .print { position: absolute; inset: 7%; width: 86%; height: 86%; box-sizing: border-box; border: 4px solid var(--print-white); background: var(--surface-2); object-fit: cover; box-shadow: var(--shadow-1); transition: transform var(--dur-base) var(--ease); }
#albums .print:nth-child(1) { z-index: 2; }
#albums .print:nth-child(2) { z-index: 1; transform: rotate(-5deg); }
#albums .print:nth-child(3) { transform: rotate(4deg); }
#albums .face { display: block; width: 72px; height: 72px; margin: 0 auto var(--space-xs); border-radius: 50%; background: var(--surface-2); object-fit: cover; }
#albums .made { display: block; margin-bottom: var(--space-xl); color: var(--fg); text-decoration: none; }
#albums .made:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
#albums .made img { display: block; width: 100%; aspect-ratio: 4 / 3; max-height: 60vh; object-fit: cover; background: var(--surface-2); }
#albums .made .title { display: block; margin-top: var(--space-md); font: 300 40px/1 var(--font-display); }
#albums .made .about { display: block; margin-top: var(--space-sm); color: var(--muted); font: 400 15px/1.5 var(--font); }
#albums .card[aria-busy="true"] { cursor: progress; }
@media (prefers-reduced-motion: no-preference) {
  #albums .card:is(:active, [aria-busy="true"]) .print:nth-child(2) { transform: rotate(-10deg) translateX(-6%); }
  #albums .card:is(:active, [aria-busy="true"]) .print:nth-child(3) { transform: rotate(9deg) translateX(6%); }
  #albums .people .card:active .face { transform: scale(0.96); }
}
@media (prefers-reduced-motion: no-preference) and (hover: hover) {
  #albums .card:hover .print:nth-child(2) { transform: rotate(-9deg) translateX(-5%); }
  #albums .card:hover .print:nth-child(3) { transform: rotate(8deg) translateX(5%); }
}
@media (prefers-reduced-motion: reduce) { #albums .print { transition: none; } #albums .card:active { opacity: 0.8; } }
@media (min-width: 600px) { #albums .stacks { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (min-width: 900px) { #albums .stacks { grid-template-columns: repeat(5, minmax(0, 1fr)); } }
`;

function caption({ show, photos, isChallenge }: Card): string {
  if (show === "liked") return "Most likes first";
  return isChallenge ? `Challenge · ${photoCount(photos)}` : photoCount(photos);
}

function AlbumCard({ token, card }: { token: string; card: Card }) {
  return (
    <li>
      <button type="button" class="card" data-show={card.show} data-ref={card.ref}>
        <span class="stack">
          {card.prints.length === 0 ? <span class="print"></span> : null}
          {card.prints.map((id) => (
            <img class="print" src={`/e/${token}/photos/${id}/thumb`} alt="" decoding="async" draggable={false} />
          ))}
        </span>
        <span class="name">{card.name}</span>
        <span class="n">{caption(card)}</span>
      </button>
    </li>
  );
}

function PersonCard({ token, card }: { token: string; card: Card }) {
  return (
    <li>
      <button type="button" class="card" data-show={card.show} data-ref={card.ref}>
        {card.prints.map((id) => (
          <img class="face" src={`/e/${token}/photos/${id}/thumb`} alt="" loading="lazy" decoding="async" draggable={false} />
        ))}
        <span class="name">{card.name}</span>
        <span class="n">{photoCount(card.photos)}</span>
      </button>
    </li>
  );
}

function MadeAlbum({ event, book }: { event: EventRow; book: Book }) {
  return (
    <a class="made" href={`/e/${event.share_token}/album`}>
      <img src={`/e/${event.share_token}/photos/${book.cover.id}/display`} alt="" decoding="async" />
      <span class="title">The album</span>
      <span class="about">
        {photoCount(book.used)} in {book.chapters.length} {book.chapters.length === 1 ? "chapter" : "chapters"}, chosen and laid out for you
      </span>
    </a>
  );
}

type ShelfProps = { event: EventRow; book: Book | null; shelf: ShelfCards; isHost: boolean };

export function Shelf({ event, book, shelf, isHost }: ShelfProps) {
  const { albums, people } = shelf;
  const token = event.share_token;
  return (
    <>
      {book ? <MadeAlbum event={event} book={book} /> : null}
      {albums.length > 0 || isHost ? (
        <>
          <div class="shelf-head">
            <h2>Albums</h2>
            {isHost ? (
              <button type="button" class="secondary" data-new-album>
                New album
              </button>
            ) : null}
          </div>
          {albums.length === 0 ? <p class="hint">Make an album for a part of the day, such as the ceremony or the speeches.</p> : null}
          <ul class="stacks">
            {albums.map((card) => (
              <AlbumCard token={token} card={card} />
            ))}
          </ul>
        </>
      ) : null}
      {people.length > 0 ? (
        <>
          <div class="shelf-head">
            <h2>People</h2>
            {people.length > PEOPLE_AT_FIRST ? (
              <button type="button" class="secondary" data-all-people>
                Show all {people.length}
              </button>
            ) : null}
          </div>
          <ul class="people">
            {people.map((card) => (
              <PersonCard token={token} card={card} />
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}

export function AlbumsTab() {
  return (
    <button type="button" class="tab needs-photos" id="albums-tab" aria-pressed="false" aria-controls="albums">
      Albums
    </button>
  );
}

const OPEN_FROM_HASH = trusted('if (location.hash === "#albums") document.body.classList.add("albums-open");');

export function Albums({ token }: { token: string }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: OPEN_FROM_HASH }} />
      <section id="albums" aria-label="Albums" data-token={token}>
        <p id="albums-status" class="hint" role="status"></p>
        <div id="shelf"></div>
      </section>
      <script type="module" src={clientScriptUrl("albums")} />
    </>
  );
}
