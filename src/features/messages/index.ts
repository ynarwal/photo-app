import type { Feature } from "../../core/feature";
import { MESSAGES_CSS, MessagesButton, MessagesSheet, messageEvent } from "./views";

export const messages: Feature = {
  name: "messages",
  hostEventPage: {
    css: MESSAGES_CSS,
    shareAction: () => MessagesButton(),
    sheet: (event) => MessagesSheet({ event: messageEvent(event) }),
  },
};
