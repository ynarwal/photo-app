// Chrome on Android would lay its "Add to Home screen" bar over the Add photos button and the open photo's actions.
addEventListener("beforeinstallprompt", (e) => e.preventDefault());

// After the page has loaded, so the copies the worker saves don't slow it down.
if ("serviceWorker" in navigator) {
  addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error: DOMException) => {
      // Firefox refuses while the page is being left, and the next page asks again.
      const isPageLeft = error.name === "InvalidStateError";
      if (!isPageLeft) throw error;
    });
  });
}
