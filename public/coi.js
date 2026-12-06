// Registers public/sw.js (cross-origin isolation and offline use) on every page, before the app.
// Loaded as a classic script at the top of <head>. When the page is not isolated yet, reloads once
// so the worker can add the isolation headers. Guarded by sessionStorage so a browser that cannot
// be isolated never reload-loops; the app then runs single-threaded and reports
// crossOriginIsolated = false. Hosts that send the headers themselves (dev and preview servers)
// still get the worker, for offline use.
(function () {
  var KEY = 'canta-coi-reloaded';
  var isolated = window.crossOriginIsolated;
  if (isolated) sessionStorage.removeItem(KEY);
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return;
  var root = new URL('./', document.currentScript.src);
  function reloadOnce() {
    if (sessionStorage.getItem(KEY)) return;
    sessionStorage.setItem(KEY, '1');
    location.reload();
  }
  navigator.serviceWorker.register(new URL('sw.js', root), { scope: root.pathname }).then(
    function (registration) {
      if (isolated) return;
      if (navigator.serviceWorker.controller) {
        // Controlled but not isolated (e.g. first load after an update): try one reload.
        reloadOnce();
        return;
      }
      navigator.serviceWorker.addEventListener('controllerchange', reloadOnce);
      if (registration.active && !navigator.serviceWorker.controller) reloadOnce();
    },
    function (error) {
      console.warn('Canta: service worker registration failed', error);
    },
  );
})();
