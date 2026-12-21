# Small copies first

A photo should appear in the event as soon as its thumbnail and screen-sized copy arrive, with the full-size original following in the background. Today a guest waits for all three files, and the original is about 90% of the bytes, so on a phone's uplink most of the wait is the original.

This doc says how to build it and lists the decisions the owner needs to make first. Some of them touch promises in `PRODUCT.md`, which only the owner edits.

## Why

A phone photo is about 3.5 MB, its display copy about 350 KB and its thumbnail about 35 KB. On a 10 Mbps uplink that is roughly 3.1 s per photo before the server does anything. On the live site the finish request then reads the whole original back out of R2 to hash it, which adds more time.

Sending the two small copies first is about 0.3 s per photo. A guest who picks 20 photos would see all of them in the grid after about 6 s instead of about a minute. These figures are byte arithmetic, not measurements. The total bytes don't change, so the time until every original is stored stays about the same. The gain is in what the guest sees and in how much can go wrong before a photo counts as added.

The performance work in `PERF_LOG.md` (branch `perf-upload-download`) found that server-side trimming can't come close to this. Upload time is moving bytes.

## The idea in short

A photo is added in two steps. The first step sends the small copies and records the photo, running every check that runs today: limits, approval, the AI check (which reads the thumbnail) and holding photos past the plan's limit. The photo is then in the grid, the slideshow and the face search, all of which read only the thumbnail or display copy. The second step sends the original. The server checks it and marks the photo complete.

```mermaid
sequenceDiagram
  participant P as Phone
  participant W as Worker
  participant R as R2
  P->>W: start (details, sizes, SHA-256 of original)
  W-->>P: links for thumb and display
  P->>R: PUT thumb, PUT display
  P->>W: finish
  W-->>P: 201, photo shown (awaiting original)
  Note over P: later, at lower priority
  P->>W: original link
  W-->>P: link for original
  P->>R: PUT original
  P->>W: original arrived
  W->>R: read size and hash
  W-->>P: photo complete
```

This is the live site's direct-to-R2 path. The Worker path, used when R2 refuses a direct upload, follows the same two steps: `POST /photos` without the original, then a second request whose body is the original.

## What changes in the code

**A column for the state.** Add `photos.awaiting_original INTEGER NOT NULL DEFAULT 0` in a new migration, so every existing photo counts as complete. `original_bytes` can't carry this, because it is NULL for every photo from before migration 0031.

**The first step.** `POST /photos/direct` stops handing out a link for the original, and `POST /photos/direct/:id` records the photo with `awaiting_original = 1`, using the size and hash the phone declared. The Worker path does the same with a form that has no original. Old tabs still send all three files to the existing endpoints, so those keep working unchanged during the rollout.

**The second step.** Three new routes under the event link:

- `POST /photos/:id/original-link` hands out a fresh write link. Links last five minutes, and an original may be resumed hours later after the guest reopens the page. It answers only an uploader of that photo whose photo is still awaiting its original.
- `POST /photos/:id/original-arrived` reads the original's size and SHA-256 from R2, as `finishDirectUpload` does today. It then sets `awaiting_original = 0` and stores `original_bytes` and the checked hash. Nothing the phone said is trusted from this point.
- `POST /photos/:id/original` is the Worker path's version, with the original as the body.

Each new route gets its rows in `test/access.test.ts`.

**Duplicates.** The first step stores the hash the phone declared, so the unique index on `(event_id, content_hash)` still stops two copies of the same file. That is the same trust `/photos/known` gives the phone today. When the original arrives, the server checks it. If the real hash differs, it replaces the declared one, or sets it to NULL if another photo already has the real hash. If a second guest sends a file whose first guest's original hasn't arrived, the second guest becomes an uploader of that photo, as now. They also get the photo's id back with "send the original too", so whichever phone gets there first delivers it. `if-none-match: *` on the write link stops a second copy replacing the first.

**The phone.** The upload queue in `src/features/event-page/client/upload.ts` gets two phases. Every queued photo's small copies go before any original, and an original only goes out when no small copies are waiting. The unsent store already keeps the picked file and its prepared copies. It now keeps the record, with the server's photo id, until the original has arrived, so a reload or a closed tab resumes with the original rather than starting over. The status line, the wake lock and the low-battery warning cover the original phase too, for example "Sending full-size copies (4 left)".

**Readers of the original.** These assume it exists today: the viewer's zoom (`viewer-zoom.ts`), its save link, select mode's download (`select-mode.ts`, through a `?direct=1` signed link), the `/original` route itself, the zip, and the zip's size summary on the event page. Each needs a defined answer for a photo awaiting its original. See the decisions below.

**The flag.** `FEATURE_FLAG_SMALL_COPIES_FIRST` decides only whether a new photo is split in two. It is read where the upload starts (`POST /photos/direct`, `POST /photos` and the page that tells the phone which way to send). Everything that deals with a photo already split ignores it: the three original routes, the readers above, the zip and the cleanup. So switching the flag off sends new photos the old one-shot way, while photos already waiting for their original still get it, and still show and download as decided below. A phone that started a photo with the flag on finishes it in two steps even if the flag goes off meanwhile. A tab opened while the flag was on, which then starts a new photo after it went off, is told so and sends that photo the one-shot way, as the direct-to-R2 path already does with its "switched off" answer. A test turns the flag off between a photo's first step and its original, and checks that the original still arrives and the photo completes.

