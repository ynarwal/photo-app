import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { GUEST_LIMITS } from "../plans";
import { reviewLists, reviewListsStatement } from "./queries";
import { routes } from "./routes";
import { HeldCard, PHOTO_REVIEW_CSS, ReportedCard, ReviewCard, ReviewDeleteSheet, ReviewSheet } from "./views";

export const photoReview: Feature = {
  name: "photo-review",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  css: PHOTO_REVIEW_CSS,
  hostEventPage: {
    load: (env, event) => ({
      statement: reviewListsStatement(env, event.id),
      render: (result) => {
        const { pending, held, reported } = reviewLists(result);
        const hasPending = pending.length > 0;
        return {
          cardBeforeHeader: reported.length ? ReportedCard({ event, reported }) : undefined,
          cardAfterShare: [
            hasPending ? ReviewCard({ event, pending }) : null,
            held.length ? HeldCard({ event, held, limit: GUEST_LIMITS[event.plan] ?? 0 }) : null,
          ],
          sheetAtEnd: [hasPending ? ReviewSheet({ event }) : null, hasPending || reported.length ? ReviewDeleteSheet() : null],
        };
      },
    }),
  },
};
