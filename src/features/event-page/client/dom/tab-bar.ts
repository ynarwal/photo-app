export function scrollTabIntoView(tab: HTMLElement, bar: HTMLElement): void {
  const barBox = bar.getBoundingClientRect();
  const box = tab.getBoundingClientRect();
  if (box.left < barBox.left) bar.scrollLeft -= barBox.left - box.left;
  else if (box.right > barBox.right) bar.scrollLeft += box.right - barBox.right;
}
