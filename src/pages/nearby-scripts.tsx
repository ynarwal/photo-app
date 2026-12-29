import { trusted } from "../core/html";

// Each section's script loads when its section comes near the screen. If it can't load, the controls it needs stay hidden.
// data-scripted is set at once so the controls show without a jump; data-script-ready only once the script has run.
const LOAD_NEARBY_SCRIPTS = trusted(`
(() => {
const sections = document.querySelectorAll("[data-nearby-script]");
const setScripted = (section, isScripted) => {
  section.toggleAttribute("data-scripted", isScripted);
  for (const control of section.querySelectorAll("[data-needs-script]")) control.hidden = !isScripted;
};
const load = (section) => import(section.dataset.nearbyScript)
  .then(() => section.setAttribute("data-script-ready", ""), () => setScripted(section, false));
const observer = "IntersectionObserver" in window && new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    observer.unobserve(entry.target);
    load(entry.target);
  }
}, { rootMargin: "800px 0px" });
for (const section of sections) {
  setScripted(section, true);
  if (observer) observer.observe(section);
  else load(section);
}
})();
`);

export function NearbyScripts() {
  return <script dangerouslySetInnerHTML={{ __html: LOAD_NEARBY_SCRIPTS }} />;
}
