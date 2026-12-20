// Temporary Christmas look. Runs in <head> so the first paint already has the right theme.
// Window: Dec 20 through the end of Dec 26, 2026, America/Chicago. Off starting Dec 27, with no redeploy.
// Preview (does not change the live default): ?xmas=preview forces the Christmas look; ?xmas=off forces the normal look.
// The flag lives only on that URL. Ordinary visits without the parameter follow the date window.
(function () {
  var START = '2026-12-20';
  var END = '2026-12-26';
  function chicagoYmd(now) {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now || new Date());
    } catch (e) {
      var d = now || new Date();
      return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
    }
  }
  function previewMode() {
    try {
      var q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '').get('xmas');
      if (q === 'preview' || q === '1') return 'on';
      if (q === 'off' || q === '0') return 'off';
    } catch (e) {}
    return '';
  }
  function isOn(now) {
    var preview = previewMode();
    if (preview === 'on') return true;
    if (preview === 'off') return false;
    var day = chicagoYmd(now);
    return day >= START && day <= END;
  }
  var api = { START: START, END: END, chicagoYmd: chicagoYmd, isOn: isOn, previewMode: previewMode };
  if (typeof window !== 'undefined') window.YF_XMAS = api;
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.classList.toggle('xmas', isOn());
  }
})();