**Cleanup.** A photo deleted, or an event expired, while its original is in flight must not leave the original behind in R2. Deleting a photo already removes its three files, and an expired event's files all go. The gap is an original that lands after its photo was deleted: `original-arrived` deletes the file when the photo is gone. If the phone dies between the PUT and that call, the file stays until the event expires.

## Decided

1. **Full size while the original is on its way.** The `/original` route, including its `?direct=1` signed link and ranged requests, answers `409` with "Full size still arriving." and `cache-control: no-store` for a photo awaiting its original. The viewer's save button and select mode's download show that message. Zoom stays on the display copy.
2. **The zip.** The zip and the event page's download summary leave out photos awaiting their original, so the summary still matches the zip.
3. **Originals that never arrive.** The photo stays, awaiting its original, until the event expires. The phone tries again whenever the guest reopens the page. Treating the display copy as full size after some days is left for later.
4. **`PRODUCT.md`.** Unchanged. The owner decides whether it should mention any of this.

## Requests

The page's file picker gets `data-split="1"` when the flag is on. A phone with that sends a photo in two steps. The server has the last word in the first step, so a flag switched off after the page loaded is still obeyed.

First step, direct to R2. `POST /photos/direct` gets the usual form plus `original_hash`, the SHA-256 of the original in hex. With the flag on, the server keeps the declared hash and size with the pending upload, and answers with links for the thumbnail and display copy only. With the flag off, it ignores the hash and answers with all three links as today. The phone sends whatever links it got, so a reply with an `original` link means one shot. `POST /photos/direct/:id` then checks the thumbnail and display copy in R2 and records the photo with `awaiting_original = 1` and the declared hash and size.

First step, through the Worker. `POST /photos` with the thumbnail, the display copy, `original_hash`, `original_bytes` and `type`, and no `original`. With the flag on, the server records the photo awaiting its original. With the flag off, it answers `409` with `{"sendWhole": true}`, and the phone sends the photo again in one shot.

Every reply that tells the phone a photo is saved, including `/photos/known` and the one-shot routes, carries `awaitingOriginal`. It is true when the photo the guest is now an uploader of still awaits its original, and the phone then sends its original too.

Second step. These routes ignore the flag, and answer only an uploader of the photo while it is awaiting its original:

- `POST /photos/:id/original-link` with `bytes` gives `{url, headers}` for a PUT straight to R2. It answers `404` when direct storage is off, and the phone then uses the Worker route. After the PUT, `200` or `412` (another uploader's copy is already there) both lead to the next call.
- `POST /photos/:id/original-arrived` reads the original from R2 and checks its size and SHA-256. A file over 25 MB is deleted and refused. Otherwise the photo gets `awaiting_original = 0`, the real size and the real hash, or a NULL hash when another photo in the event already has it. A photo that is already complete answers `200` again. A photo that is gone has its file deleted and answers `404`.
- `POST /photos/:id/original` is the Worker path's version, with the original in an `original` form field. It stores the file only if none is there, then does the same as `original-arrived`.

All three answer `200` with `{"id": ..., "complete": true}` once the photo is complete, including when another uploader's copy completed it first, so the phone stops there. An original that hasn't reached R2 yet gets `409`.

## Pull requests, in order

1. **The column and its readers, no change in behaviour.** Add the migration and make every reader of the original handle `awaiting_original = 1` as decided above. Nothing sets the column yet.
2. **The server's two steps, behind `FEATURE_FLAG_SMALL_COPIES_FIRST`.** The first step without the original, the three new routes, the hash check on arrival, the cleanup, and the access rows. The existing one-shot endpoints stay. Only the first step reads the flag, and the test that switches it off mid-photo lands here.
3. **The phone's two phases.** The queue order, the unsent store keeping records until the original arrives, and the status line, wake lock and battery warning.
4. **End-to-end tests.** A photo shows before its original arrives. A reload part-way through resumes only the original. A second guest's copy can deliver the original. `e2e/privacy.spec.ts` covers the new routes.
5. **Measure, then turn the flag on.** Add two flows to `scripts/bench-photos.ts`: time until the photo is accepted, and time until its original is stored. Keep the old `upload` flow so the comparison holds. Then switch the flag on for the live site.

## Things to watch

- The hash check on arrival still reads the whole original in the Worker, which is CPU time, as `finishDirectUpload` does today. It is off the guest's visible path now, but not free. A possible follow-up, separate from this plan, is to have the phone send `x-amz-checksum-sha256` with the PUT so R2 checks the hash itself. That would need checking against R2's presigned uploads before relying on it.
- Guest counting, the hourly upload limit and holding photos past the plan's limit all happen in the first step, as they happen at finish today. Nothing about who counts or when changes.
- The AI check, approval and the slideshow read the thumbnail or display copy, so they work from the first step.
- A host who deletes a photo mid-original, and an event that expires mid-original, both need tests, because that is where orphaned files would come from.
