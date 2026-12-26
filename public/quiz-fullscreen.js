// Request fullscreen only from a user's start action, never on mobile/tablet.
export function enterDesktopFullscreen() {
  const ua = navigator.userAgent || "";
  const mobile = navigator.userAgentData?.mobile === true ||
    /Android|iPhone|iPad|iPod|Mobile|Windows Phone|Silk|Kindle|Tablet/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ||
    (matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches);
  if (mobile || document.fullscreenElement || !document.fullscreenEnabled ||
      typeof document.documentElement.requestFullscreen !== "function") return;
  // The request must happen synchronously inside the click/submit handler.
  // If the browser refuses, gameplay continues normally.
  try { document.documentElement.requestFullscreen()?.catch(() => {}); } catch {}
}
