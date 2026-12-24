import { trusted } from "../../core/html";
import { EAGER_TILES } from "./tile";

// Once it has the styles, the browser would fetch every other photo along with the first ones.
// The others wait until the page has loaded or is scrolled. Without scripts nothing waits.
export const FIRST_PHOTOS_SCRIPT = trusted(`{
  const root = document.documentElement;
  root.classList.add("first-photos-alone");
  const showRest = () => {
    if (!root.classList.contains("first-photos-alone")) return;
    root.classList.remove("first-photos-alone");
    dispatchEvent(new Event("rest-of-photos"));
  };
  addEventListener("load", showRest);
  addEventListener("scroll", showRest);
  setTimeout(showRest, 10000);
}`);

export const FIRST_PHOTOS_CSS = `
.first-photos-alone #grid figure:nth-of-type(n + ${EAGER_TILES + 1}) img.thumb { display: none; }
.first-photos-alone #create-event .fan img { display: none; }
`;
