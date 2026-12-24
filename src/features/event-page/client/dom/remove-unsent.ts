import { hideToast, showError, showToast } from "../../../../client/dom/toast";
import type { createKeptFiles } from "./kept-files";
import type { Item } from "./unsent-item";

const BEING_SENT = "Another tab is adding this right now. You can delete it once it’s in the album.";
const GONE = "This was already added or removed in another tab.";

type Queue = { unsent: Item[]; kept: ReturnType<typeof createKeptFiles>; takeOut(item: Item): void };

// The guest's Remove for one that didn't upload, unless another tab got to it first.
export function createRemoveUnsent({ unsent, kept, takeOut }: Queue) {
  return async (item: Item): Promise<void> => {
    const claim = await kept.claimToRemove(item);
    const isStillFailed = unsent.includes(item) && item.state === "failed";
    if (!isStillFailed) {
      kept.release(item);
      return;
    }
    if (claim === "being sent") {
      showError(BEING_SENT);
      return;
    }
    hideToast(BEING_SENT);
    takeOut(item);
    if (claim === "gone") showToast(GONE);
  };
}
