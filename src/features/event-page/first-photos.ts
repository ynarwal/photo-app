import { trusted } from "../../core/html";

export const FIRST_ROW = 3;
const FIRST_SCREEN = 12;
const SLOW_REPLY_MS = 150;

// Once it has the styles, the browser would fetch every photo at once, along with the scripts and fonts.
// On a slow connection the first row goes first, then the first screen, then the others. Without scripts nothing waits.
export const FIRST_PHOTOS_SCRIPT = trusted(`{
  const { dataset } = document.documentElement;
  dataset.photos = "first-row";
  const [visit] = performance.getEntriesByType("navigation");
  const isSlow = visit?.responseStart - visit?.requestStart > ${SLOW_REPLY_MS};
  const isLoaded = (img) => img.complete;
  const showRest = () => {
    if (!dataset.photos) return;
    delete dataset.photos;
    dispatchEvent(new Event("rest-of-photos"));
  };
  const showNext = () => {
    if (document.readyState === "loading" || !dataset.photos) return;
    const photos = [...document.querySelectorAll("#grid img.thumb")].slice(0, ${FIRST_SCREEN});
    if (!isSlow || photos.slice(0, ${FIRST_ROW}).every(isLoaded)) {
      dataset.photos = "first-screen";
      for (const img of photos) img.loading = "eager";
    }
    if (document.readyState === "complete" && photos.every(isLoaded)) showRest();
  };
  for (const type of ["readystatechange", "load", "error"]) document.addEventListener(type, showNext, true);
  addEventListener("scroll", showRest);
  setTimeout(showRest, 10000);
}`);

export const FIRST_PHOTOS_CSS = `
html[data-photos="first-row"] #grid figure:nth-of-type(n + ${FIRST_ROW + 1}) img.thumb, html[data-photos] #grid figure:nth-of-type(n + ${FIRST_SCREEN + 1}) img.thumb { display: none; }
html[data-photos] #create-event .fan img { display: none; }
`;
