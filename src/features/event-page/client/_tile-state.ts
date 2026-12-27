export type UploadState = "waiting" | "uploading" | "retrying" | "failed" | "sent";
type TileLook = { state: "uploading" | "retrying" | "failed" | "sent"; label: string };

// What an unsent photo's tile shows.
export function tileLook(state: UploadState): TileLook {
  if (state === "failed") return { state: "failed", label: "Didn’t upload" };
  if (state === "sent") return { state: "sent", label: "Uploaded" };
  if (state === "retrying") return { state: "retrying", label: "Uploading" };
  return { state: "uploading", label: "Uploading" };
}
