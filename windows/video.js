// Playback commands. Returns a short word telling the app what happened.
function (what, amount) {
  var q = function (s) { return document.querySelector(s); };
  var click = function (s) { var b = q(s); if (b) b.click(); return !!b; };
  var all = Array.prototype.slice.call(document.querySelectorAll('video,audio'));
  all.sort(function (a, b) { return ((b.paused ? 0 : 1e9) + b.clientWidth) - ((a.paused ? 0 : 1e9) + a.clientWidth); });
  var m = all[0], host = location.hostname;

  if (what === 'next' || what === 'previous') {
    var next = what === 'next';
    if (host === 'open.spotify.com' && click('[data-testid="control-button-skip-' + (next ? 'forward' : 'back') + '"]')) return 'ok';
    if (host.endsWith('youtube.com') && m) {
      if (next && click('.ytp-next-button')) return 'ok';
      if (!next) { history.back(); return 'ok'; }
    }
    return 'media-' + what;
  }
  if (what === 'skip') {
    // Only the site's own "skip intro", "skip recap" or "next episode" button.
    var b = Array.prototype.slice.call(document.querySelectorAll('button,[role=button]')).filter(function (e) {
      return e.clientWidth > 0 && /skip\s*(intro|recap|credits|ad)|next episode/i.test((e.innerText || '') + ' ' + (e.getAttribute('aria-label') || ''));
    })[0];
    if (!b) return 'none';
    b.click();
    return 'ok';
  }
  if (what === 'captions') {
    if (host.endsWith('youtube.com') && click('.ytp-subtitles-button')) return 'ok';
    var tracks = m && m.textTracks;
    if (!tracks || !tracks.length) return 'none';
    var list = Array.prototype.slice.call(tracks);
    var showing = list.some(function (t) { return t.mode === 'showing'; });
    if (showing) list.forEach(function (t) { t.mode = 'disabled'; }); else list[0].mode = 'showing';
    return 'ok';
  }
  if (!m) return 'none';
  if (what === 'seek') m.currentTime = Math.max(0, m.currentTime + amount);
  if (what === 'restart') m.currentTime = 0;
  if (what === 'faster' || what === 'slower' || what === 'normal') {
    m.playbackRate = what === 'normal' ? 1 : Math.max(0.5, Math.min(2, m.playbackRate + (what === 'faster' ? 0.25 : -0.25)));
    return 'speed ' + m.playbackRate + 'x';
  }
  return 'ok';
}
