async function keepAwake(): Promise<void> {
  try {
    if (navigator.wakeLock && document.visibilityState === "visible") await navigator.wakeLock.request("screen");
  } catch {}
}

export function setUpBigScreen(): void {
  document.addEventListener("visibilitychange", keepAwake);
  document.addEventListener(
    "click",
    () => {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    },
    { once: true },
  );
  void keepAwake();
}
