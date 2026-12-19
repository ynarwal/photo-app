# Find photos you're in by scanning your face

A guest or the host takes one selfie, and the event's photos filter down to the ones they appear in. The matching runs on their own phone. The selfie and the face data never reach our server, and it needs no paid service.

Today only the consent half exists. The host can turn on "Let guests find photos they're in" (#77) and a guest can opt in (#149). Both issues left the matching for later, and nobody built it. A guest who opts in today is told their face will be matched, and then nothing happens.

This covers one event at a time. Searching for a face across events would show someone an event they have no link to, which breaks "the event link is the permission".

## Owner first

Agreed on 19 December 2026: the `PRODUCT.md` change, the `onnxruntime-web` dependency (MIT) that runs the face models in the browser, the recognition model's licence, and the Workers Paid plan. Still to do: run the trial in step 1 of the build order. Don't label the later steps `ready` until it passes.

Two of those are worth remembering. OpenCV publishes SFace under Apache 2.0, but the authors' own repository has no licence file, and I couldn't find which photos it was trained on. The better-known InsightFace models are for non-commercial research only, so they are ruled out. And each photo a phone checks is one request to the Worker, unless the grid already loaded it: a hundred guests checking 1,000 photos is about 100,000 requests. The paid plan includes 10 million a month, then charges $0.30 per extra million.

`test/guards.test.ts` can stay as it is, as long as the runtime is served the way "How it works" describes.

## What people see

- **A tab.** When the host has turned the feature on, a "Photos I'm in" tab sits next to "Mine" ("Mine" is the photos you uploaded). The host sees it on the event page too. The switch in the "Your name" sheet stays.
- **The first tap.** A sheet explains it before anything happens: "Take a selfie to find your photos. Your phone does the matching. Your selfie isn't uploaded or shared." One button opens the front camera. Tapping it is the opt-in, and it saves the same record the switch does.
- **A bad selfie.** With no face, or more than one, the sheet says so and offers another try.
- **Results as they come.** Photos appear in the tab as they are found, newest first, with "Checked 120 of 480". The guest can leave the tab and the check carries on while the page is open. If the page closes, it picks up where it stopped.
- **New photos.** The next time the tab is opened, only photos added since are checked.
- **Mistakes.** The tab says it can miss some photos. "Take a new selfie" starts again.
- **Turning it off.** The switch deletes the selfie's face data and the results from the phone, and the opt-in from our database. If the host turns the feature off, the tab goes and the phone's data is deleted on the next visit.

It stays off until the host turns it on, and works on free events, as the switch does now.

## How it works

- **Models.** YuNet (MIT, about 0.2 MB) finds faces. SFace (Apache 2.0, about 11 MB) turns each face into a list of numbers, and two lists that are close mean the same person. OpenCV measures this version of SFace at 99.4% on its benchmark. Party photos are harder, so expect less.
- **Which SFace file.** Use `int8bq`, with every graph input except `data` removed (`public/face/README.txt`), and load it with the session option `disable_quant_qdq: "1"`. On a laptop that takes 30 ms a face and agrees with the full model almost exactly. The plain `int8` file takes 90 ms and agrees much less. The full file is too big to serve.
- **Download size.** About 14 MB, once: the models plus about 4 MB for the compressed runtime. It is fetched only after the guest agrees to the selfie, so the page and uploads are as fast as today.
- **Serving the files.** Use `assets.directory` in `wrangler.jsonc` with no binding. Cloudflare serves these files free, without running the Worker, up to 25 MiB each. Put a hash in each filename and set a long cache time in a `_headers` file, because the default makes browsers check again every time.
- **Keep the runtime out of the bundle.** Put its JavaScript in the assets folder too, and load it with a dynamic `import()`. It contains a `https://web.dev` link, so bundling it through `build-client` would fail the guard test that allows only known hosts.
- **The selfie.** Use a file input with `capture="user"`, which opens the phone's own camera. Keep only the list of numbers, not the picture.
- **Which photos.** Page through the existing grid fragment for photo ids and fetch each thumbnail from its normal URL, which the browser caches for a year. The phone only ever checks photos this person may already open, so passwords, approval, the reveal and held photos need no new rules.
- **Small faces.** Thumbnails are 400px on the short side, which is too small for faces in a group shot. When a face is found but is too small to compare, fetch the 1600px copy of that one photo and use that.
- **Storage on the phone.** IndexedDB holds, per event, the guest's own numbers, the ids already checked and the ids that matched. Numbers for everyone else's faces are dropped as soon as they are compared. Safari can clear this after a week without a visit, and then the guest takes a new selfie.
- **Showing matches.** The grid already builds tiles for a list of ids (`?fragment=1&ids=`), and only for photos the viewer may see. Ask for at most 300 at a time: the route accepts 600, but that many ids won't fit in Cloudflare's 16 KB URL limit. The tab uses this, so no route or migration is needed.
- **Where it runs.** In two web workers, so the page stays smooth, each on one thread, because the site doesn't send the headers that multi-threaded WebAssembly needs. Draw every photo and face on the same two canvases. With a new one for each face, Safari slowed from half a second a photo to 14 seconds. The security policy already allows WebAssembly and the camera.
- **Where the code goes.** All in `src/features/faces/client/`. Lining up a face, comparing two faces, and choosing what to check next are pure `_` modules. The camera, canvas and runtime go in `dom/`.

## Why not match on the server

Scanning each photo at upload would make results instant. It would also mean storing face data for everyone in every photo, including children and people who never opted in.

Matching on the phone doesn't remove every concern. The phone still looks at every face in each photo, then forgets the ones that aren't a match. A guest could also use a picture of someone else and find that person's photos, though only among photos they can already open. So the host's switch can no longer say "Nobody is matched unless they turn it on".

The law points the same way. In August 2026 a US appeals court threw out a claim under Illinois's face data law because Samsung's gallery app kept the data on people's own phones. Sending it to a server loses that argument. Europe treats face data used to identify someone as sensitive and asks for explicit consent. This isn't legal advice, so get some before selling the feature heavily.

The cost of this choice is a wait and some mobile data on the guest's side. If the trial shows it is too slow, come back to this decision before building further.

## Build order

1. **Trial (owner).** The host of any event can open `/host/events/<id>/face-test`. It isn't linked from anywhere. They take a selfie, the phone checks that event's photos, and they tap the ones they're really in. Two workers check a photo each at the same time, and matches show up as they're found. "Copy results" copies the scores, the total time and the time spent on each step. The steps are added up across both workers, so together they can come to more than the total. Try it on an iPhone and a mid-range Android, and pick the match threshold from the results. Suggested bar for going ahead: 300 photos in under a minute, at least 85% of the photos where the person's face is clear, and at most 1 wrong photo in 50. These numbers are a starting guess. The first iPhone, with one worker, took 47 seconds for 59 photos and 43 on a second run with the photos already saved, so about 220 seconds for 300. The wait is mostly work on the phone, not downloads.
2. **Matcher.** Done as part of the trial page: the model files in `public/face/`, the web worker and the pure modules.
3. **Selfie and tab.** The sheet, the tab, progress, resuming, new photos and turning it off. Include the privacy page in this one: it says what happens on the phone and that we never receive it. Rewrite the note on the host's switch, for example: "Guests can take a selfie to find photos they're in. The matching happens on their phone, and we never store anyone's face."
4. **Finishing.** Remove the trial page. Download everything in the tab as a zip, and add a true line to the landing page. The existing `photos.zip?ids=` takes at most 50 photos, so either raise that limit or split the download.

If this won't start soon, hide the host's switch in the meantime, since it offers something that doesn't work.

## Tests

- **Unit.** Same person and different person from saved number lists, the threshold edge, no face and two faces in a selfie, when to fetch the bigger copy, resuming halfway, and deleted photos dropping out of the results.
- **End to end.** One spec runs the real models on computer-generated faces: the right photo shows in the tab, the other doesn't, and turning it off empties the tab. It also checks that no request carries the selfie, and that no model file loads before the guest agrees.
- **Privacy.** Before the reveal, a guest's tab never shows or fetches someone else's photo. Add this to `e2e/privacy.spec.ts`.

Existing faces and access tests must pass unchanged.

## Not included

Searching across events. Naming or tagging people. Finding someone by tapping their face in a photo. Grouping photos by person for the host. Alerts when a new photo of you arrives, which would need matching on the server.

## Sources

- [SFace](https://github.com/opencv/opencv_zoo/blob/main/models/face_recognition_sface/README.md) and [YuNet](https://github.com/opencv/opencv_zoo/blob/main/models/face_detection_yunet/README.md) in OpenCV Zoo, and the [SFace authors' repository](https://github.com/zhongyy/SFace)
- [InsightFace licence terms](https://github.com/deepinsight/insightface)
- [Samsung ruling, G.T. v. Samsung](https://www.mayerbrown.com/en/insights/publications/2026/08/seventh-circuit-holds-that-bipa-does-not-reach-biometric-data-that-remains-on-a-users-device)
- Cloudflare static assets: [cost](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations), [binding](https://developers.cloudflare.com/workers/static-assets/binding/), [headers](https://developers.cloudflare.com/workers/static-assets/headers/)
- Cloudflare Workers [limits](https://developers.cloudflare.com/workers/platform/limits/) and [pricing](https://developers.cloudflare.com/workers/platform/pricing/)
