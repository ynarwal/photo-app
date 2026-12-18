import { escapeHtml, trusted } from "../core/html";
import { sampleScenes } from "../features/demo";

export const DEMO_LOADER = `<script>${trusted(`
(() => {
const demos = document.querySelectorAll("section[data-demo]");
if (!("IntersectionObserver" in window)) {
  for (const demo of demos) import(demo.dataset.demo);
  return;
}
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    observer.unobserve(entry.target);
    import(entry.target.dataset.demo);
  }
}, { rootMargin: "100% 0px" });
for (const demo of demos) observer.observe(demo);
})();
`)}</script>`;

export function sceneData(): string {
  return `<div id="sample-scenes" data-scenes="${escapeHtml(JSON.stringify(sampleScenes()))}" hidden></div>`;
}
