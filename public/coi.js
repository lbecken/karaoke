// Registers public/sw.js and reloads once so the page becomes cross-origin isolated.
// Loaded as a classic script at the top of <head> on every page, before the app.
// Guarded by sessionStorage so a browser that cannot be isolated never reload-loops;
// the app then runs single-threaded and reports crossOriginIsolated = false.
(function () {
  var KEY = 'canta-coi-reloaded';
  if (window.crossOriginIsolated) {
    sessionStorage.removeItem(KEY);
    return;
  }
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return;
  var root = new URL('./', document.currentScript.src);
  function reloadOnce() {
    if (sessionStorage.getItem(KEY)) return;
    sessionStorage.setItem(KEY, '1');
    location.reload();
  }
  navigator.serviceWorker.register(new URL('sw.js', root), { scope: root.pathname }).then(
    function (registration) {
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
