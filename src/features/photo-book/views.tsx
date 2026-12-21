import { formatCount, formatEventDate, photoCount, raw } from "../../core/html";
import { Layout, guestHead, guestIcon } from "../../core/layout";
import type { EventRow, Reactions } from "../../core/event";
import type { SiteTheme } from "../../core/theme";
import { BACK_ICON } from "../../icons";
import type { BookPhoto } from "./chapters";
import { PHOTOS_FOR_A_BOOK, type Book, type Chapter, type Page } from "./compose";
import { BOOK_CSS } from "./styles";

type PhotoProps = { token: string; photo: BookPhoto; kind?: "thumb" | "display"; isFirst?: boolean };

function Photo({ token, photo, kind = "display", isFirst = false }: PhotoProps) {
  const size = photo.width !== null && photo.height !== null ? { width: photo.width, height: photo.height } : {};
  return (
    <a class="photo" href={`/e/${token}?from-album=1#photo-${photo.id}`} aria-label={`Photo by ${photo.guest}`}>
      <img src={`/e/${token}/photos/${photo.id}/${kind}`} alt="" loading={isFirst ? "eager" : "lazy"} decoding="async" {...size} />
    </a>
  );
}

function people(count: number): string {
  return `${formatCount(count)} ${count === 1 ? "person" : "people"}`;
}

function names(photos: BookPhoto[]): string {
  return [...new Set(photos.map((photo) => photo.guest))].join(", ");
}

function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes} min`;
  return minutes % 60 === 0 || hours >= 10 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
}

function PageView({ token, page }: { token: string; page: Page }) {
  if (page.kind === "full") {
    return (
      <figure class="page full">
        <Photo token={token} photo={page.photo} />
        <figcaption>{page.photo.guest}</figcaption>
      </figure>
    );
  }
  const isStrip = page.kind === "strip";
  return (
    <figure class={`page ${page.kind}`}>
      {page.kind === "angles" ? <h3>One minute, {page.guests} cameras</h3> : null}
      <div class="prints">
        {page.photos.map((photo) =>
          page.kind === "angles" ? (
            <div>
              <Photo token={token} photo={photo} />
              <span>{photo.guest}</span>
            </div>
          ) : (
            <Photo token={token} photo={photo} kind={isStrip ? "thumb" : "display"} />
          ),
        )}
      </div>
      {page.kind === "angles" ? null : <figcaption>{isStrip ? `${names(page.photos)}, in quick succession` : names(page.photos)}</figcaption>}
    </figure>
  );
}

function ChapterView({ token, chapter }: { token: string; chapter: Chapter }) {
  const facts = [photoCount(chapter.photos), people(chapter.guests), ...(chapter.minutes > 0 ? [duration(chapter.minutes)] : [])];
  return (
    <section class="chapter">
      <header>
        <h2>{chapter.title}</h2>
        <p class="facts">{facts.join(" · ")}</p>
      </header>
      {chapter.pages.map((page) => (
        <PageView token={token} page={page} />
      ))}
    </section>
  );
}

function favouritesNote({ likes, comments }: Reactions): string {
  if (!likes) return "The photos with the most comments";
  return comments ? "The photos with the most likes and comments" : "The photos with the most likes";
}

function BookView({ event, book, reactions }: { event: EventRow; book: Book; reactions: Reactions }) {
  const token = event.share_token;
  return (
    <>
      <header class="cover">
        <h1>{event.name}</h1>
        <p class="facts">
          {formatEventDate(event.event_date)} · {photoCount(book.photos)} · {people(book.people.length)}
        </p>
        <Photo token={token} photo={book.cover} isFirst />
      </header>
      {book.chapters.map((chapter) => (
        <ChapterView token={token} chapter={chapter} />
      ))}
      {book.favourites.length > 0 ? (
        <section class="chapter favourites">
          <header>
            <h2>What everyone loved</h2>
            <p class="facts">{favouritesNote(reactions)}</p>
          </header>
          {book.favourites.map((photo) => (
            <PageView token={token} page={{ kind: "full", photo }} />
          ))}
        </section>
      ) : null}
      <section class="chapter everyone">
        <header>
          <h2>Taken by</h2>
          <p class="facts">A photo from each person</p>
        </header>
        <ul>
          {book.people.map((photo) => (
            <li>
              <Photo token={token} photo={photo} kind="thumb" />
              <span>{photo.guest}</span>
            </li>
          ))}
        </ul>
      </section>
      <p class="end">
        {photoCount(book.used)} chosen from {formatCount(book.photos)}. The album remakes itself as people {reactions.likes ? "add and like" : "add"} photos.
      </p>
    </>
  );
}

export function BookPage({ event, siteTheme, book, photos, reactions }: { event: EventRow; siteTheme: SiteTheme | null; book: Book | null; photos: number; reactions: Reactions }) {
  return (
    <Layout title={`${event.name}: the album`} head={raw(guestHead(event, siteTheme))} icon={guestIcon(siteTheme)} css={BOOK_CSS} bodyClass="book">
      <nav>
        <a href={`/e/${event.share_token}#albums`}>
          {raw(BACK_ICON)}
          All photos and albums
        </a>
      </nav>
      <main>
        {book ? (
          <BookView event={event} book={book} reactions={reactions} />
        ) : (
          <div class="soon">
            <h1>Your album starts at {PHOTOS_FOR_A_BOOK} photos</h1>
            <p>There {photos === 1 ? "is 1 photo" : `are ${photos} photos`} you can see so far. Add a few more and the app makes the album for you.</p>
            <a class="button" href={`/e/${event.share_token}`}>
              Add photos
            </a>
          </div>
        )}
      </main>
    </Layout>
  );
}
