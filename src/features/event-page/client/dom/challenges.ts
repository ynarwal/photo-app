import { closest, find } from "../../../../client/dom/find";

type ChallengesHost = {
  selectAlbum(id: string): void;
  startUpload(album: string): void;
};

export function setUpChallenges({ selectAlbum, startUpload }: ChallengesHost): (album: string) => void {
  for (const button of document.querySelectorAll<HTMLElement>("#challenges .challenge")) {
    button.addEventListener("click", () => {
      const album = button.dataset.album!;
      selectAlbum(album);
      startUpload(album);
    });
  }
  function markChallengeDone(album: string): void {
    const button = document.querySelector(`#challenges .challenge[data-album="${album}"]`);
    if (!button) return;
    const count = find(button, ".count");
    const photos = Number(count.dataset.count) + 1;
    count.dataset.count = String(photos);
    count.textContent = photos === 1 ? "1 photo" : photos + " photos";
    if (button.classList.contains("done")) return;
    const section = closest(button, "#challenges");
    button.classList.add("done");
    find(section, "#challenge-state-" + album).textContent = "Done. Tap to add another photo.";
    const tally = find(section, "#challenges-tally");
    tally.textContent = document.querySelectorAll("#challenges .challenge.done").length + " of " + tally.dataset.total + " done";
  }
  return markChallengeDone;
}
