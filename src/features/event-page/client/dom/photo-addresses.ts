// Where a photo's files are. A page that holds a photo itself puts its own addresses on the tile; every other file is the server's.
export function photoAddresses(token: string) {
  const photoUrl = (id: string) => `/e/${token}/photos/${id}`;
  const tileOf = (id: string) => document.querySelector<HTMLElement>(`#grid button.open[data-id="${CSS.escape(id)}"]`);
  return {
    photoUrl,
    displayUrl: (id: string) => tileOf(id)?.dataset.display ?? `${photoUrl(id)}/display`,
    originalUrl: (id: string) => tileOf(id)?.dataset.original ?? `${photoUrl(id)}/original`,
  };
}
