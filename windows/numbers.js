// Puts a number on everything clickable so it can be chosen by voice.
(function () {
  if (window.__hubClear) window.__hubClear();
  var found = [];
  (function walk(root) {
    root.querySelectorAll('*').forEach(function (el) {
      if (el.shadowRoot) walk(el.shadowRoot);
      if (!el.matches('a[href],button,input,textarea,select,summary,video,[role=button],[role=link],[role=tab],[role=menuitem],[tabindex]:not([tabindex="-1"])')) return;
      var r = el.getBoundingClientRect();
      if (r.width < 12 || r.height < 12 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return;
      // Skip anything covered by something else.
      var x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
      var top = el.getRootNode().elementFromPoint(x, y);
      if (top && (el === top || el.contains(top))) found.push({ el: el, r: r });
    });
  })(document);
  // No 30, 40 or 50: by voice they sound like 13, 14 and 15.
  var labels = [];
  for (var n = 1; n <= 59; n++) if (n < 30 || n % 10 !== 0) labels.push(n);
  found = found.slice(0, labels.length);
  var layer = document.createElement('div');
  layer.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none';
  found.forEach(function (f, i) {
    var tag = document.createElement('b');
    tag.textContent = labels[i];
    tag.style.cssText = 'position:absolute;background:#ffd60a;color:#000;font:700 18px Segoe UI,sans-serif;padding:0 6px;border-radius:6px;box-shadow:0 0 0 2px #000;left:' + Math.max(0, f.r.left) + 'px;top:' + Math.max(0, f.r.top) + 'px';
    layer.appendChild(tag);
  });
  // A dialog is drawn above everything else, so the numbers go inside it.
  (document.fullscreenElement || document.querySelector('dialog[open]') || document.documentElement).appendChild(layer);
  window.__hubClear = function () { layer.remove(); window.__hubClear = window.__hubClick = null; };
  window.__hubClick = function (n) {
    var f = found[labels.indexOf(n)];
    if (!f) return false;
    window.__hubClear();
    if (f.el.matches('input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]),textarea,select')) f.el.focus(); else f.el.click();
    return true;
  };
  return found.length;
})();
