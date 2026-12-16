import { whileBusy } from "../../../../client/dom/busy";

type AlbumSheetsHost = {
  TOKEN: string;
  tabs: HTMLElement[];
  activeAlbum(): string;
  onTab(t: HTMLElement): void;
  selectAlbum(id: string): void;
  setView(changes: Record<string, string>): Promise<boolean>;
};

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function showError(el: HTMLElement, message: string): void {
  el.textContent = message;
  el.hidden = false;
}

export function setUpAlbumSheets({ TOKEN, tabs, activeAlbum, onTab, selectAlbum, setView }: AlbumSheetsHost): void {
  const filterSheet = byId<HTMLDialogElement>("filter-sheet");
  const albumNameSheet = document.getElementById("album-name-sheet") as HTMLDialogElement | null;
  const albumNameInput = document.getElementById("album-name-input") as HTMLInputElement | null;
  const albumNameError = document.getElementById("album-name-error") as HTMLElement | null;
  const albumDeleteSheet = document.getElementById("album-delete-sheet") as HTMLDialogElement | null;
  const albumDeleteError = document.getElementById("album-delete-error") as HTMLElement | null;
  const albumSheet = document.getElementById("album-sheet") as HTMLDialogElement | null;
  let albumNameMode: "new" | "rename" = "new";

  async function albumRequest(path: string, name: string): Promise<Response | null> {
    const res = await fetch(`/e/${TOKEN}/albums${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    if (res.ok) return res;
    showError(albumNameError!, (await res.text()) || "Couldn’t save the album.");
    return null;
  }
  function openAlbumNameSheet(mode: "new" | "rename", current: string): void {
    albumNameMode = mode;
    byId("album-name-title").textContent = mode === "new" ? "New album" : "Rename album";
    byId("album-name-save").textContent = mode === "new" ? "Create album" : "Rename album";
    albumNameInput!.value = current;
    albumNameError!.hidden = true;
    albumNameSheet!.showModal();
    albumNameInput!.select();
  }
  function addAlbumTab(id: string, name: string): void {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "tab";
    tab.dataset.album = id;
    tab.setAttribute("aria-pressed", "false");
    tab.textContent = name;
    tab.addEventListener("click", () => onTab(tab));
    tabs.push(tab);
    byId("tabs").insertBefore(tab, document.getElementById("guestbook-tab"));
    const choice = document.createElement("label");
    choice.className = "choice";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "upload-album";
    radio.value = id;
    choice.append(radio, " " + name);
    albumSheet!.querySelector("#album-go")!.before(choice);
    selectAlbum(id);
  }
  function activeTab(): HTMLElement {
    return tabs.find((t) => t.dataset.album === activeAlbum())!;
  }
  function albumChoice(id: string): HTMLElement {
    return albumSheet!.querySelector(`input[value="${id}"]`)!.parentElement!;
  }

  document.getElementById("album-new")?.addEventListener("click", () => openAlbumNameSheet("new", ""));
  document.getElementById("album-rename")?.addEventListener("click", () => openAlbumNameSheet("rename", activeTab().textContent ?? ""));
  document.getElementById("album-name-close")?.addEventListener("click", () => albumNameSheet!.close());
  document.getElementById("album-name-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = albumNameInput!.value.trim();
    if (!name) {
      showError(albumNameError!, "Enter an album name.");
      return;
    }
    if (albumNameMode === "rename") {
      if (!(await albumRequest("/" + activeAlbum() + "/rename", name))) return;
      activeTab().textContent = name;
      albumChoice(activeAlbum()).lastChild!.textContent = " " + name;
      albumNameSheet!.close();
      return;
    }
    const res = await albumRequest("", name);
    if (!res) return;
    albumNameSheet!.close();
    filterSheet.close();
    const created: { id: number } = await res.json();
    addAlbumTab(String(created.id), name);
  });
  document.getElementById("album-delete")?.addEventListener("click", () => {
    albumDeleteError!.hidden = true;
    albumDeleteSheet!.showModal();
  });
  document.getElementById("album-delete-cancel")?.addEventListener("click", () => albumDeleteSheet!.close());
  document.getElementById("album-delete-confirm")?.addEventListener("click", async (e) => {
    const res = await whileBusy(e.currentTarget as HTMLButtonElement, () => fetch(`/e/${TOKEN}/albums/${activeAlbum()}/delete`, { method: "POST" }));
    if (!res.ok) {
      showError(albumDeleteError!, "Couldn’t delete the album.");
      return;
    }
    const id = activeAlbum();
    tabs.splice(tabs.findIndex((t) => t.dataset.album === id), 1)[0]!.remove();
    albumChoice(id).remove();
    albumDeleteSheet!.close();
    await setView({});
  });
}
