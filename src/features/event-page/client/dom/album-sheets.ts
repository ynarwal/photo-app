import { byId, find } from "../../../../client/dom/find";
import { whileBusy } from "../../../../client/dom/busy";
import { announceOnPage } from "./page-announce";
import { serverWords } from "../_server-words";

type AlbumSheetsHost = {
  TOKEN: string;
  tabs: HTMLElement[];
  activeAlbum(): string;
  onTab(t: HTMLElement): void;
  setView(changes: Record<string, string>): Promise<boolean>;
};

function showError(el: HTMLElement, message: string): void {
  el.textContent = message;
  el.hidden = false;
}

export function setUpAlbumSheets({ TOKEN, tabs, activeAlbum, onTab, setView }: AlbumSheetsHost): void {
  const filterSheet = byId("filter-sheet", HTMLDialogElement);
  const albumNameSheet = document.getElementById("album-name-sheet") as HTMLDialogElement | null;
  const albumNameInput = document.getElementById("album-name-input") as HTMLInputElement | null;
  const albumNameError = document.getElementById("album-name-error") as HTMLElement | null;
  const albumDeleteSheet = document.getElementById("album-delete-sheet") as HTMLDialogElement | null;
  const albumDeleteError = document.getElementById("album-delete-error") as HTMLElement | null;
  const albumSheet = document.getElementById("album-sheet") as HTMLDialogElement | null;
  let albumNameMode: "new" | "rename" = "new";

  async function albumRequest(form: HTMLElement, path: string, name: string): Promise<Response | null> {
    const save = find(form, "button[type=submit]", HTMLButtonElement);
    const res = await whileBusy(save, () => fetch(`/e/${TOKEN}/albums${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) }).catch(() => null));
    if (res?.ok) return res;
    const refusal = res ? serverWords(await res.text().catch(() => "")) : "Couldn’t save the album. Check your connection and try again.";
    showError(albumNameError!, refusal ?? "Couldn’t save the album.");
    return null;
  }
  function openAlbumNameSheet(mode: "new" | "rename", current: string): void {
    albumNameMode = mode;
    find(albumNameSheet!, "#album-name-title").textContent = mode === "new" ? "New album" : "Rename album";
    find(albumNameSheet!, "#album-name-save").textContent = mode === "new" ? "Create album" : "Rename album";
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
    find(albumSheet!, "#album-go").before(choice);
    tab.click();
  }
  function activeTab(): HTMLElement {
    return tabs.find((t) => t.dataset.album === activeAlbum())!;
  }
  function albumChoice(id: string): HTMLElement {
    return find(albumSheet!, `input[value="${id}"]`).parentElement!;
  }

  document.getElementById("album-new")?.addEventListener("click", () => openAlbumNameSheet("new", ""));
  document.getElementById("album-rename")?.addEventListener("click", () => openAlbumNameSheet("rename", activeTab().textContent ?? ""));
  document.getElementById("album-name-close")?.addEventListener("click", () => albumNameSheet!.close());
  const albumNameForm = document.getElementById("album-name-form");
  albumNameForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = albumNameInput!.value.trim();
    if (!name) {
      showError(albumNameError!, "Enter an album name.");
      return;
    }
    if (albumNameMode === "rename") {
      if (!(await albumRequest(albumNameForm, "/" + activeAlbum() + "/rename", name))) return;
      activeTab().textContent = name;
      albumChoice(activeAlbum()).lastChild!.textContent = " " + name;
      albumNameSheet!.close();
      return;
    }
    const res = await albumRequest(albumNameForm, "", name);
    if (!res) return;
    albumNameSheet!.close();
    filterSheet.close();
    const created: { id: number } = await res.json();
    addAlbumTab(String(created.id), name);
    announceOnPage(`Album ${name} created`);
  });
  document.getElementById("album-delete")?.addEventListener("click", () => {
    albumDeleteError!.hidden = true;
    albumDeleteSheet!.showModal();
  });
  document.getElementById("album-delete-cancel")?.addEventListener("click", () => albumDeleteSheet!.close());
  document.getElementById("album-delete-confirm")?.addEventListener("click", async (e) => {
    const res = await whileBusy(e.currentTarget as HTMLButtonElement, () => fetch(`/e/${TOKEN}/albums/${activeAlbum()}/delete`, { method: "POST" }).catch(() => null));
    if (!res?.ok) {
      showError(albumDeleteError!, "Couldn’t delete the album. Check your connection and try again.");
      return;
    }
    const id = activeAlbum();
    tabs.splice(tabs.findIndex((t) => t.dataset.album === id), 1)[0]!.remove();
    albumChoice(id).remove();
    albumDeleteSheet!.close();
    // The button that opened the question goes away with the album.
    document.getElementById("album-new")?.focus();
    await setView({});
  });
}
