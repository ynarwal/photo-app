export function setUpLinkToggle(): void {
  const linkText = document.querySelector<HTMLElement>("#qr-sheet .link");
  const host = linkText?.querySelector(".link-host");
  const path = linkText?.querySelector(".link-path");
  if (!linkText || !host || !path) return;
  const { link = "", short = "" } = linkText.dataset;

  const toggle = () => {
    const isOpen = linkText.classList.toggle("open");
    const shown = isOpen ? link : short;
    const pathAt = shown.indexOf("/e/");
    host.textContent = shown.slice(0, pathAt);
    path.textContent = shown.slice(pathAt);
    linkText.setAttribute("aria-expanded", String(isOpen));
  };
  linkText.addEventListener("click", toggle);
  linkText.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    toggle();
  });
}
