const CHECK_TIMEOUT_MS = 5000;

type Unsaved = { token: string; isAny(): boolean };

// The page as the server gives it now, or null when no answer came.
async function askServer(): Promise<string | null> {
  const res = await fetch(location.href, { cache: "no-store", signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) }).catch(() => null);
  const isAnswer = res !== null && res.status < 500;
  return isAnswer ? res.text().catch(() => null) : null;
}

async function reloadIfAnswered(unsaved: Unsaved | undefined): Promise<void> {
  const fresh = await askServer();
  if (fresh === null) {
    addEventListener("online", () => reloadIfAnswered(unsaved), { once: true });
    return;
  }
  const keepsUnsaved = unsaved?.isAny() === true && fresh.includes(unsaved.token);
  if (keepsUnsaved) return;
  window.onbeforeunload = null;
  location.reload();
  await new Promise(() => {});
}

// Back can bring a host's page from the browser's memory with a link that has been revoked, even with `no-store`. It stays hidden until the server answers, and shows as it was left when nothing answers.
export function reloadWhenKept(unsaved?: Unsaved): void {
  addEventListener("pageshow", async ({ persisted }) => {
    if (!persisted) return;
    const page = document.documentElement;
    page.style.visibility = "hidden";
    await reloadIfAnswered(unsaved);
    page.style.visibility = "";
  });
}
