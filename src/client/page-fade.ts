const FORM_SENT_FROM_KEY = "form-sent-from";

addEventListener("submit", (event) => {
  const isLeavingPage = !event.defaultPrevented;
  if (isLeavingPage) sessionStorage.setItem(FORM_SENT_FROM_KEY, location.pathname);
});

addEventListener("pagereveal", ({ viewTransition }) => {
  const isBackAfterForm = sessionStorage.getItem(FORM_SENT_FROM_KEY) === location.pathname;
  sessionStorage.removeItem(FORM_SENT_FROM_KEY);
  if (!viewTransition || !isBackAfterForm) return;
  viewTransition.ready.catch(() => {});
  viewTransition.skipTransition();
});
