import { setUpDropPhotos } from "./drop-photos";

export type PhotoSource = "camera" | "gallery";

type PhotoPickerParts = {
  pick: HTMLInputElement;
  shutter: HTMLElement;
  camera: HTMLElement;
  dropHint: HTMLElement;
  albumSheet: HTMLDialogElement | null;
  hasName(): boolean;
  askName(then: () => void, opener: HTMLElement): void;
  uploadAlbum(): string;
  setUploadAlbum(album: string): void;
};

export type PhotoPicker = {
  startUpload(source?: PhotoSource): void;
  uploadButton(): HTMLElement;
};

export function setUpPhotoPicker(parts: PhotoPickerParts): PhotoPicker {
  const { pick, shutter, camera, albumSheet } = parts;
  let uploadSource: PhotoSource = "gallery";

  function uploadButton(): HTMLElement {
    return uploadSource === "camera" ? camera : shutter;
  }

  function openPicker(source: PhotoSource): void {
    if (source === "camera") pick.setAttribute("capture", "environment");
    else pick.removeAttribute("capture");
    pick.multiple = source === "gallery";
    pick.click();
  }

  function startUpload(source: PhotoSource = "gallery"): void {
    uploadSource = source;
    if (parts.hasName()) {
      openPicker(source);
      return;
    }
    parts.askName(() => openPicker(source), uploadButton());
  }

  // Hands photos to the upload queue as if they were picked.
  function pickFiles(files: File[]): void {
    const picked = new DataTransfer();
    for (const file of files) picked.items.add(file);
    pick.files = picked.files;
    pick.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function addPhotos(files: File[]): void {
    uploadSource = "gallery";
    if (parts.hasName()) {
      pickFiles(files);
      return;
    }
    parts.askName(() => pickFiles(files), uploadButton());
  }

  function chooseAlbumThenUpload(source: PhotoSource): void {
    uploadSource = source;
    const albumChoices = albumSheet ? [...albumSheet.querySelectorAll("input")] : [];
    if (parts.hasName() && albumSheet && albumChoices.length > 1) {
      for (const r of albumChoices) r.checked = r.value === parts.uploadAlbum();
      albumSheet.showModal();
      return;
    }
    startUpload(source);
  }

  setUpDropPhotos({ shutter, hint: parts.dropHint, addPhotos });
  shutter.addEventListener("click", () => chooseAlbumThenUpload("gallery"));
  camera.addEventListener("click", () => chooseAlbumThenUpload("camera"));
  if (albumSheet) {
    albumSheet.querySelector("#album-go")?.addEventListener("click", () => {
      const checked = albumSheet.querySelector<HTMLInputElement>("input:checked");
      if (checked) parts.setUploadAlbum(checked.value);
      albumSheet.close();
      openPicker(uploadSource);
    });
    albumSheet.querySelector("#album-cancel")?.addEventListener("click", () => albumSheet.close());
  }

  return { startUpload, uploadButton };
}
