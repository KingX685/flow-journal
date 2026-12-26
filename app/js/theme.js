// Runs before the first paint so the page never flashes the wrong colours.
(function () {
  var r = document.documentElement, k = {};
  try { k = JSON.parse(localStorage.getItem('flow:look') || '{}') || {}; } catch (e) { /* first visit */ }
  window.setLook = function (l) {
    k = l || k; var t = k.theme === 'light' || k.theme === 'dark' ? k.theme : r.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    r.dataset.mode = t; r.dataset.hue = k.hue || 'pink';
    var m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t === 'dark' ? '#06222e' : '#dff1f7';
    try { localStorage.setItem('flow:look', JSON.stringify(k)); } catch (e) { /* not kept */ }
  };
  window.setLook(); try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { window.setLook(); }); } catch (e) { /* old browser */ }
})();
