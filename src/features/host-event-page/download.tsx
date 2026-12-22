import { DOWNLOAD_ICON, ZIP_ICON } from "../../icons";
import { raw } from "../../core/html";
import type { OwnedEvent } from "../../core/host-session";

export function ZipLink({ event, downloadSent }: { event: OwnedEvent; downloadSent: boolean }) {
  return (
    <>
      <form method="post" action={`/host/events/${event.id}/download-link`} class="download-link">
        <button type="submit" class="secondary action">
          {raw(ZIP_ICON)}
          Email me a zip link
        </button>
      </form>
      {downloadSent ? (
        <p class="note" role="status">
          Link sent to your email.
        </p>
      ) : null}
    </>
  );
}

export function DownloadGroup({ event, downloadSent }: { event: OwnedEvent; downloadSent: boolean }) {
  return (
    <div class="sharecard" id="photos">
      <h2 class="section-label">Your photos</h2>
      <div class="group">
        <a id="download-photos" href={`/e/${event.share_token}/photos.zip`} download>
          {raw(DOWNLOAD_ICON)}
          Download all photos
        </a>
        <ZipLink event={event} downloadSent={downloadSent} />
      </div>
    </div>
  );
}
