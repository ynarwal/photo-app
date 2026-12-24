import { isPreparing, type ClipWork } from "./_clip-lane";

export type UploadState = "waiting" | "preparing" | "uploading" | "retrying" | "failed" | "sent";
type TileLook = { state: "preparing" | "uploading" | "retrying" | "failed" | "sent"; label: string };

// What an unsent file's tile shows. A video that is being got ready looks different from one on its way.
export function tileLook(item: { state: UploadState; clip: ClipWork | null }): TileLook {
  if (item.state === "failed") return { state: "failed", label: "Didn’t upload" };
  if (item.state === "sent") return { state: "sent", label: "Uploaded" };
  if (item.state === "retrying") return { state: "retrying", label: "Uploading" };
  return isPreparing(item) ? { state: "preparing", label: "Getting ready" } : { state: "uploading", label: "Uploading" };
}
