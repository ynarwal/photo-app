import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";
import { byId } from "../../../../client/dom/find";
import { hideToast, showError } from "../../../../client/dom/toast";

const PNG_SIZE = 1200;
const CANT_DOWNLOAD = "Couldn’t download the QR code. Check your connection and try again.";

async function drawPng(src: string): Promise<Blob> {
  const response = await fetch(src);
  if (!response.ok) throw new Error(`the QR code answered ${response.status}`);
  const url = URL.createObjectURL(await response.blob());
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = PNG_SIZE;
  canvas.height = PNG_SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("this browser has no canvas to draw on");
  context.fillStyle = "white";
  context.fillRect(0, 0, PNG_SIZE, PNG_SIZE);
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 0, 0, PNG_SIZE, PNG_SIZE);
  URL.revokeObjectURL(url);
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!png) throw new Error("this browser made no picture");
  return png;
}

export function setUpQrPng(): void {
  const pngButton = byId("download-qr-png", HTMLButtonElement);
  const { src, filename } = pngButton.dataset;
  if (src === undefined || filename === undefined) throw new Error("The QR download button has no source or file name");
  pngButton.addEventListener("click", async () => {
    let png: Blob;
    try {
      png = await whileBusy(pngButton, () => drawPng(src));
    } catch (error) {
      console.warn("Couldn’t make the QR code’s PNG.", error);
      refocusAfterBusy(pngButton);
      showError(CANT_DOWNLOAD);
      return;
    }
    refocusAfterBusy(pngButton);
    hideToast(CANT_DOWNLOAD);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(png);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  });
}
