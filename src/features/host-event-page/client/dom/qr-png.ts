import { byId } from "../../../../client/dom/find";

const PNG_SIZE = 1200;

export function setUpQrPng(): void {
  const pngButton = byId("download-qr-png");
  const { src, filename } = pngButton.dataset;
  if (src === undefined || filename === undefined) throw new Error("The QR download button has no source or file name");
  pngButton.addEventListener("click", async () => {
    const svg = await (await fetch(src)).blob();
    const url = URL.createObjectURL(svg);
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = PNG_SIZE;
    canvas.height = PNG_SIZE;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "white";
    context.fillRect(0, 0, PNG_SIZE, PNG_SIZE);
    context.imageSmoothingEnabled = false;
    context.drawImage(image, 0, 0, PNG_SIZE, PNG_SIZE);
    URL.revokeObjectURL(url);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!png) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(png);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  });
}
