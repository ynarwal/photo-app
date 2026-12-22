// A small, separate statement of the photo rules, for test/random-photo-actions.test.ts to compare the app with.
// It deliberately shares no code with src/, so a mistake there can't hide here.

export type Reveal = "now" | "never" | "past" | "future";
export type Photo = { id: string; label: string; file: number; owner: string; coUploaders: string[]; isApproved: boolean; isHeld: boolean; album: number | null };
export type Model = {
  photos: Photo[];
  deletedIds: string[];
  albums: number[];
  removedAlbums: number[];
  countedGuests: string[];
  guestLimit: number;
  needsApproval: boolean;
  reveal: Reveal;
  photosMade: number;
};

export function newModel(countedGuests: string[], guestLimit: number): Model {
  return { photos: [], deletedIds: [], albums: [], removedAlbums: [], countedGuests, guestLimit, needsApproval: false, reveal: "now", photosMade: 0 };
}

export const findPhoto = (model: Model, id: string) => model.photos.find((photo) => photo.id === id);
export const findFile = (model: Model, file: number) => model.photos.find((photo) => photo.file === file);

const isUploader = (photo: Photo, guest: string) => photo.owner === guest || photo.coUploaders.includes(guest);

function isPastLimit(model: Model, guest: string): boolean {
  return model.countedGuests.indexOf(guest) >= model.guestLimit;
}

function countGuest(model: Model, guest: string): void {
  if (!model.countedGuests.includes(guest)) model.countedGuests.push(guest);
}

export function addPhoto(model: Model, guest: string, file: number, chosenAlbum: number | null, newId: string): Photo {
  countGuest(model, guest);
  const isHeld = isPastLimit(model, guest);
  const album = chosenAlbum !== null && model.albums.includes(chosenAlbum) ? chosenAlbum : null;
  const copy = findFile(model, file);
  if (copy) {
    if (!isUploader(copy, guest)) copy.coUploaders.push(guest);
    copy.album ??= album;
    if (!isHeld) copy.isHeld = false;
    return copy;
  }
  model.photosMade++;
  const photo = { id: newId, label: `photo ${model.photosMade}`, file, owner: guest, coUploaders: [], isApproved: !model.needsApproval, isHeld, album };
  model.photos.push(photo);
  return photo;
}

export function removePhoto(model: Model, photo: Photo): void {
  model.photos = model.photos.filter((other) => other !== photo);
  model.deletedIds.push(photo.id);
}

// A photo stays for as long as someone who added it hasn't deleted it. It passes to whoever was counted first.
export function deleteAsGuest(model: Model, photo: Photo, guest: string): "allowed" | "refused" {
  if (!isUploader(photo, guest)) return "refused";
  if (photo.owner !== guest) {
    photo.coUploaders = photo.coUploaders.filter((other) => other !== guest);
    return "allowed";
  }
  const [next, ...rest] = [...photo.coUploaders].sort((a, b) => model.countedGuests.indexOf(a) - model.countedGuests.indexOf(b));
  if (next === undefined) {
    removePhoto(model, photo);
    return "allowed";
  }
  photo.owner = next;
  photo.coUploaders = rest;
  photo.isHeld = isPastLimit(model, next);
  return "allowed";
}

export function removeAlbum(model: Model, album: number): void {
  model.albums = model.albums.filter((other) => other !== album);
  model.removedAlbums.push(album);
  for (const photo of model.photos) if (photo.album === album) photo.album = null;
}

export function upgrade(model: Model, guestLimit: number): void {
  model.guestLimit = guestLimit;
  for (const photo of model.photos) {
    const hasUploaderWithinLimit = [photo.owner, ...photo.coUploaders].some((guest) => !isPastLimit(model, guest));
    if (hasUploaderWithinLimit) photo.isHeld = false;
  }
}

export type Viewer = { kind: "host" } | { kind: "guest"; id: string };
export type Surfaces = { files: string[]; grid: string[]; downloads: string[] };

// `files` are the photo addresses that open, `grid` is the event page, and `downloads` is the zip and the slideshow.
export function expectedSurfaces(model: Model, viewer: Viewer): Surfaces {
  const isHost = viewer.kind === "host";
  const isRevealed = model.reveal === "now" || model.reveal === "past";
  const seesOthers = isHost || isRevealed;
  const isOwn = (photo: Photo) => viewer.kind === "guest" && isUploader(photo, viewer.id);
  const isShared = (photo: Photo) => photo.isApproved && !photo.isHeld;
  const ids = (isVisible: (photo: Photo) => boolean) => model.photos.filter(isVisible).map((photo) => photo.id).sort();
  return {
    files: ids((photo) => isHost || isOwn(photo) || (seesOthers && isShared(photo))),
    grid: ids((photo) => isOwn(photo) || (seesOthers && isShared(photo))),
    downloads: ids((photo) => (isOwn(photo) && photo.isApproved) || (seesOthers && isShared(photo))),
  };
}
