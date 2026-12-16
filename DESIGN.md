---
name: Photo App
description: The disposable camera on the reception table, rebuilt as a web app.
colors:
  wrapper-cobalt: "#1f4fd8"
  wrapper-cobalt-deep: "#163a9e"
  flash-yellow: "#ffd23f"
  body-black: "#111214"
  body-raised: "#1c1d21"
  counter-black: "#000000"
  print-white: "#f4f5f7"
  ink: "#0f1115"
  muted-dark: "#8b8f98"
  muted-light: "#5b606b"
  line-dark: "#2a2c31"
  line-light: "#d5d8de"
  void-red: "#e5484d"
typography:
  wrapper:
    fontFamily: "\"Wrapper\", \"Avenir Next Condensed\", \"Roboto Condensed\", \"Arial Narrow\", system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "0.02em"
  counter:
    fontFamily: "ui-monospace, \"SF Mono\", \"Roboto Mono\", Menlo, monospace"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1
    fontFeature: "\"tnum\""
  title:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "\"Wrapper\", \"Avenir Next Condensed\", \"Roboto Condensed\", \"Arial Narrow\", system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.06em"
rounded:
  tile: "0px"
  counter: "6px"
  control: "12px"
  sheet: "20px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  shutter:
    backgroundColor: "{colors.flash-yellow}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    size: "72px"
  wrapper-band:
    backgroundColor: "{colors.wrapper-cobalt}"
    textColor: "{colors.print-white}"
    typography: "{typography.wrapper}"
    padding: "16px"
  frame-counter:
    backgroundColor: "{colors.counter-black}"
    textColor: "{colors.flash-yellow}"
    typography: "{typography.counter}"
    rounded: "{rounded.counter}"
    padding: "6px 10px"
  button-primary:
    backgroundColor: "{colors.wrapper-cobalt}"
    textColor: "{colors.print-white}"
    rounded: "{rounded.pill}"
    height: "48px"
    padding: "0 24px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.wrapper-cobalt}"
    rounded: "{rounded.pill}"
    height: "48px"
    padding: "0 24px"
  tab:
    backgroundColor: "transparent"
    textColor: "{colors.muted-dark}"
    typography: "{typography.label}"
    height: "40px"
  tab-selected:
    backgroundColor: "{colors.print-white}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
  input:
    backgroundColor: "{colors.body-raised}"
    textColor: "{colors.print-white}"
    rounded: "{rounded.control}"
    height: "48px"
    padding: "0 16px"
  sheet:
    backgroundColor: "{colors.body-raised}"
    textColor: "{colors.print-white}"
    rounded: "{rounded.sheet}"
    padding: "24px 16px"
---

<!-- SEED: chosen by the owner before implementation; re-run /impeccable document once the redesign has shipped to capture the real tokens and components. -->

# Design System: Photo App

## Overview

**Creative North Star: "The camera on the table"**

At a wedding or a party, someone leaves single-use cameras on the tables, and everyone takes a few shots. This app replaces that camera, so it borrows the camera's look: a bold printed cardboard wrapper, a black plastic body, a little frame-counter window, and one big button you press without thinking. Guests open the link at night with their phone dimmed, so the photos sit on a dark body, and the wrapper colour carries the brand.

The world lends the app four things only: its palette, its condensed printed type, its density and one signature move. It never supplies the layout or the controls. Navigation, tabs, inputs, sheets and the photo viewer are the standard ones a phone user already knows. A guest should know where everything is before they notice the camera.

The signature move is the frame counter. Every event shows its photo count in a black window with yellow digits, and the number ticks up when a photo lands. The upload button is the shutter: a big round yellow button in the thumb zone, and the fastest thing to reach on any guest screen.

**Key Characteristics:**
- A cobalt wrapper band owns the top of every event screen.
- Photos sit edge to edge on near-black, with no frames, borders or captions over them.
- One yellow shutter per screen, bottom centre on phones and bottom right on wide screens.
- Condensed uppercase labels, the way a camera wrapper prints them.
- It feels like an app: bottom sheets instead of new pages, a fixed bottom bar and quick transitions.

## Colors

A committed two-colour wrapper (cobalt and yellow) on a black body. Colour fills whole regions rather than being sprinkled on as accents.

### Primary
- **Wrapper Cobalt** (wrapper-cobalt): the event's top band, primary buttons and the selected state of links. It fills the whole band edge to edge, never just a stripe. Wrapper Cobalt Deep is its pressed state and the band's bottom edge.

### Secondary
- **Flash Yellow** (flash-yellow): the shutter and the frame-counter digits, and nothing else. The flash on a camera is the only bright thing on it.

