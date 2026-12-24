export type Visit = { type: string; transferSize: number };

export function isBackVisit(visit: Visit | undefined): boolean {
  return visit?.type === "back_forward";
}

// Going back, the browser may show the page from its cache as the server first sent it, without what the guest added since.
export function isOldCopy(visit: Visit | undefined): boolean {
  return isBackVisit(visit) && visit?.transferSize === 0;
}
