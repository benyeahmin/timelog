// =====================================================================
//  main.js – offline support + automatic updates
// =====================================================================

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("service-worker.js");

  // When a new version of the app has been installed, reload once to use it.
  const hadOldVersion = !!navigator.serviceWorker.controller; // false on the very first visit
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloaded || !hadOldVersion) return;
    reloaded = true;
    location.reload();
  });
}
