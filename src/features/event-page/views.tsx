import { CAMERA_ICON, CLOSE_ICON, PLUS_ICON } from "../../icons";
import { CoverView, Viewer } from "./viewer";
import { CreateEventInvitation } from "./invitation";
import { NameForm, Sheets } from "./sheets";
import { clientScriptUrl } from "../../core/client-scripts";
import { PAGE_TRANSITION, trusted, qrSvg, raw, safeHtml, styleText } from "../../core/html";
import { TRY_OUT_PHOTOS } from "../../core/event-start";
import { originFor } from "../../core/site";
import type { Child } from "hono/jsx";
import { Layout, SheetHeader, guestHead, guestIcon, guestTitle, type StyleDelivery } from "../../core/layout";
import type { SiteTheme } from "../../core/theme";
import { Toast } from "../../core/toast";
import { GUEST_COOKIE, GUEST_COOKIE_TTL_S, GUEST_NAME_MAX, type EventRow } from "../../core/event";
import { PAGE_SIZE, type PageProps, type PartsCss } from "./page";
import { AdminBar } from "./admin-bar";
import { FIRST_PHOTOS_SCRIPT, FIRST_ROW } from "./first-photos";
import { Band, PreviewBar, Toolbar, WelcomeNote } from "./header";
import { Tile } from "./tile";
import { CLIP_MAX_BYTES, PHOTO_MAX_BYTES, SELECTION_MAX } from "../photo-files";

const ICON_SPRITE = safeHtml`<svg class="sprite" width="0" height="0" aria-hidden="true" focusable="false"><symbol id="icon-heart" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9-9.2C1.8 7.6 3.7 4 7.3 4c2 0 3.7 1.1 4.7 2.8C13 5.1 14.7 4 16.7 4 20.3 4 22.2 7.6 21 10.8 19 15.6 12 20 12 20z"/></symbol><symbol id="icon-star" viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></symbol></svg>`;

const SKIP_TO_PHOTOS = trusted(
  "var t=document.querySelector('#grid button.open');if(t){event.preventDefault();t.focus();}",
);

const PRE_ALBUM_SCRIPT = trusted(`{
  const m = /^#album-(starred|[0-9]+)$/.exec(location.hash);
  if (m) {
    const style = document.createElement("style");
    style.id = "pre-album";
    style.textContent = m[1] === "starred"
      ? "#grid figure:not([data-starred]) { display: none; } #highlights-note { display: block; }"
      : '#grid figure:not([data-album="' + m[1] + '"]) { display: none; }';
    document.head.append(style);
  }
}`);

function HostShareActions({ link, name }: { link: string; name: string }) {
  return (
    <div id="host-share" style="display:flex;gap:12px;justify-content:center;margin-top:16px">
      <button type="button" id="host-share-link" class="secondary" data-link={link} data-name={name}>
        Share link
      </button>
      <button type="button" id="host-show-qr" class="secondary">
        Show QR code
      </button>
    </div>
  );
}

function HostQrSheet({ link }: { link: string }) {
  return (
    <dialog id="host-qr-sheet" class="sheet" aria-labelledby="host-qr-title">
      <SheetHeader>
        <h2 id="host-qr-title">QR code</h2>
      </SheetHeader>
      <div style="background:#fff;padding:16px;border-radius:8px;max-width:280px;margin:8px auto;line-height:0">{raw(qrSvg(link))}</div>
    </dialog>
  );
}

function DigestOffer() {
  return (
    <>
      <button type="button" id="digest-open" aria-haspopup="dialog" hidden>
        Email me when new photos are added
      </button>
      <dialog id="digest-sheet" class="sheet" aria-labelledby="digest-title">
        <h2 id="digest-title">New photos by email</h2>
        <p class="hint">We’ll email you at most once a day, and only when there are new photos.</p>
        <form id="digest">
          <label for="digest-email">Your email</label>
          <div class="row">
            <input type="email" id="digest-email" autocapitalize="off" required autocomplete="off" maxlength={254} autofocus />
            <button type="submit">Notify me</button>
          </div>
          <p id="digest-status" class="error" role="status"></p>
        </form>
      </dialog>
    </>
  );
}

