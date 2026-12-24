// A photo that starts again by itself counts once in the host's failed uploads, however often it fails.
export async function reportFailure(token: string, item: { isReported?: boolean }): Promise<void> {
  const res = await fetch(`/e/${token}/upload-failed`, { method: "POST", keepalive: true }).catch(() => null);
  item.isReported = res !== null && res.ok;
}
