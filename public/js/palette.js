// Preview-only palette switch. Ordinary visits keep the current look.
// Works on localhost, or when the server sets window.YF_PALETTE_PREVIEW.
(function () {
  var host = String(location.hostname || '');
  var allowed = window.YF_PALETTE_PREVIEW === true || host === 'localhost' || host === '127.0.0.1';
  if (!allowed) return;
  var params = new URLSearchParams(location.search);
  var q = params.get('palette');
  var key = 'yf_palette_preview';
  if (q === 'off' || q === '0' || q === 'current') {
    try { sessionStorage.removeItem(key); } catch (e) {}
    document.documentElement.removeAttribute('data-palette');
    return;
  }
  var n = q;
  if (!n) {
    try { n = sessionStorage.getItem(key); } catch (e) { n = null; }
  }
  if (n === '1' || n === '2' || n === '3') {
    document.documentElement.setAttribute('data-palette', n);
    try { sessionStorage.setItem(key, n); } catch (e) {}
  }
})();
