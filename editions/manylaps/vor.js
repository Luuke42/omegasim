// ManyLaps edition: runs BEFORE the OmegaSim script (tools/build_manylaps.py puts it into the head).
//
// 1. window.OMEGA_EDITION = 'manylaps' (60d-virtuell.js builds outer kerbs only, 98z-manylaps.js takes over the screen).
// 2. Nothing leaves the device while there is no ethics approval (MANYLAPS_SENDEN in 98z-manylaps.js stays false):
//    fetch/XMLHttpRequest/sendBeacon/WebSocket only for GET requests to this origin (the app's own files); everything
//    else is refused and listed in window.__mlBlockiert. The Content-Security-Policy in the head (connect-src 'self')
//    is the second lock.
// 3. Own storage: GitHub Pages serves btsr (OmegaSim) and manylaps from the same origin (lukasroeseler.github.io), so
//    both would share localStorage. Every key of this edition is stored as "manylaps:<key>"; OmegaSim's settings are
//    neither read nor changed.
// 3b. Loading symbol (v1.8.136, ordered: "nicht das streckenteil sondern eine sich drehende felge"): OmegaSim shows a spinning
//    track piece while it loads (src/59-lade.js ladeAnimationHtml). In ManyLaps that function uses window.OMEGA_LADE_EBENE
//    instead: a sporty multi-spoke wheel rim as small inline SVG (no brand names, no logos), also used by lade.html.
// 4. No service worker (OmegaSim registers sw.js for offline use; the study is always loaded fresh).
(function () {
  'use strict';
  window.OMEGA_EDITION = 'manylaps';
  // Kerbs on both sides, all red and yellow (01.12.2026: "make them all red and yellow not blue/white and red/white"):
  // yellow base with red arrows on the left and the right edge (60d-virtuell.js, vfRandTexturDaten).
  window.OMEGA_RAND_FARBEN = { grund: [246, 196, 18], pfeile: ['rgb(214,36,30)', 'rgb(214,36,30)'] };
  // Felge: Reifen (dunkel mit hellem Rand), silberner Felgenrand, fuenf Doppelspeichen, Nabe mit fuenf Radmuttern, ein rotes
  // Ventil (damit man die Drehung sieht). Gezeichnet in einem 100er Raster, Mitte (50, 50).
  function felge() {
    var P = function (r, w, a) { return [50 + r * Math.cos(a) - w * Math.sin(a), 50 + r * Math.sin(a) + w * Math.cos(a)]; };
    var f = function (n) { return Math.round(n * 100) / 100; };
    var s = '<svg class="ml-felge" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">'
      + '<circle cx="50" cy="50" r="47.5" fill="#1d2127" stroke="#6b7684" stroke-width="2.2"/>'
      + '<circle cx="50" cy="50" r="42" fill="none" stroke="#3a414b" stroke-width="1.4" stroke-dasharray="3.4 2.6"/>'
      + '<circle cx="50" cy="50" r="38.5" fill="#e3e7ed" stroke="#8d97a4" stroke-width="1.4"/>'
      + '<circle cx="50" cy="50" r="34.5" fill="#10141a"/>';
    for (var k = 0; k < 5; k++) {
      for (var d = -1; d <= 1; d += 2) {
        var a = k * Math.PI * 2 / 5 + d * 0.2;
        var q = [P(9, 3.6, a), P(35, 2.3, a), P(35, -2.3, a), P(9, -3.6, a)];
        s += '<polygon fill="#dfe4ea" stroke="#9aa4b0" stroke-width="0.6" stroke-linejoin="round" points="' + q.map(function (p) { return f(p[0]) + ',' + f(p[1]); }).join(' ') + '"/>';
      }
    }
    s += '<circle cx="50" cy="50" r="12" fill="#eef1f5" stroke="#7b8591" stroke-width="1.2"/><circle cx="50" cy="50" r="4.2" fill="#1b2027"/>';
    for (var n = 0; n < 5; n++) { var b = P(8, 0, n * Math.PI * 2 / 5 + Math.PI / 5); s += '<circle cx="' + f(b[0]) + '" cy="' + f(b[1]) + '" r="1.7" fill="#505967"/>'; }
    var v = P(36.5, 0, -Math.PI / 3);
    s += '<circle cx="' + f(v[0]) + '" cy="' + f(v[1]) + '" r="2.1" fill="#d6241e" stroke="#fff" stroke-width="0.6"/></svg>';
    return s;
  }
  window.OMEGA_LADE_EBENE = felge();
  var blockiert = window.__mlBlockiert = [];
  var hier = location.origin;
  function eigen(url) {
    try { var u = new URL(String(url), location.href); return u.origin === hier || u.protocol === 'blob:' || u.protocol === 'data:'; } catch (e) { return false; }
  }
  function melden(art, url) { blockiert.push({ art: art, url: String(url).slice(0, 200), zeit: Date.now() }); }

  var fetchOrig = window.fetch ? window.fetch.bind(window) : null;
  if (fetchOrig) {
    window.fetch = function (eingabe, opt) {
      var url = (eingabe && eingabe.url) || eingabe;
      var methode = String((opt && opt.method) || (eingabe && eingabe.method) || 'GET').toUpperCase();
      if (!eigen(url) || (methode !== 'GET' && methode !== 'HEAD')) {
        melden('fetch ' + methode, url);
        return Promise.reject(new TypeError('ManyLaps: kein Senden (Testbetrieb)'));
      }
      return fetchOrig(eingabe, opt);
    };
  }
  if (window.XMLHttpRequest) {
    var open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (methode, url) {
      this.__mlGesperrt = !eigen(url) || String(methode).toUpperCase() !== 'GET';
      if (this.__mlGesperrt) melden('xhr ' + methode, url);
      return open.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
      if (this.__mlGesperrt) throw new Error('ManyLaps: kein Senden (Testbetrieb)');
      return send.apply(this, arguments);
    };
  }
  if (navigator.sendBeacon) navigator.sendBeacon = function (url) { melden('beacon', url); return false; };
  if (window.WebSocket) {
    window.WebSocket = function (url) { melden('websocket', url); throw new Error('ManyLaps: kein Senden (Testbetrieb)'); };
  }
  try {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = function () { return Promise.reject(new Error('ManyLaps: kein Service Worker')); };
    }
  } catch (e) { /* egal */ }
  // Only car sounds (01.12.2026): no browser speech at all, and no Bluetooth (the study is virtual only).
  try { if (window.speechSynthesis) window.speechSynthesis.speak = function () { /* ManyLaps: keine Ansagen */ }; } catch (e) { /* egal */ }
  try {
    if (navigator.bluetooth) navigator.bluetooth.requestDevice = function () { return Promise.reject(new Error('ManyLaps: kein Bluetooth')); };
  } catch (e) { /* egal */ }
  // While a study screen is shown, keys belong to it alone: OmegaSim's title screen (hidden underneath) would otherwise
  // take Enter/Space/arrows (it registers its capture listener later, so this one runs first). No preventDefault:
  // typing, ticking boxes and pressing buttons keep working.
  function studieSichtbar() { var a = document.getElementById('ml-app'); return !!(a && !a.hidden); }
  ['keydown', 'keyup'].forEach(function (art) {
    window.addEventListener(art, function (e) { if (studieSichtbar()) e.stopImmediatePropagation(); }, true);
  });

  // Namespaced localStorage (falls back to memory when storage is blocked).
  var P = 'manylaps:';
  var echt = null;
  try { echt = window.localStorage; echt.getItem('x'); } catch (e) { echt = null; }
  var mem = {};
  function schluessel() {
    var raus = [];
    if (echt) { for (var i = 0; i < echt.length; i++) { var k = echt.key(i); if (k && k.indexOf(P) === 0) raus.push(k.slice(P.length)); } }
    else Object.keys(mem).forEach(function (k) { raus.push(k.slice(P.length)); });
    return raus;
  }
  var speicher = {
    getItem: function (k) {
      k = P + k;
      if (echt) { try { return echt.getItem(k); } catch (e) { /* weiter */ } }
      return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null;
    },
    setItem: function (k, v) {
      k = P + k; v = String(v);
      if (echt) { try { echt.setItem(k, v); return; } catch (e) { /* weiter */ } }
      mem[k] = v;
    },
    removeItem: function (k) {
      k = P + k;
      if (echt) { try { echt.removeItem(k); } catch (e) { /* weiter */ } }
      delete mem[k];
    },
    clear: function () { schluessel().forEach(function (k) { speicher.removeItem(k); }); },
    key: function (i) { var s = schluessel(); return i >= 0 && i < s.length ? s[i] : null; },
  };
  Object.defineProperty(speicher, 'length', { get: function () { return schluessel().length; } });
  try { Object.defineProperty(window, 'localStorage', { configurable: true, enumerable: true, get: function () { return speicher; } }); }
  catch (e) { melden('speicher', 'localStorage konnte nicht umgeleitet werden'); }
})();
