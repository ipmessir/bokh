/* guard.js — loaded FIRST on every page. FLAT LAYOUT (no folders).
   1) forces HTTPS and removes "www." (GitHub Pages also redirects when "Enforce HTTPS" is ON in Settings → Pages)
   2) frame-busting (anti-clickjacking) because GitHub Pages cannot send X-Frame-Options */
(function () {
  var h = location.hostname, local = h === 'localhost' || h === '127.0.0.1';
  if (!local) {
    if (location.protocol === 'http:') { location.replace('https://' + h.replace(/^www\./, '') + location.pathname + location.search + location.hash); return; }
    if (/^www\./.test(h)) { location.replace('https://' + h.slice(4) + location.pathname + location.search + location.hash); return; }
  }
  if (window.top !== window.self) { try { window.top.location = window.self.location; } catch (e) { } document.documentElement.hidden = true; }
})();
