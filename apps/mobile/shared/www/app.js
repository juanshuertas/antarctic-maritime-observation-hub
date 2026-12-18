// O.L.E.A. móvil: pantalla de inicio compartida por las apps de iPhone y Android.
// Abre las secciones del sitio público de O.L.E.A. dentro de la misma vista web.
// Las apps nativas cargan esta página desde el paquete de la app, así que se ve
// aunque no haya conexión. Si una sección no carga, la app vuelve aquí con
// ?offline=1&retry=<dirección> para ofrecer el reintento.
(function () {
  'use strict';

  var SITE = 'https://juanshuertas.github.io/antarctic-maritime-observation-hub/olea/';
  var APP_VERSION = '0.1.0';

  var params = new URLSearchParams(window.location.search);
  var retryUrl = params.get('retry');
  var cameFromError = params.get('offline') === '1';

  var notice = document.getElementById('offline');
  var noticeText = document.getElementById('offline-text');
  var retryBtn = document.getElementById('retry');

  function isSiteUrl(url) {
    return typeof url === 'string' && url.indexOf(SITE) === 0;
  }

  function showOffline(message) {
    notice.hidden = false;
    if (message) noticeText.textContent = message;
    if (isSiteUrl(retryUrl)) retryBtn.hidden = false;
  }

  function hideOffline() {
    if (!cameFromError) notice.hidden = true;
  }

  function open(route) {
    if (!navigator.onLine) {
      showOffline('El observatorio usa datos en vivo; conéctate a internet para abrirlo.');
      return;
    }
    window.location.href = SITE + route;
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-route]'), function (el) {
    el.addEventListener('click', function (event) {
      event.preventDefault();
      open(el.getAttribute('data-route'));
    });
  });

  retryBtn.addEventListener('click', function () {
    if (isSiteUrl(retryUrl)) window.location.href = retryUrl;
  });

  if (cameFromError) {
    showOffline('No se pudo abrir esa sección. Revisa la conexión e inténtalo de nuevo.');
  } else if (!navigator.onLine) {
    showOffline();
  }
  window.addEventListener('offline', function () { showOffline(); });
  window.addEventListener('online', hideOffline);

  var platform = /Android/i.test(navigator.userAgent) ? 'Android' : 'iPhone';
  document.getElementById('version').textContent = 'App ' + APP_VERSION + ' · ' + platform;
})();
