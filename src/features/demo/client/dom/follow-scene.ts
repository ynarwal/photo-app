import type { SampleScene, SampleScenes } from "../../scene-types";
import { chosenKind, qrDrawing } from "../_sample-scene";

export function find<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`The landing demo is missing ${selector}`);
  return element;
}

const scenes: SampleScenes = JSON.parse(find<HTMLElement>(document, "#sample-scenes").dataset.scenes ?? "{}");

export function drawQr(svg: SVGElement, squares: string): void {
  const { viewBox, path } = qrDrawing(squares);
  svg.setAttribute("viewBox", viewBox);
  find(svg, "path").setAttribute("d", path);
}

export function followScene(section: HTMLElement, show: (scene: SampleScene) => void): void {
  const update = () => {
    const scene = scenes[chosenKind(location.search, scenes)];
    if (!scene) return;
    section.style.setProperty("--wrapper-cobalt", scene.fill);
    show(scene);
  };
  update();
  document.addEventListener("landing:kind", update);
}
