// How well a face test did, from each photo's best score and the photos the tester says they are in.

export type CheckedPhoto = { id: string; score: number; faces: number; bytes: number; usedBiggerCopy: boolean };
export type Tally = { mine: number; found: number; correct: number; wrong: number };
export type TestRun = { photos: CheckedPhoto[]; seconds: number; loadSeconds: number; failed: number };

const SCORES_TO_TRY = [0.3, 0.34, 0.36, 0.38, 0.42, 0.46, 0.5];
const PHOTOS_IN_GOAL = 300;

export function tally(photos: CheckedPhoto[], mine: ReadonlySet<string>, matchScore: number): Tally {
  const found = photos.filter((photo) => photo.score >= matchScore);
  const correct = found.filter((photo) => mine.has(photo.id)).length;
  return { mine: photos.filter((photo) => mine.has(photo.id)).length, found: found.length, correct, wrong: found.length - correct };
}

function share(part: number, whole: number): string {
  return whole === 0 ? "none yet" : `${Math.round((part / whole) * 100)}% (${part} of ${whole})`;
}

export function resultRows(run: TestRun, mine: ReadonlySet<string>, matchScore: number): [string, string][] {
  const { photos, seconds, loadSeconds, failed } = run;
  const counts = tally(photos, mine, matchScore);
  const megabytes = photos.reduce((sum, photo) => sum + photo.bytes, 0) / 1_000_000;
  const secondsPerGoal = photos.length === 0 ? 0 : (seconds / photos.length) * PHOTOS_IN_GOAL;
  return [
    ["Your photos it found", counts.mine === 0 ? "Tap your photos first" : share(counts.correct, counts.mine)],
    ["Found photos that are wrong", counts.mine === 0 ? "Tap your photos first" : share(counts.wrong, counts.found)],
    ["Photos checked", failed === 0 ? `${photos.length}` : `${photos.length}, and ${failed} failed`],
    ["Time", `${seconds.toFixed(1)} s`],
    [`Time for ${PHOTOS_IN_GOAL} photos`, `${secondsPerGoal.toFixed(0)} s`],
    ["Photo data", `${megabytes.toFixed(1)} MB`],
    ["Needed the bigger copy", `${photos.filter((photo) => photo.usedBiggerCopy).length}`],
    ["Loading the models", `${loadSeconds.toFixed(1)} s`],
  ];
}

// Text to paste to whoever is tuning the match score. It holds numbers only, no names, links or photo ids.
export function resultText(run: TestRun, mine: ReadonlySet<string>, matchScore: number, phone: string): string {
  const scoresOf = (isMine: boolean) =>
    run.photos
      .filter((photo) => photo.faces > 0 && mine.has(photo.id) === isMine)
      .map((photo) => photo.score.toFixed(2))
      .sort()
      .join(" ");
  const tries = SCORES_TO_TRY.map((score) => {
    const { correct, wrong, mine: total } = tally(run.photos, mine, score);
    return `${score.toFixed(2)}: found ${correct} of ${total}, ${wrong} wrong`;
  });
  return [
    `Phone: ${phone}`,
    `Match score: ${matchScore.toFixed(2)}`,
    ...resultRows(run, mine, matchScore).map(([name, value]) => `${name}: ${value}`),
    ...tries,
    `Scores of my photos: ${scoresOf(true)}`,
    `Scores of other photos: ${scoresOf(false)}`,
  ].join("\n");
}
