# Landing page plan

The landing page stops describing the app and lets people use it. A visitor plays host and guest on the page, in the kind of event they're planning, and understands it in under ten seconds without reading a paragraph.

`PRODUCT.md` still decides what we can say. Every demo shows something the app really does, marks paid features as paid, and never saves or sends anything.

## The page, top to bottom

1. **Try it (first screen).** The headline and one sentence say what the app is: you make a page for your event, and guests add photos by scanning a code. What it costs is straight under the main button, with the free limit taken from the code. Then choose Wedding, Birthday, Race, Conference, Trip, Work or Street party, or type your own event. The photos slide into a shape for it, or spell what was typed. One photo is always missing, and the visitor drops one in. It can be a photo of their own, which never leaves their device. The shapes are in `src/features/demo/formations.ts`.
2. **Nothing to install.** Three pictures show the steps, starting with the host. The phone in the middle one works, so the visitor can open the event, type a name and send a photo: you create an event and get a link and QR code, guests scan it, type their name and add photos, and everyone sees them all unless the host holds some back.
3. **On the big screen.** The same event on the venue slideshow. Send a photo from the phone and it appears there. Paid.
4. **On the tables.** Type a name and watch the table tent change. The code on it opens the sample event.
5. **Who gets in.** Switch between link only, password and invite-only. One phone belongs to a guest and one to a stranger, and you see which one opens. The last two are paid.
6. **You see it first.** A guest’s phone, the big screen and the host’s phone. The guest’s party photo goes straight to the screen. Their photo of a marble statue waits on the host’s phone, marked “May show nudity”, until the visitor approves or deletes it. The statue is always a drawing, for every kind of event. Paid.
7. **The guestbook and a whole photo,** side by side on a wide screen. Two notes and a voice message (paid) that the visitor can move about, with room to add their own, and a photo with a magnifying glass over a small detail.
8. **Keep it a surprise.** Drag the clock and the sky changes with it, while other guests’ photos pile up face down beside the phone. At the hour the host picked they fly into it. On a phone the clock sits above the guest's phone so both are in view. Paid.
9. **What it costs.** Drag the number of guests who add photos and the price follows. Past ten guests on a free event, the next guest still gets in and their photos wait for the host. What each event includes is on `/pricing`, which a link under the price list opens.
10. **Give one.** A wrapped present opens once when it comes on screen, on photos and a letter from someone who fits the chosen kind of event. A tap wraps it again. The button goes to `/gift`.
11. **Several events.** A pack as five cards in a fan. Tap one to use it, and the count of what is left follows. The cards are different kinds of event on purpose, so they don’t follow the chosen kind. The button goes to `/organisers`.
12. **Questions.** One or two sentences each. Facts with no demo of their own live here. The upload limits are answered on `/pricing`, to stay under the word limit.
13. **Create an event.**

The chosen kind of event stays chosen all the way down, so a trip never turns back into a wedding.

The chosen kind is in three places. The address has it as the kind's own page, such as `/trips`, so a link opens on a trip even with scripts off. Each of those pages has its own title, description and first sentence for search engines (`KIND_PAGES` in `src/pages/landing-copy.ts`), and an old `/?for=trip` link moves there for good. The wedding tab goes back to `/`. The page's `<body>` has it as `data-kind`. The page's `<template id="landing-samples">` holds each kind's name, date, photos and words as JSON.

When the visitor changes it, `chooseKind()` in `src/features/demo/client/dom/landing-kind.ts` changes everything on the page that is marked in its HTML, then sends `document` a `landing:kind` event. Three marks are enough for most sections: `say()` writes words that follow the choice (`data-say`), `samplePhoto()` writes a photo that does (`data-photo`), and `data-code` goes on anything holding the QR code. Links that start with `/demo` follow by themselves. Both helpers are in `src/pages/landing-demo.ts`, next to `landingSample(kind)`, which every section starts from, so the page is already right before any script runs. A demo with more to change uses `chosenSample()` and `onKindChange(show)` from the same client file.

So a kind's page doesn't repeat the home page, each kind has its own lede under most demo headings and two questions of its own, right after "Is it really free?", in `KIND_PAGES`. They travel as `say()` words, so a tab tap changes them in place and `/trips` serves what a visitor sees after tapping Trip. The wedding's are the home page's.

A section's script goes in its `data-nearby-script` attribute and loads when the section comes near the screen. Controls that need it are marked `data-needs-script` and stay hidden without it.

## Limits

- Under 600 words on the whole page with the questions closed, not counting the words drawn inside pictures of the app. `test/landing-words.test.ts` counts them.
- The first screen works before any script loads, and stays within 20 KB of today's page weight, not counting photos. Other demos load when they come near the screen.
- Only transforms and opacity animate.
- Every demo works by touch, mouse and keyboard, tells screen readers what changed, and has a still version for people who prefer less motion.
- It works at 320px wide, and the price, the paid marks and the main button are readable without playing with anything.

## Photos

Today's sample photos are drawings, which is the main reason the page looks plain. Each kind of event needs about eight real photos that we have the right to use. The demos are built to take them, and drawings stand in until then.

To upload real photos, make a folder with one folder in it per kind of event: `wedding`, `birthday`, `trip` and `work`. Name the photos in each `01.jpg`, `02.jpg` and so on, then run `node scripts/upload-demo-photos.ts <folder>`. The wedding takes 15 photos (`01.jpg` to `15.jpg`) and the others take 8 each (`01.jpg` to `08.jpg`). A kind with no folder keeps its drawings, so they can be done one at a time.

Uploaded photos are on trial and hidden behind a switch. Open `/e/demo/sample-photos/real` to see them in your own browser, and `/e/demo/sample-photos/drawn` to go back to the drawings. Everyone else sees the drawings. To show the photos to everyone, remove `seesRealPhotos` from `src/features/demo/routes.ts`.

Use JPEGs at least 1600px on the long side and under 25 MB. Phones show them cropped square, so keep the subject in the middle. On a Mac the script makes the other sizes: 400px on the long side for the grid and 1600px for the full screen. To crop those by hand, put `01-thumb.jpg` and `01-display.jpg` next to `01.jpg`.

The sample comments talk about the photos, so match these scenes:

- **Birthday:** 1 a cake with candles, 2 balloons, 3 people in the garden, 4 the dance floor, 5 two people at sunset, 6 confetti, 7 people with balloons, 8 another cake, cut close.
- **Trip:** 1 windows over the rooftops, 2 a cold swim, 3 rooftops in the evening, 4 two people at a viewpoint at sunset, 5 rooftops by day, 6 dinner outside at night, 7 one person by the sea, 8 a hill.
- **Work:** 1 a group toasting, 2 the food table, 3 the room decorated before anyone arrives, 4 the dance floor, 5 two people looking out over the city at dusk, 6 confetti, 7 people chatting under the party lights, 8 a cake with candles.

The script saves each photo in the photo bucket as `demo/<id>/original`, `demo/<id>/display` and `demo/<id>/thumb`. The ids are in `src/features/demo/sample-kinds.ts`.