### Neutral
- **Body Black** (body-black): the ground behind photos in dark mode.
- **Body Raised** (body-raised): sheets, inputs and list rows lifted off the body.
- **Counter Black** (counter-black): the inside of the frame-counter window only.
- **Print White** (print-white): text on cobalt and on black, and the light-mode ground.
- **Ink** (ink): text in light mode and on yellow.
- **Muted** (muted-dark / muted-light): secondary text such as dates, uploader names and hints.
- **Line** (line-dark / line-light): dividers and input borders.

### State
- **Void Red** (void-red): delete, revoked links, expired events and upload errors. It only appears when it means something.

### Named Rules
**The One Flash Rule.** Flash Yellow appears on at most two things per screen: the shutter and the frame counter. A yellow button, badge or highlight anywhere else is a bug.

**The Wrapper Owns the Top Rule.** On event screens the cobalt band is a full-width region, not a thin accent line. Never swap it for a grey header with a blue accent.

**The Photos Are the Only Colour Rule.** Inside the grid and viewer there is no tint, overlay, gradient or frame on a photo. The body behind them stays neutral.

Light mode (from `prefers-color-scheme: light`) keeps the cobalt band, the shutter and the counter exactly as they are. Only the body turns to Print White, with Ink text and light lines.

## Typography

**Wrapper Font:** Barlow Condensed ExtraBold (800), under the SIL Open Font License, as one Latin-subset WOFF2 file of about 20 KB. The Worker serves it from `/fonts/wrapper-800.woff2` as the "Wrapper" family, so the band looks the same on every phone. Avenir Next Condensed, Roboto Condensed and Arial Narrow are the fallbacks while it loads.
**Body Font:** the system UI stack.
**Counter Font:** the system monospace with tabular figures.

**Character:** loud condensed caps for anything the camera would print on its wrapper, and the quiet system face for everything people read.

### Hierarchy
- **Wrapper** (800, 1.375rem, uppercase): the event name in the band and the page titles. Only one per screen.
- **Counter** (700, 1.125rem, tabular): the frame counter only.
- **Title** (600, 1.0625rem): list row titles and sheet headings.
- **Body** (400, 1rem, 1.5): everything else. Inputs stay at 16px so iOS doesn't zoom on focus.
- **Label** (700, 0.8125rem, uppercase, 0.06em tracking): tabs, small section labels and the date line in the band.

### Named Rules
**The Printed vs Read Rule.** Condensed caps are for short printed labels of up to about four words. Any sentence, hint or error message is set in the body face, in sentence case.

## Layout

The app is phone-first, but a laptop is a first-class screen too: hosts set events up there and guests browse the photos afterwards. The wrapper band always spans the full width. Photo screens (the event grid and the viewer) use the width they get, with the grid capped at 75rem and centred. Reading and form screens (sign-in, the event list, host settings, sheets) stay one column capped at 40rem and centred, because long lines are hard to read. Spacing follows a 4px base: 4, 8, 16, 24 and 32.

An event screen has three fixed parts. The wrapper band sits at the top, with the event name on the left, the frame counter on the right, and the date below them in Label type. The photo grid fills the middle: three square columns on phones, four from 600px, five from 900px and six from 1200px, with 2px gaps and no outer padding, so the grid runs edge to edge. On phones the bottom bar is fixed, with the shutter in the centre, the guest's name (an initial in a cobalt circle) on the left, Download all on the right, and padding for `env(safe-area-inset-bottom)`. A smaller round camera button sits between the shutter and Download all and opens the rear camera directly, because some phones' photo pickers have no camera option. Below 360px Download all shows only its icon to make room for it. From 900px there is no bottom bar: the shutter floats over the bottom right of the grid, 24px from its edges, and the name and Download all move into the band as pills under the counter. The camera button is hidden there, because desktop browsers ignore its camera setting and open the file picker anyway. There is no menu button.

Tabs or filters (everyone, mine, albums) sit in one scrollable row directly under the band. They're standard tabs, not part of the wrapper.

Forms, the guest's name entry, settings and confirmations open as bottom sheets over the current screen rather than as new pages. Host pages such as the event list and the sign-in screen use the same band, with a page title in place of the event name and no counter.

## Elevation & Depth

The app is mostly flat. Depth comes from tone: Body Raised sits on Body Black. Only two things cast a shadow: bottom sheets, which also dim the page behind them to 60% black, and the shutter, which has a soft shadow so it reads as a physical button above the grid.

Shadows are soft, wide and low, never a hard dark edge. On the dark body they are black. On a light ground they take a cool slate tint instead, so a lifted card looks like it is resting on the page rather than cut out of it:

- **Lift** (`0 8px 24px rgba(0, 0, 0, 0.35)` dark, `0 8px 24px rgba(89, 102, 132, 0.12)` light): the shutter, and app frames shown on the landing page.
- **Sheet** (`0 8px 32px rgba(0, 0, 0, 0.5)` dark, `0 12px 40px rgba(89, 102, 132, 0.16)` light): sheets and dialogs.

