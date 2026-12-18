type ElementClass<T extends Element> = abstract new (...args: never[]) => T;

function expectType<T extends Element>(element: Element, description: string, type: ElementClass<T>): T {
  if (element instanceof type) return element;
  throw new Error(`${description} is a ${element.constructor.name}, expected ${type.name}`);
}

export function byId(id: string): HTMLElement;
export function byId<T extends Element>(id: string, type: ElementClass<T>): T;
export function byId(id: string, type: ElementClass<Element> = HTMLElement): Element {
  const element = document.getElementById(id);
  if (!element) throw new Error(`No element with id "${id}"`);
  return expectType(element, `Element "#${id}"`, type);
}

export function find(root: ParentNode, selector: string): HTMLElement;
export function find<T extends Element>(root: ParentNode, selector: string, type: ElementClass<T>): T;
export function find(root: ParentNode, selector: string, type: ElementClass<Element> = HTMLElement): Element {
  const element = root.querySelector(selector);
  if (!element) throw new Error(`No element matches "${selector}"`);
  return expectType(element, `Element "${selector}"`, type);
}

export function closest(element: Element, selector: string): HTMLElement;
export function closest<T extends Element>(element: Element, selector: string, type: ElementClass<T>): T;
export function closest(element: Element, selector: string, type: ElementClass<Element> = HTMLElement): Element {
  const found = element.closest(selector);
  if (!found) throw new Error(`No ancestor matches "${selector}"`);
  return expectType(found, `Ancestor "${selector}"`, type);
}