export const PAGE_SCRIPTS = ["guest", "viewer", "upload"].map(clientScriptUrl);

// Everything in the head depends on the event alone, so it can be sent before the photo query returns.
export function EventShell({ event, siteTheme, css, styles = "linked", children }: { event: EventRow; siteTheme: SiteTheme | null; css: PartsCss; styles?: StyleDelivery; children?: Child }) {
  return (
    <Layout title={guestTitle(event, siteTheme)} bodyClass="event" styles={styles} icon={guestIcon(siteTheme)} css={css.afterStylesheet} head={<>{raw(guestHead(event, siteTheme, styles))}{raw(PAGE_TRANSITION)}<script dangerouslySetInnerHTML={{ __html: FIRST_PHOTOS_SCRIPT }} />{PAGE_SCRIPTS.map((src) => <link rel="modulepreload" href={src} />)}{css.beforeStylesheet ? <style>{raw(styleText(css.beforeStylesheet))}</style> : null}</>}>
      {children}
    </Layout>
  );
}

export function EventDocument({ p, css, scripts }: { p: PageProps; css: PartsCss; scripts: string[] }) {
  return (
    <EventShell event={p.event} siteTheme={null} css={css}>
      <EventBody p={p} scripts={scripts} />
    </EventShell>
  );
}

