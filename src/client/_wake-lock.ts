type SentinelLike = { release(): Promise<void> };
type WakeLockNavigator = { wakeLock?: { request(type: "screen"): Promise<SentinelLike> } };
type VisibilityDocument = {
  visibilityState: string;
  addEventListener(type: "visibilitychange", listener: () => void): void;
};

// Holds a screen wake lock while `busy` is true and the page is visible; does nothing where unsupported.
export function createWakeLock(nav: object, doc: VisibilityDocument): (busy: boolean) => void {
  const { wakeLock } = nav as WakeLockNavigator;
  let isBusy = false;
  let sentinel: SentinelLike | null = null;
  let isRequesting = false;

  async function sync(): Promise<void> {
    if (!wakeLock) return;
    const shouldHold = isBusy && doc.visibilityState === "visible";
    if (!shouldHold && sentinel) {
      const held = sentinel;
      sentinel = null;
      await held.release().catch(() => {});
      return;
    }
    if (!shouldHold || sentinel || isRequesting) return;
    isRequesting = true;
    try {
      sentinel = await wakeLock.request("screen");
    } catch {
      isRequesting = false;
      return;
    }
    isRequesting = false;
    await sync();
  }

  doc.addEventListener("visibilitychange", () => void sync());
  return (busy) => {
    isBusy = busy;
    void sync();
  };
}
