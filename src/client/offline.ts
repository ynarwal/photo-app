// After the page has loaded, so the copies the worker saves don't slow it down.
if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js"));