## Shapes

Photos have square corners and are cropped square in the grid. The shutter and the buttons are fully round, like plastic camera controls. Inputs and list rows are softly rounded (12px). Sheets have 20px top corners. The counter window has small corners (6px), like a moulded plastic window.

## Components

### Motion
Everything moves on one house curve, a fast start that settles gently: `cubic-bezier(0.165, 0.84, 0.44, 1)`. Sheets, dialogs, tab pills, toasts and hover states all use it, at 150–220ms in the app and up to 400ms for reveals on the landing page. Motion confirms that something happened. It never decorates or delays a task.

One spring curve, `cubic-bezier(0.23, 0.98, 0.62, 1.58)`, is kept for the few physical moments: the shutter springing back after a press and each step of the frame counter. Nothing else bounces.

With `prefers-reduced-motion`, nothing moves or bounces. Things change state at once, and opacity fades of 100ms or less are the only transition left.

### Shutter
The single most important control. It's a 72px yellow circle with a 4px Body Black ring and an Ink camera-plus icon in the centre. Pressing it opens the photo picker directly, with no step in between. On press it scales to 0.94 and springs back on release, and when an upload starts, a white flash fills the screen at 40% opacity for 120ms. With `prefers-reduced-motion` there is no flash and no scaling. It needs an accessible name, for example "Add photos". The camera button beside it is a 44px outlined circle in the text colour, never yellow, with the same press feedback and an accessible name such as "Take a photo".

### Frame counter
A black window with yellow tabular digits showing the event's photo count. When new photos arrive, the digits roll up one step at a time (180ms each, at most 5 steps, then it jumps to the final number). With reduced motion the number just changes. It isn't interactive.

### Wrapper band
A full-width Wrapper Cobalt region with Wrapper Cobalt Deep along its bottom 3px. It holds the event name, the date in Label type, and the counter. Days left is the host's concern, so guests only see it in the last 14 days, when the days-left text turns Flash Yellow on cobalt and opens a sheet with a download link. That is the counter's one exception to the One Flash Rule, and only within the band.

### Photo grid
Square tiles with 2px gaps. Photos the guest is still uploading appear first, dimmed to 50%, with a thin progress ring. They come up to full opacity when the upload finishes. Tapping a photo opens the viewer.

The host's welcome note is the first print in the grid: a Wrapper Cobalt tile two columns wide and two rows tall, with a "From the hosts" label, the note in body type and a "Got it" pill that dismisses it on that device. A long note spans the full row instead. It shows only under All photos.

### Viewer
A full-screen black view. Swipe sideways for the next photo and swipe down to close. The uploader's name and the actions (like, comments, download, and delete for the host) sit in a bar at the bottom that hides after 3 seconds without interaction and comes back on tap. The photo is always shown whole; comments open in a sheet on phones and never cover it. From 900px, comments sit in a panel to the right of the photo, and round previous and next buttons show on either side whenever the bar is visible, with the arrow keys doing the same.

### Buttons
- **Primary:** fully round Wrapper Cobalt with Print White text, 48px tall. For confirming a sheet or form.
- **Secondary:** transparent with Wrapper Cobalt text and a 1px cobalt border.
- **Danger:** transparent with Void Red text and border. A delete or revoke always asks for confirmation in a sheet first.
- **Focus:** a 2px ring in the text colour, offset 2px, on every control.

### Tabs
Uppercase Label type. The selected tab is a Print White pill with Ink text, and unselected tabs are Muted text with no fill. They sit in one row that scrolls sideways.

### Inputs
Body Raised fill, a 1px Line border and 12px corners, 48px tall. On focus the border turns Wrapper Cobalt. Errors show the border in Void Red and a body-type message underneath.

### Sheets
They slide up from the bottom in 220ms on the house curve and close by swiping down, tapping the dimmed page or pressing Escape. Focus is trapped inside while a sheet is open and returns to the trigger when it closes. From 600px a sheet becomes a centred dialog, at most 28rem wide, with 20px corners all round and a close button in its header, so it doesn't stretch across a wide screen.

### Stamped states
Access wins over this section: a guest must not be able to tell a revoked link or an expired event from a link that never existed. So guests see one designed not-found page for all of them: the band with the app name, a Void Red "Link not working" label in Label type, and a body-type line telling them to ask the host for the current link or QR code. It shows nothing about any event. Hosts, on their own pages, see an expired event marked with a Void Red "Expired" label instead of it just disappearing.

## Landing and information pages

The landing page, the privacy and terms pages and the footer are the first thing a host judges the app by. Today the landing reads like a page generator's default: a white page under a thin blue bar, numbered "How it works" boxes, two bullet columns of features, a row of check-mark chips and an FAQ. That is the look this section replaces.

