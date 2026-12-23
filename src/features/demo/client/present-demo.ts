import { find } from "../../../client/dom/find";
import { openOnceSeen, wirePresent } from "../../../client/dom/present";

const present = find(document, ".present");
openOnceSeen(present, wirePresent(present));
