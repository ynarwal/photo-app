const FORM_SENT_FROM_KEY = "form-sent-from";
const SECOND_TAP_MS = 10_000;

let sentForms = new Map<EventTarget | null, number>();

// Coming back to a page the browser kept, the host may want to send the form again.
addEventListener("pageshow", () => {
  sentForms = new Map();
});

addEventListener("submit", (event) => {
  const isLeavingPage = !event.defaultPrevented;
  if (!isLeavingPage) return;
  const isSecondTap = event.timeStamp - (sentForms.get(event.target) ?? -Infinity) < SECOND_TAP_MS;
  if (isSecondTap) {
    event.preventDefault();
    return;
  }
  sentForms.set(event.target, event.timeStamp);
  sessionStorage.setItem(FORM_SENT_FROM_KEY, location.pathname);
});

addEventListener("pagereveal", ({ viewTransition }) => {
  const isBackAfterForm = sessionStorage.getItem(FORM_SENT_FROM_KEY) === location.pathname;
  sessionStorage.removeItem(FORM_SENT_FROM_KEY);
  if (!viewTransition || !isBackAfterForm) return;
  viewTransition.ready.catch(() => {});
  viewTransition.skipTransition();
});