**Show, don't list.** Every section shows a real piece of the app, rendered from the same components and styles the app uses, at a small scale: the grid with its band and counter, the join sheet, a slideshow frame, a printed table tent, a guestbook note. A sentence of body text sits next to it, and nothing more. A feature that can't be shown in a frame gets one plain sentence, not a bullet.

**The wrapper owns this page too.** The top of the landing is a full-bleed Wrapper Cobalt band holding the headline in the Wrapper face (large, uppercase, the one Wrapper line on the screen), one line of body text and the two calls to action. The body below it is Body Black in dark mode and Print White in light mode, exactly like event screens. The frame counter appears on the phone frame and ticks up once on load (no motion with reduced motion).

**Plain headings with something to say.** Section headings are short sentences in the body face that make a claim, such as "Guests don't install anything", never stock labels such as "How it works", "Features", "What you get" or "Questions". Set them large (about 2.5rem on phones and 3.5rem from 900px) in a regular or medium weight with tight leading (1.1), and break them by hand where the meaning breaks: "Guests don't / install anything", not wherever the line happens to run out. The size carries the emphasis, so they are never bold and never uppercase.

**The product is the picture.** Each section below the band is a split: on one side the heading and one sentence, on the other a solid full-bleed block of Wrapper Cobalt or Body Raised with a small app frame floating on it, lifted by the Lift shadow. The frame is the real component at a small scale, never a mock drawn for the page. Sides alternate down the page, and on phones the frame stacks under the text. Two or three frames of the same kind (join sheets, table tents) may fan out behind one another to show there are several.

**Quiet tiles for the small things.** Features that only need a sentence sit in a flush grid of square-cornered tiles with no gaps, alternating Body Black and Body Raised (Print White and a very light grey in light mode). Each tile holds a two-line heading broken by hand and a 40px round button with an arrow in its bottom-right corner when it leads somewhere. The whole tile is the link, and on hover the arrow nudges 4px right on the house curve.

**Reveal once, on scroll.** As a section enters the viewport, its heading and frame rise 16px and fade in over 400ms on the house curve, once, and never again on the way back up. Text is always at full contrast once visible: no words held in grey for effect.

**Only true things.** No ratings, testimonials, press logos, usage counts or "#1" badges. A comparison may only state facts about this app, or facts about the alternative that a visitor can check for themselves.

**No stand-ins for photos.** Generated illustrations, gradients and stock-looking scenes never stand in for guest photos. Where real photos aren't available, show fewer frames rather than fake ones.

**Information pages.** Privacy, terms and similar pages use the same band with a page title, then one 40rem column of body text with short sentence-case headings and a "Last updated" date. No legal boilerplate copied from elsewhere: say what this app actually does.

**Footer.** One quiet row on every landing and information page: the app name, links to the sample event, privacy and terms, and the line for lost guests. Muted text, no icons, no columns of links.

### Craft details
These small things separate a finished product from a generated one, and they apply on every page:
- Curly apostrophes and quotes (’ “ ”) in copy, and an en dash in ranges such as 60–80 days.
- Counts use tabular figures and thousands separators (1,204 photos).
- Dates and times are written the way people say them: "yesterday", "Sat 14 Jun", "9:41 pm".
- Every button label is a verb that says what happens ("Download 12 photos", not "Submit" or "OK").
- Copy sounds like a friend who has been to a lot of weddings: short, plain and a little dry. One light line per section is plenty ("Nobody has to download an app. Not even Uncle Dave."). Hints, errors and anything a guest needs to act on stay straight.

## Do's and Don'ts

### Do:
- **Do** keep the guest's first screen down to the band, the grid and the shutter. Scanning the code to uploading must take under 30 seconds.
- **Do** use standard phone patterns (bottom sheets, swipe to close, a fixed bottom bar) so the app feels installed, not like a web page.
- **Do** use system fonts and inline SVG icons. Nothing is loaded from another host.
- **Do** design empty states: a new event with no photos shows the band, a counter at 000 and one line pointing at the shutter.

### Don't:
- **Don't** draw the camera itself. No cardboard textures, plastic grain, fake lenses, viewfinder frames or film-strip borders. The world provides colour, type and the counter, not illustrations.
- **Don't** put Flash Yellow on anything other than the shutter and the counter.
- **Don't** put overlays, captions or gradients on photos in the grid.
- **Don't** open a new page for something a sheet can hold.
- **Don't** go back to a grey header with a blue accent link. That's the look this replaces.
- **Don't** add decorative blobs, arcs or colour shapes behind content. Colour comes in solid full-bleed blocks of cobalt or the body, and yellow stays on the shutter and counter.
- **Don't** fade, grey out or animate words for effect. Text that is on screen is readable.
- **Don't** add a second easing curve or let anything bounce except the shutter and the counter.
