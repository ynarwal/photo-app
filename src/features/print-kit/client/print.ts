import { find } from "../../../client/dom/find";
import { reloadWhenKept } from "../../../client/dom/kept-page";

find(document, ".print").addEventListener("click", () => print());
reloadWhenKept();
