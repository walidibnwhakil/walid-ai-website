/* Wakes the free chat server early so the first message does not wait for it.
   On the chat page it pings straight away; on other pages it pings when a
   visitor points at, touches or focuses a link to the chat. The /health
   endpoint does not call any AI provider, so it uses no AI quota. */
(function () {
  'use strict';
  var API = String(window.WALID_AI_API || 'https://walid-ai-backend.onrender.com').replace(/\/$/, '');
  var KEY = 'walidWarmAt';
  var MIN_GAP_MS = 4 * 60 * 1000;
  function recent() {
    try { return Date.now() - Number(sessionStorage.getItem(KEY) || 0) < MIN_GAP_MS; } catch (error) { return false; }
  }
  function warm() {
    if (recent()) return;
    try { sessionStorage.setItem(KEY, String(Date.now())); } catch (error) { /* private mode */ }
    try {
      fetch(API + '/health', { mode: 'no-cors', cache: 'no-store', keepalive: true }).catch(function () {});
    } catch (error) { /* ignore */ }
  }
  function isChatLink(node) {
    var link = node && node.closest ? node.closest('a[href]') : null;
    if (!link) return false;
    try {
      var url = new URL(link.getAttribute('href'), location.href);
      return url.origin === location.origin && /^\/chat\/?$/.test(url.pathname);
    } catch (error) { return false; }
  }
  if (/^\/chat\/?$/.test(location.pathname)) { warm(); return; }
  ['pointerover', 'touchstart', 'focusin'].forEach(function (type) {
    document.addEventListener(type, function (event) { if (isChatLink(event.target)) warm(); }, { passive: true, capture: true });
  });
})();