export function EventBody({ p, scripts = PAGE_SCRIPTS }: { p: PageProps; scripts?: string[] }) {
  const { event, isHost, photos, takesClips } = p;
  const hasPhotos = photos.length > 0 || p.mine || p.by !== "";
  const canAdd = !p.viewOnly && p.beforeStart?.stage !== "waiting";
  const isWaiting = !isHost && canAdd && (p.hasHiddenPhotos || p.hasPendingOthers);
  return (
    <>
      {raw(ICON_SPRITE)}
      <a id="skip-link" href="#grid" onclick={SKIP_TO_PHOTOS}>Skip to photos</a>
      {isHost ? <AdminBar event={event} /> : null}
      {p.isPreview ? <PreviewBar event={event} /> : null}
      <Band event={event} coverId={p.welcome.cover} logo={p.logo} eventDate={p.eventDate} count={p.total} ownCount={p.ownCount} isHost={isHost} name={p.name} hasPhotos={hasPhotos} />
      <main>
        {p.strips}
        <Toolbar p={p} hasPhotos={hasPhotos} />
        {p.beforeStart === null ? null : (
          <p id="try-out" hidden={!canAdd}>
            <strong>{p.beforeStart.words}</strong> Until the day before, it takes up to {TRY_OUT_PHOTOS} photos, to try it out.
          </p>
        )}
        <p id="highlights-note" class="hint" hidden>
          Highlights are photos picked by the host.
        </p>
        <div id="new-photos-spot" role="status">
          <button type="button" id="new-photos" class="secondary" hidden></button>
        </div>
        <script dangerouslySetInnerHTML={{ __html: PRE_ALBUM_SCRIPT }} />
        <div id="roll">
          {p.welcome.note ? <WelcomeNote event={event} note={p.welcome.note} signature={p.welcome.signature} filtered={p.mine || p.by !== ""} /> : null}
          <div id="grid">
            {photos.map((photo, index) => (
              <Tile event={event} photo={photo} isHost={isHost} hasLikes={p.reactions.likes} index={index} eagerTiles={FIRST_ROW} />
            ))}
          </div>
          <div id="grid-end" data-total={p.total} data-highlights={p.hasHighlights ? "1" : "0"} data-clips={p.clips} data-cursor={p.cursor}></div>
        </div>
        <p id="empty-mine" hidden={!p.mine || photos.length > 0}>
          Photos you add show up here
        </p>
        {isWaiting ? (
          <p id="empty" class="to-shutter" hidden={photos.length > 0 || p.mine}>
            Add your first photo
          </p>
        ) : (
          <div id="empty" hidden={photos.length > 0 || p.mine}>
            <h2>No photos yet</h2>
            <p>{canAdd ? "Tap the + button to add the first one." : "Photos will appear here."}</p>
            {isHost ? <HostShareActions link={`${originFor(event)}/e/${event.share_token}`} name={event.name} /> : null}
          </div>
        )}
        {isHost ? <HostQrSheet link={`${originFor(event)}/e/${event.share_token}`} /> : null}
        {p.sections}
        {p.offersDigest ? <DigestOffer /> : null}
        {p.offersNewEvent ? <CreateEventInvitation isShown={photos.length > 0} /> : null}
      </main>
      <Viewer isHost={isHost} reactions={p.reactions} />
      {p.welcome.cover ? <CoverView src={`/e/${event.share_token}/photos/${p.welcome.cover}/display`} /> : null}
      <div id="selectbar" hidden>
        <span id="selected-count" role="status">0 selected</span>
        <button type="button" id="select-cancel" class="secondary icon" aria-label="Cancel selection">
          {raw(CLOSE_ICON)}
        </button>
        <button type="button" id="select-all" class="secondary">
          Select all
        </button>
        <button type="button" id="selected-share" class="secondary" hidden>
          Share
        </button>
        <button type="button" id="selected-delete" class="secondary" hidden>
          Delete
        </button>
        <button type="button" id="selected-download" aria-label="Download" disabled>
          Download
        </button>
      </div>
      <dialog id="bulk-delete-sheet" class="sheet" aria-labelledby="bulk-delete-title">
        <p id="bulk-delete-title"></p>
        <button type="button" id="bulk-delete-confirm" class="danger">
          Delete
        </button>
        <button type="button" id="bulk-delete-cancel" class="secondary" autofocus>
          Cancel
        </button>
      </dialog>
      <Sheets p={p} hasPhotos={hasPhotos} />
      <div id="flash" aria-hidden="true"></div>
      <Toast />
      <p id="drop-hint" role="status" hidden>
        {takesClips ? "Drop to add your photos and videos" : "Drop to add your photos"}
      </p>
      <p id="page-announce" role="status"></p>
      <div id="bar">
        <div id="progress">
          <p id="status" hidden></p>
          <p id="upload-announce" role="status"></p>
        </div>
        <input type="file" id="pick" accept={takesClips ? "image/*,video/*" : "image/*"} multiple hidden data-token={event.share_token} data-max-bytes={PHOTO_MAX_BYTES} data-heic-url={clientScriptUrl("heic")} data-prepare-worker-url={clientScriptUrl("prepare-worker")} data-clips={takesClips ? "1" : undefined} data-clip-max-bytes={takesClips ? CLIP_MAX_BYTES : undefined} data-clip-worker-url={takesClips ? clientScriptUrl("clip-worker") : undefined} data-direct={p.sendsDirect ? "1" : undefined} data-saves-location={p.asksForLocation ? "1" : undefined} />
        <button type="button" id="add" aria-label={takesClips ? "Add photos or videos" : "Add photos"} hidden={!canAdd || p.isPreview}>
          {raw(PLUS_ICON)}
          <span class="add-label">Add photos</span>
        </button>
        <button type="button" id="camera" aria-label="Take a photo" hidden={!canAdd || p.isPreview}>
          {raw(CAMERA_ICON)}
        </button>
        {p.beforeStart === null ? null : (
          <p id="before-start" hidden={canAdd} data-live={p.isPreview ? undefined : ""}>
            <strong>{p.beforeStart.words}</strong> You can add photos from the day before.
          </p>
        )}
      </div>
      <div id="page-config" hidden data-config={JSON.stringify(pageConfig(p))}></div>
      <template id="name-form-template">
        <NameForm event={event} value="" error="" button="Save name" />
      </template>
      {scripts.map((src) => <script type="module" src={src} />)}
    </>
  );
}

function pageConfig(p: PageProps) {
  return {
    token: p.event.share_token,
    isHost: p.isHost,
    guest: p.name,
    ownCount: p.ownCount,
    sort: p.sort,
    by: p.by,
    mine: p.mine,
    welcomeNote: p.welcome.note ?? "",
    pageSize: PAGE_SIZE,
    selectionMax: SELECTION_MAX,
    nameMax: GUEST_NAME_MAX,
    guestCookie: GUEST_COOKIE,
    guestCookieTtlS: GUEST_COOKIE_TTL_S,
  };
}
