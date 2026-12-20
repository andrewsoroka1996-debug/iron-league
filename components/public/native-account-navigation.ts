import type { MouseEvent } from "react";

// Feedback only for a same-tab, ordinary cabinet click. Keep the original
// document navigation: no route prefetch, interception, or auth changes.
export function showNativeAccountNavigation(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey ||
      event.ctrlKey || event.shiftKey || event.altKey) return;

  const anchor = event.currentTarget;
  const view = anchor.ownerDocument.defaultView;
  if (!view || anchor.getAttribute("href") !== "/account" ||
      (anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download") ||
      view.location.pathname === "/account" || anchor.hasAttribute("data-il-nav-pending")) return;

  anchor.setAttribute("data-il-nav-pending", "");
  // Clear before a history snapshot (including bfcache) and if navigation is
  // cancelled. This timer only removes feedback; it never delays navigation.
  const reset = () => {
    anchor.removeAttribute("data-il-nav-pending");
    view.clearTimeout(timeout);
    view.removeEventListener("pagehide", reset);
  };
  const timeout = view.setTimeout(reset, 8000);
  view.addEventListener("pagehide", reset, { once: true });
}
