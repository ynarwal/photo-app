type ChallengesHost = {
  selectAlbum(id: string): void;
  startUpload(): void;
};

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

export function setUpChallenges({ selectAlbum, startUpload }: ChallengesHost): (album: string) => void {
  for (const button of document.querySelectorAll<HTMLElement>("#challenges .challenge")) {
    button.addEventListener("click", () => {
      selectAlbum(button.dataset.album!);
      startUpload();
    });
  }
  function markChallengeDone(album: string): void {
    const button = document.querySelector(`#challenges .challenge[data-album="${album}"]`);
    if (!button) return;
    const count = button.querySelector<HTMLElement>(".count")!;
    const photos = Number(count.dataset.count) + 1;
    count.dataset.count = String(photos);
    count.textContent = photos === 1 ? "1 photo" : photos + " photos";
    if (button.classList.contains("done")) return;
    button.classList.add("done");
    byId("challenge-state-" + album).textContent = "Done. Tap to add another photo.";
    const tally = byId("challenges-tally");
    tally.textContent = document.querySelectorAll("#challenges .challenge.done").length + " of " + tally.dataset.total + " done";
  }
  return markChallengeDone;
}
